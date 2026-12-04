package engine_test

// Shared helpers for the provider failure-reason tests of Run C (issue #212: stories #146-#151 and
// #164). They live in the external test package so each test can ask the real classifier,
// translate.ClassifyEngineError, which category the user would see: the frontend turns that
// category into its headline (translate.failedAuth / failedQuota / failedRateLimit /
// failedUnavailable / failedTooLong, frontend/src/utils/resultPane.ts, already covered by
// resultPane.test.ts), so the category is the user-facing message key.
//
// Each story's Do says the failure must come back as the typed engine.HTTPError, "so
// classification does not depend on message text". The helper therefore also requires an
// *engine.HTTPError in the chain: a failure that only classifies right through the text fallback
// (a "401" in a message, say) is not this feature.

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/translate"
)

// providerServer answers every request with status, contentType and body. x-should-retry: false
// stops the OpenAI and Anthropic SDKs from retrying a 429 or 5xx with backoff (both SDKs honour
// the header), so a case answers at once; the other engines do not read it.
func providerServer(t *testing.T, status int, contentType, body string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("x-should-retry", "false")
		if contentType != "" {
			w.Header().Set("Content-Type", contentType)
		}
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	return srv
}

// assertFailureReason checks one provider failure the way the user meets it: the error is a typed
// *engine.HTTPError (not text), the classifier puts it in wantKind, the engine's own error text
// carries none of the configured secrets, and the text has no fmt artifact.
//
// The secrets are checked against err.Error(), NOT against translate.SanitizeDetail(err.Error()):
// the sanitizer masks sk- keys, URL queries, key= pairs, Bearer tokens and HTML for every engine,
// so on the sanitized text this check could never fail whatever the engine put in its message.
func assertFailureReason(t *testing.T, err error, wantKind string, secrets ...string) {
	t.Helper()
	if err == nil {
		t.Fatalf("no error; want a %q failure", wantKind)
	}
	if _, ok := errors.AsType[*engine.HTTPError](err); !ok {
		t.Errorf("errors.As(*engine.HTTPError) = false: the failure is text only, so its category depends on message wording: %q", err.Error())
	}
	if got := translate.ClassifyEngineError(err); got != wantKind {
		t.Errorf("ClassifyEngineError = %q, want %q (error text %q)", got, wantKind, err.Error())
	}
	for _, s := range secrets {
		if s != "" && strings.Contains(err.Error(), s) {
			t.Errorf("the error text %q contains a configured secret", err.Error())
		}
	}
	if strings.Contains(err.Error(), "%!(") {
		t.Errorf("error text has a format artifact: %q", err.Error())
	}
}

// fakeKey assembles a credential-shaped string at run time, so no literal key is committed (the
// repository's secret scan); none of them is a real credential.
func fakeKey(parts ...string) string { return strings.Join(parts, "") }
