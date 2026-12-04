package engine_test

import (
	"context"
	"net/http"
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #150 (Run C, #212): Tencent TMT reports a failure inside a 200 body as
// Response.Error.Code; the engine maps the code to the #96 categories as an *engine.HTTPError
// (Status 0, the in-body case errors.go documents).
//
// Codes: common errors https://cloud.tencent.com/document/api/551/30637 and the TextTranslate
// error codes https://cloud.tencent.com/document/api/551/15619 (the story marks the table "to be
// verified against the current table")
//   - AuthFailure.SecretIdNotFound        -> auth
//   - AuthFailure.SignatureFailure        -> auth (a wrong SecretKey signs wrongly)
//   - RequestLimitExceeded                -> rate_limit
//   - FailedOperation.NoFreeAmount        -> quota (this month's free amount is used up)
//   - FailedOperation.ServiceIsolate      -> quota (the account is suspended for arrears)
//   - UnsupportedOperation.TextTooLong    -> too_long
//   - InternalError                       -> unavailable
//   - RequestLimitExceeded.<sub-code>     -> rate_limit (family rule: the table lists several
//     sub-codes such as RequestLimitExceeded.UinLimitExceeded; the one used here is representative
//     of the family and "to be verified" against the current table)
//   - InternalError.<sub-code>            -> unavailable (family rule; InternalError.BackendTimeout
//     is representative and "to be verified" against the current table)
func TestTencentFailureReasons(t *testing.T) {
	id, secret := fakeKey("AKID", "Test0123456789abcdef"), fakeKey("sk-", "tencent-0123456789")
	cases := []struct {
		code, message, want string
	}{
		{"AuthFailure.SecretIdNotFound", "The SecretId is not found, please ensure that your SecretId is correct.", model.ErrorKindAuth},
		{"AuthFailure.SignatureFailure", "The provided credentials could not be validated. Please check your signature is correct.", model.ErrorKindAuth},
		{"RequestLimitExceeded", "Your current request times equals to `21` in a second, which exceeds the frequency limit `20` for a second. Please reduce the frequency of calls.", model.ErrorKindRateLimit},
		{"FailedOperation.NoFreeAmount", "本月免费额度已用完，如需继续使用您可以在机器翻译控制台升级为付费使用。", model.ErrorKindQuota},
		{"FailedOperation.ServiceIsolate", "账号因为欠费停止服务，请在腾讯云账户充值。", model.ErrorKindQuota},
		{"UnsupportedOperation.TextTooLong", "单次请求text超过长度限制，请保证单次请求长度低于6000。", model.ErrorKindTooLong},
		{"InternalError", "内部错误。", model.ErrorKindUnavailable},
		{"RequestLimitExceeded.UinLimitExceeded", "Your account request times exceed the limit. Please reduce the frequency of calls.", model.ErrorKindRateLimit},
		{"InternalError.BackendTimeout", "Backend service timed out.", model.ErrorKindUnavailable},
	}
	for _, tc := range cases {
		t.Run(tc.code, func(t *testing.T) {
			body := `{"Response":{"Error":{"Code":"` + tc.code + `","Message":"` + tc.message + `"},"RequestId":"0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0"}}`
			srv := providerServer(t, http.StatusOK, "application/json", body)
			tr := engine.NewTencent(&engine.EngineConfig{Engine: "tencent", APIKey: id, Secret: secret, Endpoint: srv.URL}, srv.Client())
			res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
			if err == nil {
				t.Fatalf("no error; got result %+v", res)
			}
			assertFailureReason(t, err, tc.want, id, secret)
		})
	}
}

// Issue #150 Acceptance, "the engine's existing behaviour on success is unchanged". A regression
// guard: it passes before the change and must still pass after it.
func TestTencentSuccessUnchanged(t *testing.T) {
	srv := providerServer(t, http.StatusOK, "application/json", `{"Response":{"TargetText":"你好","Source":"en","Target":"zh","RequestId":"x"}}`)
	tr := engine.NewTencent(&engine.EngineConfig{Engine: "tencent", APIKey: "id", Secret: fakeKey("s-", "tencent"), Endpoint: srv.URL}, srv.Client())
	res, err := tr.Translate(context.Background(), model.TranslateRequest{Text: "Hello", From: model.EN, To: model.ZH})
	if err != nil {
		t.Fatalf("Translate: %v", err)
	}
	if res.Engine != "tencent" || res.Result != "你好" || res.From != "en" {
		t.Errorf("result = %+v, want engine tencent, result 你好, from en", res)
	}
}
