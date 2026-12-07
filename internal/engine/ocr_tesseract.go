package engine

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"time"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
)

var (
	// ErrEmptyImage means the image data is empty.
	ErrEmptyImage = errors.New(i18n.T("err.ocr_empty_image"))
	// ErrNoScreenshot means the current platform doesn't support system screenshots.
	ErrNoScreenshot = errors.New(i18n.T("err.ocr_screenshot_unsupported"))
	// ErrTesseractNotFound means the tesseract binary wasn't found on this machine.
	ErrTesseractNotFound = errors.New(i18n.T("err.ocr_tesseract_not_found"))
	// ErrCaptureCancelled means the user ended the interactive region picker without choosing a
	// region (issue #245): Esc, or a selection with nothing in it. It is the user's stop, not a
	// failure, so it carries no user copy: the screenshot flow ends quietly on it and logs it as
	// cancelled (translate.Service.ScreenshotTranslate).
	ErrCaptureCancelled = errors.New("region capture cancelled")
)

// tesseractCandidates: GUI apps (e.g. the packaged Kai.app) launched from launchd don't
// inherit the shell's PATH, so common install locations are probed as well
// (Homebrew Apple Silicon / Intel).
var tesseractCandidates = []string{
	"/opt/homebrew/bin/tesseract",
	"/usr/local/bin/tesseract",
	"/usr/bin/tesseract",
}

// resolveTesseract returns a usable tesseract executable path; an empty string when not found.
func resolveTesseract() string {
	if p, err := exec.LookPath("tesseract"); err == nil {
		return p
	}
	for _, c := range tesseractCandidates {
		if _, err := os.Stat(c); err == nil {
			return c
		}
	}
	return ""
}

// TesseractOCR is a local OCR engine based on the system tesseract command (pure Go exec,
// no CGO). Requires tesseract installed on the machine (mac: brew install tesseract;
// linux: apt install tesseract-ocr).
// It holds its engine config; OCR-specific params (langs) are read uniformly from
// Extra(JSON), parsed with the same parseOCRExtra as vision to keep the extra format
// consistent.
type TesseractOCR struct {
	name   string
	config *EngineConfig // Holds the owning engine config; reads langs from Extra(JSON)
	bin    string        // tesseract executable path (user-specified or auto-detected)
}

// TesseractStatus describes the local tesseract install probe result, for the frontend to
// show install state per OS.
type TesseractStatus struct {
	Installed bool   `json:"installed"` // Whether a tesseract executable was found
	Path      string `json:"path"`      // The detected executable path (empty when not installed)
	Version   string `json:"version"`   // The detected version (empty when not installed), from `tesseract --version`
	OS        string `json:"os"`        // Current OS (darwin/linux/windows), lets the frontend pick the matching install command
}

// TesseractInstalled probes whether tesseract is installed locally, returning path, version
// and OS. Uses the same probe logic as NewTesseractOCR (PATH + common install locations);
// on a hit it additionally runs `tesseract --version` to extract the version (first line
// looks like tesseract 5.3.4).
func TesseractInstalled() TesseractStatus {
	status := TesseractStatus{OS: runtime.GOOS}
	if p := resolveTesseract(); p != "" {
		status.Installed = true
		status.Path = p
		status.Version = tesseractVersion(p)
	}
	return status
}

// tesseractVersion runs `tesseract --version` and extracts the version (first line looks like
// "tesseract 5.3.4"). Returns an empty string on parse failure (doesn't affect the "installed"
// verdict).
func tesseractVersion(bin string) string {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, bin, "--version").Output()
	if err != nil {
		return ""
	}
	// Example first line: tesseract 5.3.4  leptonica-1.83.0  ...
	first, _, _ := strings.Cut(strings.TrimSpace(string(out)), "\n")
	fields := strings.FieldsSeq(first)
	for f := range fields {
		// Version looks like 5.3.4 (contains dots, purely numeric segments)
		if strings.Count(f, ".") >= 1 && !strings.ContainsAny(f, " /\\") {
			return f
		}
	}
	return ""
}

// NewTesseractOCR constructs the OCR engine. cfg is the tesseract engine's EngineConfig
// (containing langs from Extra(JSON)); when bin (Endpoint) is empty, the local
// tesseract is auto-detected.
func NewTesseractOCR(cfg *EngineConfig) *TesseractOCR {
	bin := ""
	if cfg != nil {
		bin = cfg.Endpoint
	}
	if bin == "" {
		bin = resolveTesseract()
	}
	return &TesseractOCR{name: "tesseract", config: cfg, bin: bin}
}

// ocrOptions resolves the effective langs from the current config: engine Extra config >
// built-in default (chi_sim+eng). There is no timeout to resolve (issue #245, ADR-0001): the
// tesseract process runs under the request's ctx, which ends only when the user stops it.
func (t *TesseractOCR) ocrOptions() (langs string) {
	langs = DefaultOCRLangs["tesseract"]
	e := parseOCRExtra(t.name, optExtra(t.config))
	if e.Langs != "" {
		langs = e.Langs
	}
	return
}

// optExtra safely reads EngineConfig.Extra; returns an empty string when cfg is nil.
func optExtra(cfg *EngineConfig) string {
	if cfg == nil {
		return ""
	}
	return cfg.Extra
}

