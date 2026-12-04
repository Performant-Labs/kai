package engine_test

import (
	"context"
	"net/http"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
	"cnb.cool/dtapp/kai/internal/translate"
)

// Issue #148 (Run C, #212): Gemini failures map to the #96 categories from the provider's real
// error shape, read from genai.APIError's Code / Status (and, for a rejected key, its ErrorInfo
// reason) and returned as *engine.HTTPError.
//
// Shapes: https://ai.google.dev/gemini-api/docs/troubleshooting#error-codes
// ({"error":{"code":...,"message":...,"status":...}})
//   - 429 RESOURCE_EXHAUSTED -> rate_limit (the page documents it as "You've exceeded the rate
//     limit"; telling a per-day quota apart from a per-minute limit is "to be verified" in the
//     story and is not pinned here)
//   - 403 PERMISSION_DENIED  -> auth
//   - 400 INVALID_ARGUMENT with ErrorInfo reason API_KEY_INVALID -> auth. This is the shape the
//     Gemini API answers for an invalid key ("API key not valid. Please pass a valid API key."),
//     https://cloud.google.com/apis/design/errors#error_info (to be verified against the Gemini
//     page, which lists no example body)
//   - 503 UNAVAILABLE        -> unavailable
//
// Truncation: https://ai.google.dev/api/generate-content#FinishReason (MAX_TOKENS: the maximum
// number of tokens as specified in the request was reached) -> too_long, an HTTPError with Status 0
// (handoff-A finding 5).
func TestGeminiFailureReasons(t *testing.T) {
	key := fakeKey("AIza", "SyTest", "0123456789abcdef")
	cases := []struct {
		name   string
		status int
		body   string
		want   string
	}{
		{"429 RESOURCE_EXHAUSTED is a rate limit", http.StatusTooManyRequests,
			`{"error":{"code":429,"message":"Resource has been exhausted (e.g. check quota).","status":"RESOURCE_EXHAUSTED"}}`,
			model.ErrorKindRateLimit},
		{"403 PERMISSION_DENIED is a key problem", http.StatusForbidden,
			`{"error":{"code":403,"message":"Your API key doesn't have the required permissions.","status":"PERMISSION_DENIED"}}`,
			model.ErrorKindAuth},
		{"400 API_KEY_INVALID is a bad key", http.StatusBadRequest,
			`{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"API_KEY_INVALID","domain":"googleapis.com","metadata":{"service":"generativelanguage.googleapis.com"}}]}}`,
			model.ErrorKindAuth},
		{"503 UNAVAILABLE is unavailable", http.StatusServiceUnavailable,
			`{"error":{"code":503,"message":"The model is overloaded. Please try again later.","status":"UNAVAILABLE"}}`,
			model.ErrorKindUnavailable},
		{"finishReason MAX_TOKENS is text too long", http.StatusOK,
			`{"candidates":[{"content":{"role":"model","parts":[{"text":"部分译文"}]},"finishReason":"MAX_TOKENS","index":0}],"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":8192,"totalTokenCount":8202}}`,
			model.ErrorKindTooLong},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := providerServer(t, tc.status, "application/json", tc.body)
			tr, err := engine.NewGemini(&engine.EngineConfig{Engine: "gemini", APIKey: key, Endpoint: srv.URL, HTTPClient: srv.Client()})
			if err != nil {
				t.Fatalf("NewGemini: %v", err)
			}
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, key)
		})
	}
}

// Issue #148 Goal: a Gemini engine whose configuration cannot build a client is reported as not
// configured, not as a generic engine failure. registerEngines (internal/service/engine_wrapper.go)
// registers engine.NewNotConfigured(e.Engine, err) with the constructor's own error, so the
// category the user sees is the classification of that error.
func TestGeminiConstructorFailureIsNotConfigured(t *testing.T) {
	_, err := engine.NewGemini(&engine.EngineConfig{Engine: "gemini", APIKey: fakeKey("AIza", "SyTest")})
	if err == nil {
		t.Fatal("NewGemini without an HTTP client returned no error")
	}
	stub := engine.NewNotConfigured("gemini", err)
	_, got := stub.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
	if kind := translate.ClassifyEngineError(got); kind != model.ErrorKindNotConfigured {
		t.Errorf("ClassifyEngineError = %q, want %q (error text %q)", kind, model.ErrorKindNotConfigured, got)
	}
}
