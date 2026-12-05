package engine

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"

	genai "google.golang.org/genai"
)

// geminiTranslator is the Google Gemini translation engine, built on the official
// google.golang.org/genai SDK.
type geminiTranslator struct {
	client *genai.Client
	model  string
}

// NewGemini constructs the Gemini engine from the engine config.
// ClientConfig receives both APIKey and the global HTTPClient: the new SDK correctly injects
// the key into requests made by the custom HTTPClient (the old SDK dropped the key with a
// custom HTTPClient, causing "API key is required"). The global client must be injected
// (cfg.HTTPClient comes from the service layer), otherwise an error is returned — no bare
// direct connections, preserving the project's DNS/proxy/logging network policy.
func NewGemini(cfg *EngineConfig) (*geminiTranslator, error) {
	ex := parseLLMExtra(cfg.Extra)
	// A constructor failure is a configuration problem, reported as not configured (issue #148):
	// registerEngines registers a stub returning this error, so it wraps ErrAPIKey like every other
	// in-engine missing-credential check, while its text stays what it was.
	if cfg.HTTPClient == nil {
		return nil, withText(i18n.T("err.gemini_uninitialized"), ErrAPIKey)
	}
	// The global client carries no deadline of its own, and the SDK adds none (its per-request
	// timeout option is unset): a request ends when the model answers or the caller cancels the
	// ctx (issue #109).
	cc := &genai.ClientConfig{
		APIKey:     cfg.APIKey,
		Backend:    genai.BackendGeminiAPI,
		HTTPClient: cfg.HTTPClient,
	}
	// Only override when the user explicitly configured a non-default Base URL (Endpoint
	// stores the full Base URL).
	if cfg.Endpoint != "" && cfg.Endpoint != GeminiDefaultEndpoint {
		cc.HTTPOptions.BaseURL = cfg.Endpoint
	}

	client, err := genai.NewClient(context.Background(), cc)
	if err != nil {
		return nil, withText(fmt.Sprintf(i18n.T("err.gemini_client"), err), ErrAPIKey)
	}

	model := ex.Model
	if model == "" {
		model = "gemini-1.5-flash"
	}
	return &geminiTranslator{
		client: client,
		model:  model,
	}, nil
}

// Name returns the engine identifier.
func (e *geminiTranslator) Name() string { return "gemini" }

func (e *geminiTranslator) translate(ctx context.Context, text, from, to string) (string, error) {
	userPrompt := i18n.T("engine.openai_prompt")
	return e.Prompt(ctx, i18n.T("engine.openai_system"), fmt.Sprintf(userPrompt, srcName(from), dstName(to), text))
}

// Prompt runs one system + user prompt and returns the answer (Prompter).
func (e *geminiTranslator) Prompt(ctx context.Context, system, userContent string) (string, error) {
	if e.model == "" {
		return "", fmt.Errorf(i18n.T("err.gemini_model_required"))
	}

	contents := []*genai.Content{
		{Role: genai.RoleUser, Parts: []*genai.Part{{Text: userContent}}},
	}
	config := &genai.GenerateContentConfig{
		SystemInstruction: &genai.Content{Parts: []*genai.Part{{Text: system}}},
		MaxOutputTokens:   8192,
	}

	resp, err := e.client.Models.GenerateContent(ctx, e.model, contents, config)
	if err != nil {
		// An API answer becomes the typed engine error (issue #148), read from genai.APIError's
		// Code / Status / Details rather than from its text.
		if apiErr, ok := errors.AsType[genai.APIError](err); ok {
			he := geminiHTTPError(apiErr)
			return "", withText(fmt.Sprintf(i18n.T("err.gemini_api_error"), he.Error()), he)
		}
		// Anything else (a transport failure) keeps the SDK's error in the chain, so a net.Error
		// still classifies as network, while the message stays what it was.
		return "", withText(fmt.Sprintf(i18n.T("err.gemini_api_error"), err.Error()), err)
	}
	// finishReason MAX_TOKENS: the answer stopped at MaxOutputTokens, so it is a cut-off
	// translation, reported as text too long rather than as a success (issue #148).
	if len(resp.Candidates) > 0 && resp.Candidates[0] != nil && resp.Candidates[0].FinishReason == genai.FinishReasonMaxTokens {
		return "", truncatedOutputError(i18n.T("err.gemini_api_error"), "finishReason", string(genai.FinishReasonMaxTokens))
	}
	result := resp.Text()
	if strings.TrimSpace(result) == "" {
		return "", fmt.Errorf(i18n.T("err.gemini_empty"))
	}
	return result, nil
}

