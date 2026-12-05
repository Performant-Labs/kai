package engine

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"

	anthropic "github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"
)

// anthropicTranslator is the Anthropic Claude translation engine, built on the official
// anthropic-sdk-go.
// Config: APIKey=sk-ant-..., Endpoint=base URL (default https://api.anthropic.com),
// Extra=JSON ({"model":"claude-3-5-sonnet-20241022"}); backward compatible with the old plain
// model-name string. The engine adds no request timeout of its own: a request ends when the
// model answers or the caller cancels the ctx (issue #109).
type anthropicTranslator struct {
	apiKey string
	client anthropic.Client
	model  anthropic.Model
}

// NewAnthropic constructs the Anthropic engine from the engine config.
// It reuses the project-wide global HTTP client (injected by the service layer, with custom
// DNS/proxy/logging/contribution reporting), consistent with engines like openai/gemini —
// all going through the network.BuildHTTPClient network policy.
func NewAnthropic(cfg *EngineConfig) *anthropicTranslator {
	ex := parseLLMExtra(cfg.Extra)
	opts := []option.RequestOption{
		option.WithAPIKey(cfg.APIKey),
	}
	// Inject the global HTTP client (custom DNS / proxy / logging; it carries no deadline of its
	// own); on nil, fall back to the SDK default client.
	if cfg.HTTPClient != nil {
		opts = append(opts, option.WithHTTPClient(cfg.HTTPClient))
	}
	if cfg.Endpoint != "" && cfg.Endpoint != AnthropicDefaultBaseURL {
		opts = append(opts, option.WithBaseURL(cfg.Endpoint))
	}
	modelName := anthropic.Model(ex.Model) // nolint:unconvert // the conversion provides compile-time type safety
	if modelName == "" {
		modelName = "claude-3-5-sonnet-20241022"
	}
	return &anthropicTranslator{
		apiKey: cfg.APIKey,
		client: anthropic.NewClient(opts...),
		model:  modelName,
	}
}

// Name returns the engine identifier.
func (e *anthropicTranslator) Name() string { return "anthropic" }

func (e *anthropicTranslator) translate(ctx context.Context, text, from, to string) (string, error) {
	userPrompt := i18n.T("engine.openai_prompt")
	return e.Prompt(ctx, i18n.T("engine.openai_system"), fmt.Sprintf(userPrompt, srcName(from), dstName(to), text))
}

// Prompt runs one system + user prompt and returns the answer (Prompter).
func (e *anthropicTranslator) Prompt(ctx context.Context, system, userContent string) (string, error) {
	if e.model == "" {
		return "", fmt.Errorf(i18n.T("err.anthropic_model_required"))
	}
	if e.apiKey == "" {
		return "", withText(i18n.T("err.anthropic_missing_apikey"), ErrAPIKey)
	}

	params := anthropic.MessageNewParams{
		Model:     e.model,
		MaxTokens: int64(8192),
		System: []anthropic.TextBlockParam{
			{Text: system},
		},
		Messages: []anthropic.MessageParam{
			anthropic.NewUserMessage(anthropic.NewTextBlock(userContent)),
		},
	}

	// ctx (the user's Cancel) is the only bound we set. The SDK itself gives a non-streaming
	// Messages.New a 10-minute limit per attempt (anthropic.CalculateNonStreamingTimeout), far
	// above what MaxTokens 8192 needs; that limit is the SDK's, not ours, and is not configurable
	// here without replacing it with a fixed number of our own.
	msg, err := e.client.Messages.New(ctx, params)
	if err != nil {
		// An API answer becomes the typed engine error (issue #147): its status and error type,
		// never the SDK's text, which carries the request URL and the raw body.
		if apiErr, ok := errors.AsType[*anthropic.Error](err); ok {
			he := anthropicHTTPError(apiErr)
			return "", withText(fmt.Sprintf(i18n.T("err.anthropic_api_error"), he.Error()), he)
		}
		// Anything else (a transport failure) keeps the SDK's error in the chain, so a net.Error
		// still classifies as network, while the message stays what it was.
		return "", withText(fmt.Sprintf(i18n.T("err.anthropic_api_error"), err.Error()), err)
	}
	// stop_reason "max_tokens": the answer stopped at MaxTokens, so it is a cut-off translation,
	// reported as text too long rather than as a success (issue #147).
	if msg.StopReason == anthropic.StopReasonMaxTokens {
		return "", truncatedOutputError(i18n.T("err.anthropic_api_error"), "stop_reason", string(msg.StopReason))
	}

	var sb strings.Builder
	for _, block := range msg.Content {
		tb := block.AsText()
		if string(tb.Type) == "text" {
			sb.WriteString(tb.Text)
		}
	}
	return sb.String(), nil
}

// anthropicErrorKinds maps Anthropic's error types to the #96 categories,
// https://docs.anthropic.com/en/api/errors. Each type has its own documented status (401, 403,
// 402, 429, 529, 413), which the status map reads the same way; the type is the more specific
// signal, so it decides when the body carried one. Any other type (invalid_request_error,
// not_found_error, api_error, ...) is left to the status map. The 400 invalid_request_error whose
// message says the credit balance is too low is not mapped: that shape is to be verified.
var anthropicErrorKinds = map[string]string{
	"authentication_error": model.ErrorKindAuth,
	"permission_error":     model.ErrorKindAuth,
	"billing_error":        model.ErrorKindQuota,
	"rate_limit_error":     model.ErrorKindRateLimit,
	"overloaded_error":     model.ErrorKindUnavailable,
	"request_too_large":    model.ErrorKindTooLong,
}

// anthropicHTTPError turns the SDK's API error into the typed engine error: the status, the error
// type as Code, the provider's message (read from the {"type":"error","error":{"type":...,
// "message":...}} envelope, never the raw body) and the type's category as Kind.
func anthropicHTTPError(apiErr *anthropic.Error) *HTTPError {
	var envelope struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.Unmarshal([]byte(apiErr.RawJSON()), &envelope) // a body that is not JSON leaves the message empty
	typ := string(apiErr.Type())
	return &HTTPError{
		Status:  apiErr.StatusCode,
		Code:    typ,
		Message: envelope.Error.Message,
		Kind:    anthropicErrorKinds[typ],
	}
}

func (e *anthropicTranslator) Translate(ctx context.Context, req model.TranslateRequest) (*model.TranslateResult, error) {
	// No key, no request: the SDK would send one anyway and fail with its own credential error.
	if e.apiKey == "" {
		return nil, withText(i18n.T("err.anthropic_missing_apikey"), ErrAPIKey)
	}
	from := string(req.From)
	to := string(req.To)
	if from == "" || from == "auto" {
		from = "auto"
	}
	result, err := e.translate(ctx, req.Text, from, to)
	if err != nil {
		return nil, err
	}
	if result == "" {
		return nil, fmt.Errorf(i18n.T("err.anthropic_empty"))
	}
	return &model.TranslateResult{
		Engine: "anthropic",
		From:   req.From,
		To:     req.To,
		Text:   req.Text,
		Result: strings.TrimSpace(result),
	}, nil
}
