package engine

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
	"github.com/openai/openai-go/v3"
	"github.com/openai/openai-go/v3/option"
	"github.com/openai/openai-go/v3/shared"
)

// OpenAI-compatible chat-API translation engine (Chat Completions), built on the official
// openai-go SDK.
// Config: APIKey=sk-..., Endpoint=Base URL (default https://api.openai.com/v1),
// Extra=JSON ({"model":"gpt-4o-mini"}); backward compatible with the old plain model-name
// string. There is no request timeout: a request ends when the model answers or the caller
// cancels the ctx (issue #109).
// Endpoint just takes the base URL (same as DeepSeek/SiliconFlow and other compatible
// platforms); the SDK appends /chat/completions itself.
type openaiTranslator struct {
	apiKey string
	model  shared.ChatModel
	client openai.Client
}

// normalizeOpenAIBaseURL normalizes the user-entered endpoint into a bare Base URL.
// The v3 SDK's WithBaseURL appends /chat/completions under the hood, so a full
// chat/completions URL the user may have entered must be stripped back to the base here,
// otherwise the path would be duplicated.
// Handles: a base (.../v1), a full URL (.../v1/chat/completions), with or without a trailing
// slash.
func normalizeOpenAIBaseURL(raw string) string {
	ep := strings.TrimSpace(raw)
	if ep == "" {
		return ""
	}
	ep = strings.TrimRight(ep, "/")
	// Already contains /chat/completions — strip it, keeping the bare base
	ep = strings.TrimSuffix(ep, "/chat/completions")
	ep = strings.TrimRight(ep, "/")
	return ep
}

// NewOpenAI creates the OpenAI-compatible translation engine.
func NewOpenAI(cfg *EngineConfig, client *http.Client) Translator {
	ex := parseLLMExtra(cfg.Extra)
	modelName := shared.ChatModel(ex.Model) // nolint:unconvert // the conversion provides compile-time type safety
	if modelName == "" {
		modelName = "gpt-4o-mini"
	}

	opts := []option.RequestOption{
		option.WithAPIKey(cfg.APIKey),
	}
	// Normalize the endpoint into a bare Base URL before handing it to the SDK (the v3 SDK's
	// WithBaseURL appends /chat/completions itself).
	// Both input styles — a base (.../v1) or a full URL (.../v1/chat/completions) — normalize
	// to the underlying base, avoiding the SDK appending again and producing the duplicated
	// /chat/completions/chat/completions path.
	if ep := normalizeOpenAIBaseURL(cfg.Endpoint); ep != "" {
		opts = append(opts, option.WithBaseURL(ep))
	}
	// Reuse the project's unified http.Client (custom DNS / proxy / logging), which carries no
	// deadline of its own.
	if client != nil {
		opts = append(opts, option.WithHTTPClient(client))
	}

	return &openaiTranslator{
		apiKey: cfg.APIKey,
		model:  modelName,
		client: openai.NewClient(opts...),
	}
}

// Name returns the engine identifier.
func (o *openaiTranslator) Name() string { return "openai" }

func (o *openaiTranslator) Translate(ctx context.Context, req model.TranslateRequest) (*model.TranslateResult, error) {
	src := string(req.From)
	dst := string(req.To)
	if src == "" || src == "auto" {
		src = srcName("auto")
	}

	prompt := fmt.Sprintf(
		i18n.T("engine.openai_prompt"),
		srcName(src), dstName(dst), req.Text,
	)

	result, err := o.Prompt(ctx, i18n.T("engine.openai_system"), prompt)
	if err != nil {
		return nil, err
	}
	return &model.TranslateResult{
		Engine: "openai",
		From:   req.From,
		To:     req.To,
		Text:   req.Text,
		Result: result,
	}, nil
}

