package engine

import (
	"context"
	"errors"
	"os/exec"
	"testing"
	"time"
)

// Issue #245 review: only screencapture's Esc (exit status 1) is the user's stop. Every other run
// error is a real capture failure, never a quiet cancel.
func TestCaptureRunErrorOnlyExitOneIsCancel(t *testing.T) {
	exitErr := func(code string) error {
		err := exec.Command("sh", "-c", "exit "+code).Run()
		if err == nil {
			t.Fatalf("exit %s ran clean", code)
		}
		return err
	}
	ctx := context.Background()

	if err := captureRunError(ctx, exitErr("1")); !errors.Is(err, ErrCaptureCancelled) {
		t.Errorf("exit 1 (Esc) = %v, want ErrCaptureCancelled", err)
	}
	if err := captureRunError(ctx, exitErr("2")); errors.Is(err, ErrCaptureCancelled) {
		t.Errorf("exit 2 read as a cancel: %v", err)
	}
	notFound := exec.Command("kai-no-such-binary-245").Run()
	if err := captureRunError(ctx, notFound); errors.Is(err, ErrCaptureCancelled) {
		t.Errorf("missing binary read as a cancel: %v", err)
	}
	ended, cancel := context.WithCancel(context.Background())
	cancel()
	if err := captureRunError(ended, exitErr("1")); errors.Is(err, ErrCaptureCancelled) {
		t.Errorf("an ended ctx read as the picker's Esc: %v", err)
	}
}

// Issue #245 review: an older bridge's blocking call cannot be cancelled, but the Stop still
// returns at once with the ctx's cause; the call's result is dropped.
func TestRunAbandonableReturnsOnCancel(t *testing.T) {
	release := make(chan struct{})
	defer close(release)
	ctx, cancel := context.WithCancelCause(context.Background())
	stopErr := errors.New("user stop")
	go func() { time.Sleep(20 * time.Millisecond); cancel(stopErr) }()

	got := make(chan error, 1)
	go func() {
		_, err := runAbandonable(ctx, func() int32 { <-release; return 7 })
		got <- err
	}()
	select {
	case err := <-got:
		if !errors.Is(err, stopErr) {
			t.Errorf("err = %v, want the ctx's cause", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("runAbandonable did not return after the ctx ended")
	}
}

func TestRunAbandonableReturnsTheCallResult(t *testing.T) {
	n, err := runAbandonable(context.Background(), func() int32 { return 42 })
	if err != nil || n != 42 {
		t.Errorf("got (%d, %v), want (42, nil)", n, err)
	}
	ended, cancel := context.WithCancel(context.Background())
	cancel()
	called := false
	if _, err := runAbandonable(ended, func() int32 { called = true; return 1 }); err == nil || called {
		t.Errorf("an ended ctx: err = %v, called = %v; want an error and no call", err, called)
	}
}
