package translate

import (
	"testing"

	"cnb.cool/dtapp/kai/internal/engine"
	"cnb.cool/dtapp/kai/internal/model"
)

// Issue #220: registerEngines registers every engine with a saved key through engine.WithSecrets.
// The retranslation in a context (#48) finds an LLM by asserting engine.Prompter on the registered
// translator, at two places: the selected engine, and the cloud fallback. Both must still reach an
// LLM engine once it is wrapped.

// storedKey is a key-shaped API key, assembled at run time so no literal key-shaped string is
// committed (secret scan). It is not a real credential.
func storedKey() string { return "sk-" + "live-context0123456789" }

// The selected engine has a saved key: it runs the retranslation itself.
func TestContextTranslateReachesTheSelectedEngineWithAStoredKey(t *testing.T) {
	llm := &fakeLLM{name: "openai", out: "I need tomorrow's meeting"}
	svc := newContextService(t, nil, &fakeSystem{name: "apple"}, engine.WithSecrets(llm, storedKey()))
	got := svc.RetranslateWithContext(ctxReq("openai", "junta means a meeting"))
	if llm.callCount() != 1 {
		t.Fatalf("the wrapped engine's Prompt ran %d times, want 1 (got %+v)", llm.callCount(), got)
	}
	if got.Status != model.ContextTranslateOK || got.Result != "I need tomorrow's meeting" || got.Engine != "openai" || got.Fallback {
		t.Fatalf("got %+v, want ok from openai, no fallback", got)
	}
}

// The selected engine cannot follow a context and the device model is off: the cloud fallback
// finds the LLM with a saved key.
func TestContextTranslateFallsBackToACloudEngineWithAStoredKey(t *testing.T) {
	fc := &fakeCorrector{status: engine.CorrectionAppleIntelligenceOff}
	cloud := &fakeLLM{name: "anthropic", out: "cloud answer"}
	svc := newContextService(t, fc, &fakeSystem{name: "apple"}, engine.WithSecrets(cloud, storedKey()))
	got := svc.RetranslateWithContext(ctxReq("apple", "be formal"))
	if cloud.callCount() != 1 {
		t.Fatalf("the wrapped cloud engine's Prompt ran %d times, want 1 (got %+v)", cloud.callCount(), got)
	}
	if got.Status != model.ContextTranslateOK || got.Result != "cloud answer" || got.Engine != "anthropic" || !got.Fallback {
		t.Fatalf("got %+v, want anthropic as a fallback", got)
	}
}
