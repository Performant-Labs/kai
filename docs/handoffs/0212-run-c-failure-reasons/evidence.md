# Evidence: Run C, failure reasons (#212)

Source facts in unchanged code that the F change (Phase 5) relies on. T appends its own entries at Phase 6.

## F (Phase 5)

- **Fact:** The classifier returns an engine-set `HTTPError.Kind` before it uses the status map. The map reads 401/403 as auth, 402 as quota, 429 as rate_limit, 413/414 as too_long, 5xx as unavailable, and anything else (including Status 0) as engine. The engines set `Kind` only where this map is wrong or has no status (OpenAI 429 insufficient_quota, DeepL 456, and every in-body code) and rely on the map for the rest.
  **Source:** `internal/translate/errors.go:88-106`
  **Verbatim excerpt:**
  > func httpErrorKind(he *engine.HTTPError) string {
  > 	if he.Kind != "" {
  > 		return he.Kind
  > 	}
  > 	switch {
  > 	case he.Status == http.StatusUnauthorized, he.Status == http.StatusForbidden:
  > 		return model.ErrorKindAuth
  > 	case he.Status == http.StatusPaymentRequired:
  > 		return model.ErrorKindQuota
  > 	case he.Status == http.StatusTooManyRequests:
  > 		return model.ErrorKindRateLimit
  > 	case he.Status == http.StatusRequestEntityTooLarge, he.Status == http.StatusRequestURITooLong:
  > 		return model.ErrorKindTooLong
  > 	case he.Status >= 500 && he.Status <= 599:
  > 		return model.ErrorKindUnavailable
  > 	default:
  > 		return model.ErrorKindEngine
  > 	}
  > }

- **Fact:** When an engine's constructor fails, registerEngines registers a stub that returns the constructor's own error unchanged. That is why wrapping NewGemini's errors with `ErrAPIKey` is enough to make the user see "not configured" (#148).
  **Source:** `internal/service/engine_wrapper.go:117-122`
  **Verbatim excerpt:**
  > 		tr, err := build()
  > 		if err != nil {
  > 			w.registry.RegisterTranslator(engine.NewNotConfigured(e.Engine, err))
  > 			return
  > 		}
  > 		w.registry.RegisterTranslator(engine.WithSecrets(tr, e.APIKey, e.Secret))

- **Fact:** The not-configured stub's Translate returns that stored error as is.
  **Source:** `internal/engine/notconfigured.go:31-33`
  **Verbatim excerpt:**
  > func (s *notConfiguredTranslator) Translate(context.Context, model.TranslateRequest) (*model.TranslateResult, error) {
  > 	return nil, s.err
  > }

- **Fact:** The Apple engine already turns a negative bridge return into its buffer error. This is the error a `writeCString` that reports overflow as -1 now produces, where it used to produce a JSON parse failure of a truncated payload.
  **Source:** `internal/engine/apple_darwin.go:258-261`
  **Verbatim excerpt:**
  > 	if n < 0 {
  > 		slog.Error(i18n.T("err.apple_translate_buffer"), "from", sl, "to", tl, "text_len", len(text))
  > 		return nil, fmt.Errorf(i18n.T("err.apple_translate_buffer"))
  > 	}

