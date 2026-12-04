package engine

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
)

// youdaoTranslator is the Youdao Zhiyun translation engine (needs appKey + appSecret).
// Config: APIKey=appKey, Secret=appSecret.
type youdaoTranslator struct {
	appKey   string
	appSec   string
	endpoint string
	client   *http.Client
}

// NewYoudao creates the Youdao translation engine.
func NewYoudao(cfg *EngineConfig, client *http.Client) Translator {
	ep := cfg.Endpoint
	if ep == "" {
		ep = YoudaoDefaultEndpoint
	}
	return &youdaoTranslator{
		appKey:   cfg.APIKey,
		appSec:   cfg.Secret,
		endpoint: ep,
		client:   client,
	}
}

func (y *youdaoTranslator) Name() string { return "youdao" }

// youdaoLang maps a SOURCE language to Youdao's code (a lookup into the language capability
// registry; dialects alias to their base).
func youdaoLang(code string) string {
	if isAuto(code) {
		return "auto"
	}
	return sourceCode("youdao", code, strings.ToLower)
}

// youdaoTarget maps a TARGET language to Youdao's code. Exact match only: the dialects are not
// offered by Youdao and are refused, never sent as their base language.
func youdaoTarget(code string) (string, error) {
	if isAuto(code) {
		return "auto", nil
	}
	return targetCode("youdao", code, strings.ToLower)
}

type youdaoResponse struct {
	ErrorCode   string   `json:"errorCode"`
	Query       string   `json:"query"`
	Translation []string `json:"translation"`
	L           string   `json:"l"`
}

func (y *youdaoTranslator) Translate(ctx context.Context, req model.TranslateRequest) (*model.TranslateResult, error) {
	if y.appKey == "" || y.appSec == "" {
		return nil, ErrAPIKey
	}
	to, err := youdaoTarget(string(req.To))
	if err != nil {
		return nil, err
	}
	salt := strconv.Itoa(rand.Intn(1<<31) + 1)
	curtime := strconv.FormatInt(time.Now().Unix(), 10)
	q := req.Text
	// Truncate input over 20 chars (Youdao requires input = first 10 + last 10 of q)
	input := q
	if len([]rune(q)) > 20 {
		r := []rune(q)
		input = string(r[:10]) + string(r[len(r)-10:])
	}
	signRaw := y.appKey + input + salt + curtime + y.appSec
	sum := sha256.Sum256([]byte(signRaw))
	sign := hex.EncodeToString(sum[:])

	form := url.Values{}
	form.Set("q", q)
	form.Set("from", youdaoLang(string(req.From)))
	form.Set("to", to)
	form.Set("appKey", y.appKey)
	form.Set("salt", salt)
	form.Set("sign", sign)
	form.Set("signType", "v3")
	form.Set("curtime", curtime)

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, y.endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, fmt.Errorf("%s: %w", i18n.T("err.youdao_request"), err)
	}
	httpReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	resp, err := y.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", i18n.T("err.youdao_do"), err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	var yr youdaoResponse
	if err := json.Unmarshal(body, &yr); err != nil {
		return nil, fmt.Errorf("%s: %w", i18n.T("err.youdao_decode"), err)
	}
	if yr.ErrorCode != "0" {
		return nil, youdaoAPIError(yr.ErrorCode)
	}
	if len(yr.Translation) == 0 {
		return nil, fmt.Errorf(i18n.T("err.youdao_empty_result"))
	}
	from := model.Language(yr.L)
	if from == "" {
		from = echoLanguage(req.From)
	}
	return &model.TranslateResult{
		Engine: "youdao",
		From:   from,
		To:     req.To,
		Text:   req.Text,
		Result: yr.Translation[0],
	}, nil
}

// youdaoErrorKinds maps Youdao's in-body errorCode to the #96 categories (issue #151), from the
// error code table https://ai.youdao.com/DOCSIRMA/html/trans/api/wbfy/index.html (to be verified
// against the current table). Any other code is the generic engine failure.
var youdaoErrorKinds = map[string]string{
	"108": model.ErrorKindAuth,      // invalid application ID (appKey)
	"202": model.ErrorKindAuth,      // signature check failed (a wrong appSecret signs wrongly)
	"401": model.ErrorKindQuota,     // account overdue: a body code, not an HTTP 401
	"411": model.ErrorKindRateLimit, // access frequency limited
	"103": model.ErrorKindTooLong,   // query text too long
}

// youdaoAPIError is the error for a failure Youdao reports inside a 200 body: the engine's existing
// "API error <code>" text over an *HTTPError with Status 0, the code, and its category as Kind. The
// typed error is what keeps a body code like 401 from being read as an HTTP status by the text
// fallback.
func youdaoAPIError(code string) error {
	he := &HTTPError{Code: code, Kind: youdaoErrorKinds[code]}
	return withText(fmt.Sprintf(i18n.T("err.youdao_api_error"), code), he)
}
