package engine_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #149 (Run C, #212): DeepL failures are judged by the HTTP status BEFORE the body is
// decoded, so an error answer whose body is empty or not JSON keeps its status, and the status
// maps to the #96 categories as an *engine.HTTPError.
//
// Status codes: https://developers.deepl.com/docs/best-practices/error-handling and
// https://developers.deepl.com/api-reference/translate (Errors)
//   - 403 authorization failed (DeepL often answers it with an empty body) -> auth
//   - 456 quota exceeded ({"message":"Quota Exceeded"})                     -> quota
//   - 429 too many requests                                                 -> rate_limit
//   - 503 service unavailable (an HTML page from the edge)                  -> unavailable
//   - 413 request size exceeds the limit (body shape to be verified)        -> too_long
func TestDeepLFailureReasons(t *testing.T) {
	key := fakeKey("0123abcd-4567-89ef-", "0123-456789abcdef", ":fx")
	cases := []struct {
		name        string
		status      int
		contentType string
		body        string
		want        string
	}{
		{"403 with an empty body is a bad key", http.StatusForbidden, "", "", model.ErrorKindAuth},
		{"456 is quota exceeded", 456, "application/json", `{"message":"Quota Exceeded"}`, model.ErrorKindQuota},
		{"429 is a rate limit", http.StatusTooManyRequests, "application/json", `{"message":"Too many requests"}`, model.ErrorKindRateLimit},
		{"503 with an HTML body is unavailable", http.StatusServiceUnavailable, "text/html",
			`<html><head><title>503 Service Temporarily Unavailable</title></head><body><center><h1>503 Service Temporarily Unavailable</h1></center></body></html>`,
			model.ErrorKindUnavailable},
		{"413 is text too long", http.StatusRequestEntityTooLarge, "application/json", `{"message":"Request Entity Too Large"}`, model.ErrorKindTooLong},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := providerServer(t, tc.status, tc.contentType, tc.body)
			tr := engine.NewDeepL(&engine.EngineConfig{Engine: "deepl", APIKey: key, Endpoint: srv.URL}, srv.Client())
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, key)
			// On the engine's own text, not the sanitized one: SanitizeDetail replaces HTML for
			// every engine, so only err.Error() shows whether deeplHTTPError kept the page out.
			if text := err.Error(); strings.Contains(strings.ToLower(text), "<html") || strings.Contains(text, "<title") {
				t.Errorf("the error text %q carries the raw HTML body", text)
			}
		})
	}
}

// Issue #149 Acceptance, "the engine's existing behaviour on success is unchanged": checking the
// status first must not change a 200 answer. A regression guard: it passes before the change and
// must still pass after it.
func TestDeepLSuccessUnchanged(t *testing.T) {
	srv := providerServer(t, http.StatusOK, "application/json", `{"translations":[{"detected_source_language":"EN","text":"你好"}]}`)
	tr := engine.NewDeepL(&engine.EngineConfig{Engine: "deepl", APIKey: fakeKey("k-", "deepl"), Endpoint: srv.URL}, srv.Client())
	res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", To: model.ZH})
	if err != nil {
		t.Fatalf("Translate: %v", err)
	}
	if res.Engine != "deepl" || res.Result != "你好" || res.From != "en" {
		t.Errorf("result = %+v, want engine deepl, result 你好, from en (the detected language, lower-cased)", res)
	}
}
