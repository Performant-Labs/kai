//go:build darwin

package engine

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log/slog"
	"math"
	"unsafe"

	"cnb.cool/dtapp/kai/internal/i18n"
	"cnb.cool/dtapp/kai/internal/model"
	"cnb.cool/dtapp/kai/pkg/swiftbridge"
)

// VisionOCR calls macOS's system Vision.framework for offline OCR (zero-install, no local
// tesseract needed).
// It loads the Swift bridge dynamic library at runtime via purego (pkg/swiftbridge). After
// changing Swift code, just rebuild internal/swift/build.sh (produces the .dylib and copies
// it into pkg/swiftbridge); the runtime Dlopen then loads the latest code, no relinking.
type VisionOCR struct {
	name   string
	config *EngineConfig // Holds the owning engine config; reads OCR-specific params from Extra(JSON)
}

// NewVisionOCR constructs the system OCR engine. cfg is the vision engine's EngineConfig
// (containing the OCR params in Extra).
func NewVisionOCR(cfg *EngineConfig) *VisionOCR {
	return &VisionOCR{name: "vision", config: cfg}
}

// Name returns the engine name.
func (v *VisionOCR) Name() string { return v.name }

// ocrOptions resolves the effective correct / retry from the current config and this request.
// Priority: explicit req override > engine Extra config > built-in defaults (true / 2).
// Extra(JSON) is parsed with the unified parseOCRExtra, keeping the extra format consistent
// with tesseract.
// retry is the "extra retries count (excluding the first attempt)": Extra explicitly 0 =>
// retries disabled (first attempt only); Extra missing the field (nil) => falls back to the
// default 2; req.RetryCount>0 overrides explicitly.
// There is no timeout to resolve (issue #245, ADR-0001): a recognition runs until Vision answers
// or the user stops the request.
func (v *VisionOCR) ocrOptions(req model.OcrRequest) (correct bool, retryCount int) {
	correct = true
	retryCount = DefaultOCRRetryCount
	e := parseOCRExtra(v.name, optExtra(v.config))
	if e.RetryCount != nil {
		retryCount = *e.RetryCount // 0 allowed (retries disabled)
	}
	if e.Correct != nil {
		correct = *e.Correct
	}
	if req.CorrectText != nil {
		correct = *req.CorrectText
	}
	if req.RetryCount > 0 {
		retryCount = req.RetryCount
	}
	return
}

// olderBridgeOCRWaitSec is the wait handed to an older dylib's kai_ocr, which still takes one
// (older dylib only, issue #245): that entry clamps the value to at least 1 s, so 0 cannot mean
// "no limit". The largest int32 is a wait no recognition reaches. The current bridge's token entry
// takes no wait at all.
const olderBridgeOCRWaitSec = math.MaxInt32

