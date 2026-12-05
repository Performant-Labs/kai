package main

import (
	"fmt"
	"strings"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"

	kevents "cnb.cool/dtapp/kai/internal/events"
)

// Issue #128: EventInputFill carries a struct, the text and where it came from
// (events.InputFillPayload), so the window can name the trigger of the translation it starts.
// Wails checks every emit against the type registered in init() and refuses a mismatch
// (validateCustomEvent), so the registration must change with the payload. RegisterEvent panics
// for a name already registered and names the registered type, which is how this reads it.
func TestInputFillIsRegisteredWithItsStructPayload(t *testing.T) {
	defer func() {
		msg := fmt.Sprint(recover())
		if !strings.Contains(msg, "already registered") || !strings.HasSuffix(msg, "events.InputFillPayload") {
			t.Fatalf("EventInputFill registration: %s; want it registered with events.InputFillPayload", msg)
		}
	}()
	application.RegisterEvent[struct{}](kevents.EventInputFill)
}
