//go:build darwin

package engine

import (
	"context"
	"unsafe"

	"cnb.cool/dtapp/kai/pkg/swiftbridge"
)

// The bridge half of the Apple correction provider (issue #208). Both entry points must come from
// the same bridge build; a stale library without them counts as no bridge.

func bridgeCorrectUp() bool {
	return swiftbridge.Available() && swiftbridge.KaiCorrect != nil && swiftbridge.KaiCorrectAvailability != nil
}

// bridgeCorrectAvailability asks the framework whether the model can run (and for locale, when not
// empty). A synchronous query: no model call, no main-thread rule.
func bridgeCorrectAvailability(locale string) []byte {
	outBuf := make([]byte, 1<<10)
	n := swiftbridge.KaiCorrectAvailability(locale, unsafe.Pointer(&outBuf[0]), int32(len(outBuf))) //nolint:gosec // required for the Swift interop; buffer is allocated on the Go side
	if n < 0 {
		return nil
	}
	return outBuf[:n]
}

// bridgeCorrect runs the model. The call has no time limit of its own (issue #245, ADR-0001): it
// returns when the model answers, or as soon as ctx ends, through #111's seam: runCancellable asks
// the bridge to cancel the call named by this token (kai_correct_cancel), the bridge answers
// cancelled at once and the model's Task unwinds in the background. The payload's meaning, a
// cancelled one included, is decided by parseCorrectionUnder (correct.go). The call is never made
// on the main thread: the callers are service goroutines.
//
// An older dylib without the token entry (both new entries come from the same bridge build) is
// served by today's kai_correct, which cannot be cancelled: runAbandonable returns on a Stop at once
// and leaves the old call to finish in the background (its 45 s wait bounds it there).
func bridgeCorrect(ctx context.Context, req CorrectRequest) ([]byte, error) {
	outBuf := make([]byte, 1<<16) // 64 KB: the input is capped far below this, JSON escaping included
	if swiftbridge.KaiCorrectToken == nil || swiftbridge.KaiCorrectCancel == nil {
		if err := ctx.Err(); err != nil {
			return nil, context.Cause(ctx)
		}
		n, err := runAbandonable(ctx, func() int32 {
			return swiftbridge.KaiCorrect(req.Instructions, req.Text, unsafe.Pointer(&outBuf[0]), int32(len(outBuf))) //nolint:gosec // required for the Swift interop; buffer is allocated on the Go side
		})
		if err != nil {
			return nil, err
		}
		if n < 0 {
			return nil, errCorrectionFailed
		}
		return outBuf[:n], nil
	}
	token := nextAppleToken()
	var n int32
	if _, err := runCancellable(ctx, token, func() []byte {
		n = swiftbridge.KaiCorrectToken(req.Instructions, req.Text, token, unsafe.Pointer(&outBuf[0]), int32(len(outBuf))) //nolint:gosec // required for the Swift interop; buffer is allocated on the Go side
		return nil
	}, func(token int64) { swiftbridge.KaiCorrectCancel(token) }); err != nil {
		// ctx had already ended: the bridge was never called, and the error is the ctx's cause.
		return nil, err
	}
	if n < 0 {
		return nil, errCorrectionFailed
	}
	return outBuf[:n], nil
}