// Recognize runs Vision OCR on the image bytes.
//
// The call has no time limit of its own (issue #245, ADR-0001): it returns when Vision is done,
// or when ctx ends. A ctx that ends first cancels the Swift call through #111's seam
// (runCancellable + kai_ocr_cancel), and Recognize returns context.Cause(ctx), never error copy:
// the translate service decides cancelled from that cause. An older dylib without the token entry
// is served by the old kai_ocr, which cannot be cancelled and finishes by itself.
func (v *VisionOCR) Recognize(ctx context.Context, req model.OcrRequest) (*model.OcrResult, error) {
	if len(req.ImageData) == 0 {
		return nil, ErrEmptyImage
	}

	correct, retryCount := v.ocrOptions(req)

	b64 := base64.StdEncoding.EncodeToString(req.ImageData)

	// Degrade safely when the dylib isn't loaded (non-macOS / missing / wrong path), avoiding
	// a nil function-pointer panic.
	if !swiftbridge.Available() {
		return nil, fmt.Errorf(i18n.T("err.swiftbridge_unavailable"))
	}
	outBuf := make([]byte, 1<<20) // 1MB output buffer, enough for region details of large-image OCR
	n, err := v.callBridge(ctx, b64, correct, retryCount, outBuf)
	if err != nil {
		// ctx had already ended: the bridge was never called, and the error is the ctx's cause.
		return nil, err
	}
	slog.Debug(i18n.T("log.vision_ocr_call"), "n", int(n), "out_cap", len(outBuf), "correct", correct, "retry", retryCount)
	if n < 0 {
		slog.Error(i18n.T("err.vision_ocr_buffer"), "n", int(n))
		return nil, fmt.Errorf(i18n.T("err.vision_ocr_buffer"))
	}

	payload := bytes.TrimRight(outBuf[:n], "\x00")
	var resp swiftbridge.OCRSuccess
	if err := json.Unmarshal(payload, &resp); err != nil {
		slog.Error(i18n.T("err.vision_ocr_parse"), "raw", string(payload), "error", err)
		return nil, fmt.Errorf("%s: %w", i18n.T("err.vision_ocr_parse"), err)
	}
	if resp.Code != "" {
		// A cancelled payload that ctx asked for ends as the ctx's cause (appleCancelOutcome, the
		// one place that decides), never as error copy.
		if cancelErr, handled := appleCancelOutcome(ctx, resp.Code); handled {
			return nil, cancelErr
		}
		// Swift custom error: render user-visible copy via Go-side i18n by error code, with
		// detail as the technical context.
		// Known codes map to err.apple_<code>; unknown codes (a cancelled payload nobody asked
		// for included) fall back to the generic OCR engine error copy.
		var msg string
		switch resp.Code {
		case swiftbridge.BridgeErrNullImage:
			msg = i18n.T("err.apple_null_image")
		case swiftbridge.BridgeErrDecodeFailed:
			msg = i18n.T("err.apple_decode_failed")
		case swiftbridge.BridgeErrEmptyImage:
			msg = i18n.T("err.apple_empty_image")
		case swiftbridge.BridgeErrBitmapCtxFailed:
			msg = i18n.T("err.apple_bitmap_ctx_failed")
		case swiftbridge.BridgeErrBitmapRedrawFailed:
			msg = i18n.T("err.apple_bitmap_redraw_failed")
		case swiftbridge.BridgeErrOcrTimeout:
			// Only an older dylib's own wait can answer this (the current bridge has none).
			msg = i18n.T("err.apple_ocr_timeout")
		case swiftbridge.BridgeErrAppleOcr:
			slog.Error(i18n.T("err.vision_ocr_engine"), "detail", resp.Detail)
			msg = i18n.T("err.vision_ocr_engine")
		default:
			slog.Error(i18n.T("err.vision_ocr_engine"), "code", resp.Code, "detail", resp.Detail)
			msg = i18n.T("err.vision_ocr_engine")
		}
		if resp.Detail != "" {
			msg = msg + " (" + resp.Detail + ")"
		}
		return nil, fmt.Errorf("%s", msg)
	}

	regions := make([]model.OcrRegion, 0, len(resp.Regions))
	for _, r := range resp.Regions {
		// Swift returns box as [x, y, w, h]; the model's OcrRegion.Box is [x1,y1,x2,y2].
		box := r.Box
		if len(box) == 4 {
			box = []int{box[0], box[1], box[0] + box[2], box[1] + box[3]}
		}
		regions = append(regions, model.OcrRegion{Text: r.Text, Conf: r.Conf, Box: box})
	}

	slog.Debug(i18n.T("log.vision_ocr_done"), "text_len", len(resp.Text), "regions", len(regions), "correct", correct)
	return &model.OcrResult{
		Engine:  v.name,
		Text:    resp.Text,
		Regions: regions,
	}, nil
}

// callBridge is the raw blocking Vision call: it returns the payload length the bridge wrote into
// outBuf. With the current bridge it is the token entry, run through runCancellable so a ctx that
// ends cancels the Swift work (kai_ocr_cancel); both entries come from the same bridge build. An
// older dylib without them gets the old kai_ocr, which cannot be cancelled but is abandoned on a Stop. Its only error is a ctx
// that ended (the old entry then returns at once through runAbandonable, its call left to finish).
func (v *VisionOCR) callBridge(ctx context.Context, b64 string, correct bool, retryCount int, outBuf []byte) (int32, error) {
	retry := int32(min(retryCount, math.MaxInt32)) //nolint:gosec // clamped above
	if swiftbridge.KaiOCRToken == nil || swiftbridge.KaiOCRCancel == nil {
		if err := ctx.Err(); err != nil {
			return 0, context.Cause(ctx)
		}
		// Call the Swift bridge: unsafe.Pointer is required for the C/Swift interop. The old entry has no
		// cancel, so runAbandonable returns on a Stop and leaves the call to finish (outBuf is not read).
		return runAbandonable(ctx, func() int32 {
			return swiftbridge.KaiOCR(b64, unsafe.Pointer(&outBuf[0]), int32(len(outBuf)), boolToInt32(correct), olderBridgeOCRWaitSec, retry) //nolint:gosec // required for the Swift interop; buffer is allocated on the Go side
		})
	}
	token := nextAppleToken()
	var n int32
	_, err := runCancellable(ctx, token, func() []byte {
		n = swiftbridge.KaiOCRToken(b64, token, unsafe.Pointer(&outBuf[0]), int32(len(outBuf)), boolToInt32(correct), retry) //nolint:gosec // required for the Swift interop; buffer is allocated on the Go side
		return nil
	}, func(token int64) { swiftbridge.KaiOCRCancel(token) })
	return n, err
}

// boolToInt32 converts a Go bool to a C int (1/0) for purego's int32 parameters.
func boolToInt32(b bool) int32 {
	if b {
		return 1
	}
	return 0
}