// geminiStatusKinds maps the canonical status of a Gemini API error to the #96 categories,
// https://ai.google.dev/gemini-api/docs/troubleshooting#error-codes. Each status has its own HTTP
// code (403, 401, 429, 503, 500), which the status map reads the same way; the status is the more
// specific signal, so it decides when the body carried one. RESOURCE_EXHAUSTED is documented as
// "You've exceeded the rate limit"; telling a per-day quota apart from a per-minute limit is to be
// verified, so it stays a rate limit.
var geminiStatusKinds = map[string]string{
	"PERMISSION_DENIED":  model.ErrorKindAuth,
	"UNAUTHENTICATED":    model.ErrorKindAuth,
	"RESOURCE_EXHAUSTED": model.ErrorKindRateLimit,
	"UNAVAILABLE":        model.ErrorKindUnavailable,
	"INTERNAL":           model.ErrorKindUnavailable,
}

// geminiKeyInvalidReason is the google.rpc.ErrorInfo reason of a request whose API key was
// rejected. The Gemini API answers it as 400 INVALID_ARGUMENT ("API key not valid"), which the
// status map would read as a generic engine error, https://cloud.google.com/apis/design/errors#error_info
// (to be verified against the Gemini page, which lists no example body).
const geminiKeyInvalidReason = "API_KEY_INVALID"

// geminiHTTPError turns genai's API error into the typed engine error: the HTTP code, the canonical
// status as Code, the provider's message and, where the status or an ErrorInfo reason names it,
// the category as Kind.
//
// genai builds the error from the body's {"error":{...}} object; when the body is not that object
// it fills Status with the HTTP status line ("503 Service Unavailable") and Message with the raw
// body. Only a canonical status (upper case and underscores) proves the first case, so anything
// else keeps the HTTP code alone and drops the message: a raw body can be an HTML page.
func geminiHTTPError(apiErr genai.APIError) *HTTPError {
	he := &HTTPError{Status: apiErr.Code}
	if !isCanonicalStatus(apiErr.Status) {
		return he
	}
	he.Code, he.Message, he.Kind = apiErr.Status, apiErr.Message, geminiStatusKinds[apiErr.Status]
	for _, d := range apiErr.Details {
		if reason, _ := d["reason"].(string); reason == geminiKeyInvalidReason {
			he.Kind = model.ErrorKindAuth
		}
	}
	return he
}

// isCanonicalStatus reports whether s looks like a google.rpc canonical status (RESOURCE_EXHAUSTED).
func isCanonicalStatus(s string) bool {
	if s == "" {
		return false
	}
	for _, r := range s {
		if (r < 'A' || r > 'Z') && r != '_' {
			return false
		}
	}
	return true
}

func (e *geminiTranslator) Translate(ctx context.Context, req model.TranslateRequest) (*model.TranslateResult, error) {
	from := string(req.From)
	to := string(req.To)
	if from == "" || from == "auto" {
		from = "auto"
	}
	result, err := e.translate(ctx, req.Text, from, to)
	if err != nil {
		return nil, err
	}
	return &model.TranslateResult{
		Engine: "gemini",
		From:   req.From,
		To:     req.To,
		Text:   req.Text,
		Result: strings.TrimSpace(result),
	}, nil
}
