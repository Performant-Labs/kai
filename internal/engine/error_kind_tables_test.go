package engine

import (
	"testing"

	"cnb.cool/dtapp/kai/internal/model"
)

// Every provider code an engine maps to a failure kind is pinned here, one row per code, so that
// deleting or changing any entry fails a test (#146-#151, #164). The per-engine table tests drive
// a representative code of each kind end to end through the engine; these rows cover the rest of
// each table. Each table must also hold nothing that is not listed here.
func TestProviderErrorKindTables(t *testing.T) {
	tables := []struct {
		name string
		got  map[string]string
		want map[string]string
	}{
		{"anthropic", anthropicErrorKinds, map[string]string{
			"authentication_error": model.ErrorKindAuth,
			"permission_error":     model.ErrorKindAuth,
			"billing_error":        model.ErrorKindQuota,
			"rate_limit_error":     model.ErrorKindRateLimit,
			"overloaded_error":     model.ErrorKindUnavailable,
			"request_too_large":    model.ErrorKindTooLong,
		}},
		{"baidu", baiduErrorKinds, map[string]string{
			"52003": model.ErrorKindAuth,
			"54001": model.ErrorKindAuth,
			"54003": model.ErrorKindRateLimit,
			"54005": model.ErrorKindRateLimit,
			"54004": model.ErrorKindQuota,
			"52001": model.ErrorKindUnavailable,
			"52002": model.ErrorKindUnavailable,
		}},
		{"gemini", geminiStatusKinds, map[string]string{
			"PERMISSION_DENIED":  model.ErrorKindAuth,
			"UNAUTHENTICATED":    model.ErrorKindAuth,
			"RESOURCE_EXHAUSTED": model.ErrorKindRateLimit,
			"UNAVAILABLE":        model.ErrorKindUnavailable,
			"INTERNAL":           model.ErrorKindUnavailable,
		}},
		{"tencent", tencentErrorKinds, map[string]string{
			"AuthFailure.SecretIdNotFound":     model.ErrorKindAuth,
			"AuthFailure.InvalidSecretId":      model.ErrorKindAuth,
			"AuthFailure.SignatureFailure":     model.ErrorKindAuth,
			"FailedOperation.NoFreeAmount":     model.ErrorKindQuota,
			"FailedOperation.ServiceIsolate":   model.ErrorKindQuota,
			"ResourceInsufficient":             model.ErrorKindQuota,
			"UnsupportedOperation.TextTooLong": model.ErrorKindTooLong,
			"RequestLimitExceeded":             model.ErrorKindRateLimit,
			"InternalError":                    model.ErrorKindUnavailable,
		}},
		{"youdao", youdaoErrorKinds, map[string]string{
			"108": model.ErrorKindAuth,
			"202": model.ErrorKindAuth,
			"401": model.ErrorKindQuota,
			"411": model.ErrorKindRateLimit,
			"103": model.ErrorKindTooLong,
		}},
	}
	for _, tb := range tables {
		for code, want := range tb.want {
			if got, ok := tb.got[code]; !ok || got != want {
				t.Errorf("%s: code %q maps to %q (present %v), want %q", tb.name, code, got, ok, want)
			}
		}
		for code := range tb.got {
			if _, ok := tb.want[code]; !ok {
				t.Errorf("%s: code %q is mapped but not pinned here: add its row", tb.name, code)
			}
		}
	}
}

// Tencent's lookup reads the exact entries first and then the two sub-code families.
func TestTencentErrorKindLookup(t *testing.T) {
	for code, want := range map[string]string{
		"AuthFailure.InvalidSecretId":           model.ErrorKindAuth,
		"ResourceInsufficient":                  model.ErrorKindQuota,
		"RequestLimitExceeded.UinLimitExceeded": model.ErrorKindRateLimit,
		"InternalError.BackendTimeout":          model.ErrorKindUnavailable,
		"AuthFailure.Unknown":                   "",
		"Something.Else":                        "",
	} {
		if got := tencentErrorKind(code); got != want {
			t.Errorf("tencentErrorKind(%q) = %q, want %q", code, got, want)
		}
	}
}
