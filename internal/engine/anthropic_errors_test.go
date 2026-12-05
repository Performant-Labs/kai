package engine_test

import (
	"context"
	"net/http"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #147 (Run C, #212): Anthropic failures map to the #96 categories from the provider's real
// error shape, read from the SDK error's StatusCode / Type() and returned as *engine.HTTPError.
//
// Shapes: https://docs.anthropic.com/en/api/errors ({"type":"error","error":{"type":...,"message":...}})
//   - 401 authentication_error -> auth
//   - 403 permission_error     -> auth
//   - 402 billing_error        -> quota
//   - 429 rate_limit_error     -> rate_limit
//   - 529 overloaded_error     -> unavailable
//   - 413 request_too_large    -> too_long
//
// The "credit balance is too low" message (a 400 invalid_request_error) is marked "to be verified"
// in the story and is deliberately not pinned here.
//
// Truncation: https://docs.anthropic.com/en/api/messages (stop_reason "max_tokens": the response
// hit the requested max_tokens) -> too_long, an HTTPError with Status 0 (handoff-A finding 5).
func TestAnthropicFailureReasons(t *testing.T) {
	key := fakeKey("sk-ant-api03-", "test", "0123456789")
	cases := []struct {
		name   string
		status int
		body   string
		want   string
	}{
		{"401 authentication_error is a bad key", http.StatusUnauthorized,
			`{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"},"request_id":"req_011CTest"}`,
			model.ErrorKindAuth},
		{"403 permission_error is a key problem", http.StatusForbidden,
			`{"type":"error","error":{"type":"permission_error","message":"Your API key does not have permission to use the specified resource."},"request_id":"req_011CTest"}`,
			model.ErrorKindAuth},
		{"402 billing_error is out of credits", http.StatusPaymentRequired,
			`{"type":"error","error":{"type":"billing_error","message":"There's an issue with your billing or payment information."},"request_id":"req_011CTest"}`,
			model.ErrorKindQuota},
		{"429 rate_limit_error is a rate limit", http.StatusTooManyRequests,
			`{"type":"error","error":{"type":"rate_limit_error","message":"Number of request tokens has exceeded your per-minute rate limit"},"request_id":"req_011CTest"}`,
			model.ErrorKindRateLimit},
		{"529 overloaded_error is unavailable", 529,
			`{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"},"request_id":"req_011CTest"}`,
			model.ErrorKindUnavailable},
		{"413 request_too_large is text too long", http.StatusRequestEntityTooLarge,
			`{"type":"error","error":{"type":"request_too_large","message":"Request exceeds the maximum allowed number of bytes."},"request_id":"req_011CTest"}`,
			model.ErrorKindTooLong},
		{"stop_reason max_tokens is text too long", http.StatusOK,
			`{"id":"msg_1","type":"message","role":"assistant","model":"claude-3-5-sonnet-20241022","content":[{"type":"text","text":"部分译文"}],"stop_reason":"max_tokens","stop_sequence":null,"usage":{"input_tokens":10,"output_tokens":8192}}`,
			model.ErrorKindTooLong},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := providerServer(t, tc.status, "application/json", tc.body)
			tr := engine.NewAnthropic(&engine.EngineConfig{Engine: "anthropic", APIKey: key, Endpoint: srv.URL, HTTPClient: srv.Client()})
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, key)
		})
	}
}
