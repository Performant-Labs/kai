package engine_test

import (
	"context"
	"net/http"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #151 (Run C, #212): Youdao reports a failure inside a 200 body as errorCode; the engine
// maps the code to the #96 categories as an *engine.HTTPError (Status 0, the in-body case).
//
// Codes: https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html (error code table; the
// story marks it "to be verified against the current table")
//   - 108 invalid application ID      -> auth
//   - 202 signature check failed      -> auth (a wrong appSecret signs wrongly)
//   - 401 account overdue             -> quota. Not auth: the body code 401 is not an HTTP 401,
//     and the text fallback would read the digits "401" as a rejected key.
//   - 411 access frequency limited    -> rate_limit
//   - 103 text too long               -> too_long
func TestYoudaoFailureReasons(t *testing.T) {
	appKey, appSecret := fakeKey("0123456789", "abcdef"), fakeKey("s-", "youdao-0123456789")
	cases := []struct {
		code, want string
	}{
		{"108", model.ErrorKindAuth},
		{"202", model.ErrorKindAuth},
		{"401", model.ErrorKindQuota},
		{"411", model.ErrorKindRateLimit},
		{"103", model.ErrorKindTooLong},
	}
	for _, tc := range cases {
		t.Run(tc.code, func(t *testing.T) {
			body := `{"requestId":"7d1f2a3b-4c5d-6e7f-8091-a2b3c4d5e6f7","errorCode":"` + tc.code + `","l":"null2null"}`
			srv := providerServer(t, http.StatusOK, "application/json", body)
			tr := engine.NewYoudao(&engine.EngineConfig{Engine: "youdao", APIKey: appKey, Secret: appSecret, Endpoint: srv.URL}, srv.Client())
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, appKey, appSecret)
		})
	}
}

// Issue #151 Acceptance, "the engine's existing behaviour on success is unchanged". A regression
// guard: it passes before the change and must still pass after it.
func TestYoudaoSuccessUnchanged(t *testing.T) {
	srv := providerServer(t, http.StatusOK, "application/json", `{"errorCode":"0","query":"Hello","translation":["你好"],"l":"en2zh-CHS"}`)
	tr := engine.NewYoudao(&engine.EngineConfig{Engine: "youdao", APIKey: "appkey", Secret: fakeKey("s-", "youdao"), Endpoint: srv.URL}, srv.Client())
	res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
	if err != nil {
		t.Fatalf("Translate: %v", err)
	}
	if res.Engine != "youdao" || res.Result != "你好" {
		t.Errorf("result = %+v, want engine youdao, result 你好", res)
	}
}