// Prompt runs one system + user prompt and returns the trimmed answer (Prompter).
func (o *openaiTranslator) Prompt(ctx context.Context, system, user string) (string, error) {
	if o.apiKey == "" {
		return "", ErrAPIKey
	}
	params := openai.ChatCompletionNewParams{
		Model: o.model,
		Messages: []openai.ChatCompletionMessageParamUnion{
			openai.SystemMessage(system),
			openai.UserMessage(user),
		},
	}

	completion, err := o.client.Chat.Completions.New(ctx, params)
	if err != nil {
		// The SDK's error type carries the status code and message for a clearer report.
		// errors.As handles wrapped errors (errorlint).
		if apiErr, ok := errors.AsType[*openai.Error](err); ok {
			he := openaiHTTPError(apiErr)
			// 410 Gone: OpenAI's standard response for "retired/deprecated models"; but
			// self-hosted compatible services (vLLM / ollama etc.) may also return 410 with
			// unfixed semantics. So instead of bluntly claiming "model retired", pass through
			// the API's real message and hint to check the endpoint/model match.
			if apiErr.StatusCode == http.StatusGone {
				return "", withText(fmt.Sprintf(i18n.T("err.openai_model_gone"), o.model, apiErr.Message), he)
			}
			return "", withText(fmt.Sprintf(i18n.T("err.openai_api_error"), apiErr.Message), he)
		}
		return "", fmt.Errorf("%s: %w", i18n.T("err.openai_do"), err)
	}

	if len(completion.Choices) == 0 {
		return "", fmt.Errorf(i18n.T("err.openai_api_status"), "no choices")
	}

	// finish_reason "length": the answer stopped at the output token cap, so what came back is a
	// cut-off translation, not a whole one (issue #146). It is reported as text too long rather than
	// passed off as a success; any other reason (stop, content_filter, ...) is the answer as it is.
	if reason := completion.Choices[0].FinishReason; reason == openaiFinishLength {
		return "", truncatedOutputError(i18n.T("err.openai_api_error"), "finish_reason", reason)
	}

	msg := completion.Choices[0].Message
	result := strings.TrimSpace(msg.Content)
	// When the model refuses to generate content (safety policy etc.), Content is empty but
	// Refusal has a value; return that as the result, otherwise the frontend shows "request
	// succeeded but no result".
	if result == "" && msg.Refusal != "" {
		result = strings.TrimSpace(msg.Refusal)
	}
	return result, nil
}

// openaiFinishLength is the finish_reason of a choice that stopped at the output token cap,
// https://platform.openai.com/docs/api-reference/chat/object ("length" if the maximum number of
// tokens specified in the request was reached).
const openaiFinishLength = "length"

// openaiHTTPError turns the SDK's API error into the typed engine error (issue #146), so the
// classifier reads its status rather than the message text. Code is the provider's error code, or
// its type when the body carried no code; Message is the provider's own message, never the raw
// body. The status map covers every category but one: OpenAI answers an exhausted balance with 429
// and the code (or type) insufficient_quota, which is out of credits, not a rate limit
// (https://platform.openai.com/docs/guides/error-codes#api-errors), so that one sets Kind.
func openaiHTTPError(apiErr *openai.Error) *HTTPError {
	code := apiErr.Code
	if code == "" {
		code = apiErr.Type
	}
	he := &HTTPError{Status: apiErr.StatusCode, Code: code, Message: apiErr.Message}
	if apiErr.Code == "insufficient_quota" || apiErr.Type == "insufficient_quota" {
		he.Kind = model.ErrorKindQuota
	}
	return he
}

// srcName/dstName convert internal language codes into natural-language names LLMs understand
// better (via i18n, following the UI language). Every recognized language is named — dialects
// included ("Spanish (Mexico)") — through the same "lang.<code>" keys; they are what tells the
// model which dialect to read or write, so nothing collapses to the auto label or a bare code.
// Codes outside the recognized set pass through as they are.
//
// srcName is the source-side phrasing: "" / auto is the auto-detect label.
func srcName(code string) string {
	if isAuto(code) {
		return i18n.T("lang.auto")
	}
	return dstName(code)
}

// dstName is the target-side phrasing (also the shared name lookup).
func dstName(code string) string {
	if l, ok := model.ParseLanguage(code); ok {
		return languageLabel(l)
	}
	return code
}
