package engine_test

import (
	"context"
	"net/http"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #164 (Run C, #212): Baidu reports a failure inside a 200 body as error_code; the engine
// maps the code to the #96 categories as an *engine.HTTPError (Status 0, the in-body case). The
// success path is already guarded by baidu_test.go.
//
// Codes: https://fanyi-api.baidu.com/doc/21 (error code list; the story marks it "to be verified
// against the current table")
//   - 52003 UNAUTHORIZED USER (check the appid)  -> auth
//   - 54001 Invalid Sign (check the key)         -> auth
//   - 54003 Invalid Access Limit                 -> rate_limit
//   - 54004 insufficient account balance         -> quota
//   - 52002 SYSTEM ERROR                         -> unavailable
//
// 58002 (service closed in the console) is named in the story without a category; it is not
// pinned here.
func TestBaiduFailureReasons(t *testing.T) {
	appID, appKey := fakeKey("2025", "0123456789"), fakeKey("s-", "baidu-0123456789")
	cases := []struct {
		code, message, want string
	}{
		{"52003", "UNAUTHORIZED USER", model.ErrorKindAuth},
		{"54001", "Invalid Sign", model.ErrorKindAuth},
		{"54003", "Invalid Access Limit", model.ErrorKindRateLimit},
		{"54004", "Please recharge", model.ErrorKindQuota},
		{"52002", "SYSTEM ERROR", model.ErrorKindUnavailable},
	}
	for _, tc := range cases {
		t.Run(tc.code, func(t *testing.T) {
			body := `{"error_code":"` + tc.code + `","error_msg":"` + tc.message + `"}`
			srv := providerServer(t, http.StatusOK, "application/json", body)
			tr := engine.NewBaidu(&engine.EngineConfig{Engine: "baidu", APIKey: appID, Secret: appKey, Endpoint: srv.URL}, srv.Client())
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, appID, appKey)
		})
	}
}