// Name returns the engine name.
func (t *TesseractOCR) Name() string { return t.name }

// Recognize extracts text from the image bytes. The tesseract process runs under ctx with no
// deadline of its own (issue #245, ADR-0001): it ends when it is done, or when ctx ends (the user
// stopped the request), which kills the process.
func (t *TesseractOCR) Recognize(ctx context.Context, req model.OcrRequest) (*model.OcrResult, error) {
	if len(req.ImageData) == 0 {
		return nil, ErrEmptyImage
	}
	langs := t.ocrOptions()

	tmp, err := os.CreateTemp("", "kai-ocr-*.png")
	if err != nil {
		return nil, err
	}
	defer os.Remove(tmp.Name())
	if _, err := tmp.Write(req.ImageData); err != nil {
		return nil, err
	}
	tmp.Close()

	outBase := strings.TrimSuffix(tmp.Name(), ".png")
	bin := t.bin
	if bin == "" {
		bin = "tesseract" // Fallback, so PATH problems surface in the error
	}
	cmd := exec.CommandContext(ctx, bin, tmp.Name(), outBase, "-l", langs, "--psm", "6")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		// A stopped request killed the process: that is the request's cause, never error copy
		// (the service decides cancelled from its own ctx).
		if ctx.Err() != nil {
			return nil, context.Cause(ctx)
		}
		var msg string
		if t.bin == "" {
			msg = ErrTesseractNotFound.Error()
		} else {
			msg = fmt.Sprintf("%s(%v): %s", i18n.T("err.ocr_tesseract_exec_failed"), err, stderr.String())
		}
		return nil, &OcrError{Msg: msg}
	}

	txtPath := outBase + ".txt"
	raw, err := os.ReadFile(txtPath)
	if err != nil {
		return nil, err
	}
	_ = os.Remove(txtPath)

	text := strings.TrimSpace(string(raw))
	regions := []model.OcrRegion{{Text: text, Conf: 0, Box: nil}}
	return &model.OcrResult{
		Engine:  t.name,
		Text:    text,
		Regions: regions,
	}, nil
}

// OcrError is an OCR execution error.
type OcrError struct{ Msg string }

func (e *OcrError) Error() string { return e.Msg }

// CaptureRegion pops the system's interactive region screenshot (user drag-selects) and
// returns the cropped PNG bytes. In this mode the user drags a rectangle on screen with the
// mouse; on release it is written to a temp file. Requires screen-recording permission.
// Relies on macOS's bundled screencapture (nothing to install).
//
// The picker is the user's own stop for this step (issue #245): no Kai window exists while the
// region is chosen. A picker that ends without a region (Esc, or a selection with nothing in it)
// returns ErrCaptureCancelled, which the caller treats as the user's cancel, not a failure.
func CaptureRegion(ctx context.Context) ([]byte, error) {
	switch runtime.GOOS {
	case "darwin":
		tmp, err := os.CreateTemp("", "kai-region-*.png")
		if err != nil {
			return nil, err
		}
		path := tmp.Name()
		tmp.Close()
		defer os.Remove(path)
		// -i interactive mode (user drag-selects), -x silent, no shutter sound.
		// Note: -R means "capture the given rectangle (non-interactive)" and needs
		// -R x,y,w,h values; it cannot be combined with -i — a bare "-i -R" makes
		// screencapture exit status 1 immediately. Interactive drag-select uses -i only.
		cmd := exec.CommandContext(ctx, "screencapture", "-i", "-x", path)
		if err := cmd.Run(); err != nil {
			return nil, captureRunError(ctx, err)
		}
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", i18n.T("err.ocr_read_region_failed"), err)
		}
		if len(data) == 0 {
			// screencapture exited 0 but produced an empty file (a zero-area selection, or a
			// picker that ended without writing): nothing was chosen, which is the user's stop
			// too, so downstream OCR never runs on nothing.
			return nil, ErrCaptureCancelled
		}
		return data, nil
	default:
		return nil, ErrNoScreenshot
	}
}

// CaptureScreenshot captures the full screen with the system screenshot tool, returning PNG bytes.
func CaptureScreenshot() ([]byte, error) {
	tmp, err := os.CreateTemp("", "kai-shot-*.png")
	if err != nil {
		return nil, err
	}
	path := tmp.Name()
	tmp.Close()
	defer os.Remove(path)

	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("screencapture", "-x", path)
	case "linux":
		// ImageMagick import captures the full screen
		cmd = exec.Command("import", "-window", "root", path)
	default:
		return nil, ErrNoScreenshot
	}
	if err := cmd.Run(); err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}

// captureRunError classifies screencapture's run error (issue #245). screencapture exits with
// status 1 when the user presses Esc in the picker: that is the user's stop, ErrCaptureCancelled,
// with the exit status as technical detail. Anything else (screencapture missing, a crash, another
// exit status, or a ctx that ended) is a real capture failure and keeps its error copy.
func captureRunError(ctx context.Context, err error) error {
	var exitErr *exec.ExitError
	if ctx.Err() == nil && errors.As(err, &exitErr) && exitErr.ExitCode() == 1 {
		return fmt.Errorf("%w (%v)", ErrCaptureCancelled, err)
	}
	return fmt.Errorf("%s: %w", i18n.T("err.ocr_region_capture_failed"), err)
}