- **Fact:** Every other Go caller of a bridge entry point treats a negative return as a failure, so a -1 from `writeCString` cannot be sliced as a length. The other call sites, all unchanged, guard the same way: `apple_darwin.go:299` and `:368` (`n < 0`), `correct_apple_darwin.go:24` and `:42` (`n < 0`), `ocr_vision_darwin.go:91` (`n < 0`), `doublecopy/platform_darwin.go:95` (`n <= 2`) and `:126` (`n <= 0`), and `selection/bridge_darwin.go:105` and `:124` (`n <= 0`).
  **Source:** `pkg/swiftbridge/query.go:23-25`
  **Verbatim excerpt:**
  > 	n := fn(unsafe.Pointer(&buf[0]), int32(len(buf))) //nolint:gosec // required for the Swift interop; buffer is allocated on the Go side
  > 	if n < 0 || int(n) > len(buf) {
  > 		return false, false

- **Fact:** The Apple limits probe passes the engine's own error, unwrapped, to `bufferBound`. That is why `bufferBound` matches the text of `err.apple_translate_buffer`.
  **Source:** `internal/engine/enginelimits/probe_test.go:331`
  **Verbatim excerpt:**
  > 		o.kind, o.err, o.class, o.cause = kindError, err.Error(), translate.ClassifyEngineError(err), err

- **Fact (third-party, module cache):** When an error body is not JSON, or is JSON without an `error` object, genai puts the raw body in `APIError.Message` and the HTTP status line in `Status`. For that reason `geminiHTTPError` keeps the message only when `Status` is a canonical status.
  **Source:** `google.golang.org/genai@v1.71.0/api_client.go:566-578`
  **Verbatim excerpt:**
  > 	if len(body) > 0 {
  > 		if err := json.Unmarshal(body, respWithError); err != nil {
  > 			// Handle plain text error message. File upload backend doesn't return json error message.
  > 			return APIError{Code: resp.StatusCode, Status: resp.Status, Message: string(body)}
  > 		}
  >
  > 		// Check if we successfully parsed an error response
  > 		if respWithError.ErrorInfo != nil {
  > 			return *respWithError.ErrorInfo
  > 		}
  >
  > 		// Valid JSON but no error field - treat as generic error with body content
  > 		return APIError{Code: resp.StatusCode, Status: resp.Status, Message: string(body)}

- **Fact (third-party, module cache):** The Anthropic SDK's `Error()` text contains the request URL and the raw response body. For API errors, the engine's message now renders the typed `HTTPError` (status, type, message) instead of that text.
  **Source:** `github.com/anthropics/anthropic-sdk-go@v1.75.0/internal/apierror/apierror.go:64-74`
  **Verbatim excerpt:**
  > func (r *Error) Error() string {
  > 	msg := fmt.Sprintf("%s %q: %d %s", r.Request.Method, r.Request.URL, r.Response.StatusCode, http.StatusText(r.Response.StatusCode))
  > 	if r.RequestID != "" {
  > 		msg += fmt.Sprintf(" (Request-ID: %s)", r.RequestID)
  > 	}
  > 	if r.WorkspaceID != "" {
  > 		msg += fmt.Sprintf(" (Workspace-ID: %s)", r.WorkspaceID)
  > 	}
  > 	if body := r.JSON.raw; body != "" {
  > 		msg += " " + body
  > 	}

- **Fact (Apple SDK):** `TranslationError` is a struct of static values. It can be matched against any `Error` through its `~=` operator, so `case TranslationError.x:` works in a `switch` over an `Error`. `notInstalled` is macOS 26+, below the bridge's fixed macOS 27.0 minimum (`pkg/swiftbridge/scripts/build.sh:28`, `MIN_MACOS="27.0"`).
  **Source:** `MacOSX.sdk/System/Library/Frameworks/Translation.framework/Versions/A/Modules/Translation.swiftmodule/arm64e-apple-ios-macabi.swiftinterface:72-83`
  **Verbatim excerpt:**
  > public struct TranslationError : Foundation::LocalizedError {
  >   public static let unsupportedSourceLanguage: Translation::TranslationError
  >   public static let unsupportedTargetLanguage: Translation::TranslationError
  >   public static let unsupportedLanguagePairing: Translation::TranslationError
  >   public static let unableToIdentifyLanguage: Translation::TranslationError
  >   public static let nothingToTranslate: Translation::TranslationError
  >   @available(iOS 26.0, macOS 26.0, *)
  >   public static let alreadyCancelled: Translation::TranslationError
  >   @available(iOS 26.0, macOS 26.0, *)
  >   public static let notInstalled: Translation::TranslationError
  >   public static let internalError: Translation::TranslationError
  >   public static func ~= (match: Translation::TranslationError, error: any Swift::Error) -> Swift::Bool
