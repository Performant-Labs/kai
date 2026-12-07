# Evidence: Run L (#246 / #220)

Facts from unchanged code that the fix in `internal/engine/secrets.go` and T's tests rely on.

- **Fact:** Every credentialed engine is registered through `WithSecrets` with its API key and secret, so with a saved key the registry holds the wrapper, not the bare engine.
  **Source:** `internal/service/engine_wrapper.go:122`
  **Verbatim excerpt:**
  > 		w.registry.RegisterTranslator(engine.WithSecrets(tr, e.APIKey, e.Secret))

- **Fact:** The context retranslation reaches the selected engine only through a type assertion to `engine.Prompter` on the registered translator.
  **Source:** `internal/translate/context_translate.go:171-175`
  **Verbatim excerpt:**
  > 	if tr, ok := s.registry.GetTranslator(req.Engine); ok {
  > 		if p, ok := tr.(engine.Prompter); ok {
  > 			answer, err := p.Prompt(ctx, system, user)
  > 			return contextRun{name: req.Engine, answer: answer, err: err}
  > 		}

- **Fact:** The cloud fallback finds a configured LLM by the same `engine.Prompter` assertion, in a loop over `cloudPromptEngines`.
  **Source:** `internal/translate/context_translate.go:188-195`
  **Verbatim excerpt:**
  > 	for _, n := range cloudPromptEngines {
  > 		if n == req.Engine {
  > 			continue
  > 		}
  > 		if tr, ok := s.registry.GetTranslator(n); ok {
  > 			if p, ok := tr.(engine.Prompter); ok {
  > 				answer, err := p.Prompt(ctx, system, user)
  > 				return contextRun{name: n, fallback: true, answer: answer, err: err}

- **Fact:** `withText` keeps the original error as the chain: `Error()` gives the fixed (redacted) text and `Unwrap` gives the cause, so `errors.Is` / `errors.As` still see it.
  **Source:** `internal/engine/errors.go:69-77`
  **Verbatim excerpt:**
  > func (e *textError) Error() string { return e.msg }
  > func (e *textError) Unwrap() error { return e.cause }
  >
  > // withText returns an error that reads as msg and unwraps to cause. It is how a site keeps its
  > // existing message byte for byte while adding a sentinel or a typed cause to the chain, where
  > // fmt.Errorf("...%w", cause) would append the cause's own text to it.
  > func withText(msg string, cause error) error {

- **Fact:** `SupportsAutoSource` is default-valued: an engine without the optional interface answers true. So the wrapper can always implement it and delegate.
  **Source:** `internal/engine/engine.go:30-35`
  **Verbatim excerpt:**
  > func SupportsAutoSource(t Translator) bool {
  > 	if s, ok := t.(autoSourceSupporter); ok {
  > 		return s.SupportsAutoSource()
  > 	}
  > 	return true
  > }

- **Fact:** `IsNotConfigured` is default-valued: an engine without the unexported marker answers false. The marker method is unexported, so the embedded `*secretRedactor`'s promoted `notConfigured` satisfies it inside package `engine`.
  **Source:** `internal/engine/notconfigured.go:40-53`
  **Verbatim excerpt:**
  > type notConfiguredMarker interface {
  > 	notConfigured() bool
  > }
  >
  > // IsNotConfigured reports whether t is a stand-in registered by NewNotConfigured, so a caller that
  > // counts working engines (the analytics engine list) can skip it. Registration decided this, from
  > // ValidateRequired, which stays the only definition of "configured"; this predicate only reports
  > // the decision.
  > func IsNotConfigured(t Translator) bool {
  > 	if m, ok := t.(notConfiguredMarker); ok {
  > 		return m.notConfigured()
  > 	}
  > 	return false
  > }
