package engine

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"
)

// Issue #220: WithSecrets hid the Prompter interface of the LLM engines behind its decorator, so
// once an OpenAI, Anthropic or Gemini key was saved the retranslation in a context (#48) could no
// longer reach the engine. These tests pin that every optional interface of the engine stays
// visible through the wrapper, and only those the engine really has.

// promptEngine is a fakeEngine that can also run a prompt (Prompter). It records what reached it.
type promptEngine struct {
	fakeEngine
	answer  string
	perr    error
	calls   int
	gotCtx  context.Context
	gotSys  string
	gotUser string
}

func (p *promptEngine) Prompt(ctx context.Context, system, user string) (string, error) {
	p.calls++
	p.gotCtx, p.gotSys, p.gotUser = ctx, system, user
	return p.answer, p.perr
}

type secretsCtxKey struct{}

// testSecrets returns a key-shaped API key and a secret, assembled at run time so no literal
// key-shaped string is committed (secret scan). They are not real credentials.
func testSecrets() (key, secret string) {
	return "sk-" + "live-prompt0123456789", "s3cr3t-" + "prompt-value"
}

// #220 AC1 + AC2: a wrapped Prompter engine is a Prompter, the call reaches the engine with the
// same arguments, and an error that echoes the secrets comes back redacted with its chain intact.
func TestWithSecretsForwardsPrompterAndRedactsItsError(t *testing.T) {
	key, sec := testSecrets()
	inner := &promptEngine{
		fakeEngine: fakeEngine{name: "openai"},
		perr:       fmt.Errorf("prompt failed key=%s secret=%s: %w", key, sec, &HTTPError{Status: 401, Message: "bad " + key}),
	}
	w := WithSecrets(inner, key, sec)
	p, ok := w.(Prompter)
	if !ok {
		t.Fatalf("WithSecrets(Prompter engine) = %T, which does not implement Prompter: the context retranslation cannot reach it", w)
	}

	ctx := context.WithValue(context.Background(), secretsCtxKey{}, "marker")
	_, err := p.Prompt(ctx, "SYS", "USER")
	if inner.calls != 1 {
		t.Fatalf("inner Prompt calls = %d, want 1", inner.calls)
	}
	if inner.gotSys != "SYS" || inner.gotUser != "USER" {
		t.Errorf("inner Prompt got (%q, %q), want (SYS, USER)", inner.gotSys, inner.gotUser)
	}
	if inner.gotCtx == nil || inner.gotCtx.Value(secretsCtxKey{}) != "marker" {
		t.Error("inner Prompt did not receive the caller's context")
	}
	if err == nil {
		t.Fatal("Prompt error was dropped")
	}
	if strings.Contains(err.Error(), key) || strings.Contains(err.Error(), sec) {
		t.Errorf("secret leaked in the Prompt error: %q", err.Error())
	}
	// Only the secrets change: the rest of the engine's text is kept byte for byte.
	if want := strings.ReplaceAll(strings.ReplaceAll(inner.perr.Error(), key, "***"), sec, "***"); err.Error() != want {
		t.Errorf("Prompt error = %q, want %q", err.Error(), want)
	}
	var he *HTTPError
	if !errors.As(err, &he) || he.Status != 401 {
		t.Errorf("errors.As(*HTTPError) lost through the redacted Prompt error: %v", err)
	}
}

// #220 AC2: a successful Prompt answer is returned exactly as the engine gave it.
func TestWithSecretsPassesPromptAnswerThrough(t *testing.T) {
	key, _ := testSecrets()
	inner := &promptEngine{fakeEngine: fakeEngine{name: "anthropic"}, answer: "  I need tomorrow's meeting\n"}
	p, ok := WithSecrets(inner, key).(Prompter)
	if !ok {
		t.Fatal("WithSecrets(Prompter engine) does not implement Prompter")
	}
	got, err := p.Prompt(context.Background(), "s", "u")
	if err != nil || got != inner.answer {
		t.Errorf("Prompt = (%q, %v), want the inner answer %q unchanged and no error", got, err, inner.answer)
	}
}

// #220 AC1: an engine that cannot run a prompt (Google, DeepL, Apple, ...) must not gain Prompter
// through the wrapper, or the retranslation would pick it and fail instead of falling back.
// Constraint pin: this holds before the fix too; it fails if the fix adds Prompt to every wrapper.
func TestWithSecretsDoesNotAddPrompter(t *testing.T) {
	key, _ := testSecrets()
	if w, ok := WithSecrets(&fakeEngine{name: "deepl"}, key).(Prompter); ok {
		t.Errorf("WithSecrets(non-Prompter engine) = %T implements Prompter", w)
	}
}

// #220 AC4: the guard against the next hidden interface. Every real translator constructor, wrapped
// as registerEngines wraps it, must answer each optional interface the same as the bare engine.
// A new optional interface that code asserts on a registered Translator belongs in probes.
func TestWithSecretsKeepsEveryOptionalInterfaceOfEachEngine(t *testing.T) {
	key, sec := testSecrets()
	hc := &http.Client{}
	cfg := func(name string) *EngineConfig {
		return &EngineConfig{Engine: name, APIKey: key, Secret: sec, HTTPClient: hc}
	}
	gemini := func() Translator {
		g, err := NewGemini(cfg("gemini"))
		if err != nil {
			t.Fatalf("NewGemini: %v", err)
		}
		return g
	}
	engines := map[string]func() Translator{
		"apple":     NewApple,
		"google":    func() Translator { return NewGoogle("", hc) },
		"deepl":     func() Translator { return NewDeepL(cfg("deepl"), hc) },
		"baidu":     func() Translator { return NewBaidu(cfg("baidu"), hc) },
		"tencent":   func() Translator { return NewTencent(cfg("tencent"), hc) },
		"youdao":    func() Translator { return NewYoudao(cfg("youdao"), hc) },
		"openai":    func() Translator { return NewOpenAI(cfg("openai"), hc) },
		"anthropic": func() Translator { return NewAnthropic(cfg("anthropic")) },
		"gemini":    gemini,
		// Not wrapped in production, but the only engine whose marker is true: it proves the
		// marker is forwarded rather than answered false by default.
		"notconfigured": func() Translator { return NewNotConfigured("openai", ErrAPIKey) },
		// The only engine whose SupportsAutoSource is false on every platform.
		"noauto": func() Translator { return &noAutoEngine{fakeEngine{name: "noauto"}} },
	}
	probes := map[string]func(Translator) bool{
		"Prompter":           func(t Translator) bool { _, ok := t.(Prompter); return ok },
		"SupportsAutoSource": SupportsAutoSource,
		"IsNotConfigured":    IsNotConfigured,
	}
	// The LLM engines must be Prompters bare, or this guard compares nothing for them.
	for _, n := range []string{"openai", "anthropic", "gemini"} {
		if !probes["Prompter"](engines[n]()) {
			t.Fatalf("bare %s is not a Prompter; the guard's premise is broken", n)
		}
	}
	for name, build := range engines {
		t.Run(name, func(t *testing.T) {
			bare := build()
			wrapped := WithSecrets(bare, key, sec)
			if wrapped == bare {
				t.Fatal("WithSecrets with a non-empty key returned the engine unwrapped; the guard tests nothing")
			}
			for probe, answer := range probes {
				if b, w := answer(bare), answer(wrapped); b != w {
					t.Errorf("%s: bare engine says %v, wrapped engine says %v", probe, b, w)
				}
			}
		})
	}
}
