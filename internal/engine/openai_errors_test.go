package engine_test

import (
	"context"
	"net/http"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #146 (Run C, #212): OpenAI failures map to the #96 categories from the provider's real
// error shape, read from the SDK's StatusCode / Code / Type and returned as *engine.HTTPError.
//
// Shapes: https://platform.openai.com/docs/guides/error-codes#api-errors
//   - 401 invalid_api_key ("Incorrect API key provided")      -> auth
//   - 429 insufficient_quota ("You exceeded your current quota") -> quota (not rate_limit: the 429
//     status alone would read as a rate limit)
//   - 429 rate_limit_exceeded ("Rate limit reached for ...")  -> rate_limit
//   - 503 server_error ("The engine is currently overloaded")  -> unavailable
//
// Truncation: https://platform.openai.com/docs/api-reference/chat/object (choices[].finish_reason:
// "length" if the maximum number of tokens was reached) -> too_long, an HTTPError with Status 0 as
// handoff-A finding 5 rules.
func TestOpenAIFailureReasons(t *testing.T) {
	key := fakeKey("sk-test-", "0123456789", "abcdef")
	cases := []struct {
		name   string
		status int
		body   string
		want   string
	}{
		{"401 invalid_api_key is a bad key", http.StatusUnauthorized,
			`{"error":{"message":"Incorrect API key provided: sk-test-****cdef. You can find your API key at https://platform.openai.com/account/api-keys.","type":"invalid_request_error","param":null,"code":"invalid_api_key"}}`,
			model.ErrorKindAuth},
		{"429 insufficient_quota is out of credits", http.StatusTooManyRequests,
			`{"error":{"message":"You exceeded your current quota, please check your plan and billing details. For more information on this error, read the docs: https://platform.openai.com/docs/guides/error-codes/api-errors.","type":"insufficient_quota","param":null,"code":"insufficient_quota"}}`,
			model.ErrorKindQuota},
		{"429 rate_limit_exceeded is a rate limit", http.StatusTooManyRequests,
			`{"error":{"message":"Rate limit reached for gpt-4o-mini in organization org-abc on requests per min (RPM): Limit 3, Used 3, Requested 1. Please try again in 20s.","type":"requests","param":null,"code":"rate_limit_exceeded"}}`,
			model.ErrorKindRateLimit},
		{"503 overloaded is unavailable", http.StatusServiceUnavailable,
			`{"error":{"message":"The engine is currently overloaded, please try again later.","type":"server_error","param":null,"code":null}}`,
			model.ErrorKindUnavailable},
		{"finish_reason length is text too long", http.StatusOK,
			`{"id":"chatcmpl-1","object":"chat.completion","created":1,"model":"gpt-4o-mini","choices":[{"index":0,"message":{"role":"assistant","content":"你好，这是一段被截断的"},"finish_reason":"length"}],"usage":{"prompt_tokens":10,"completion_tokens":16,"total_tokens":26}}`,
			model.ErrorKindTooLong},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := providerServer(t, tc.status, "application/json", tc.body)
			tr := engine.NewOpenAI(&engine.EngineConfig{Engine: "openai", APIKey: key, Endpoint: srv.URL}, srv.Client())
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, key)
		})
	}
}
