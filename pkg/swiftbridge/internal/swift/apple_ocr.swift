// apple_ocr.swift
// Vision OCR @_cdecl entries: kai_ocr / kai_ocr_token / kai_ocr_cancel.
// Depends on bridge_errors.swift (error codes / Codable / encoding helpers),
// bridge_common.swift (writeCString),
// bridge_log.swift（bridgeFileLog / bridgeLogText）。
import AppKit
import ApplicationServices
import CoreGraphics
import Foundation
import ImageIO
import NaturalLanguage
import Translation
import UniformTypeIdentifiers
import Vision

// MARK: - OCR jobs (issue #245)
//
// The recognition has no timer (ADR-0001): it takes as long as Vision needs, and the only ways out
// of the wait are the recognition's own result and kai_ocr_cancel, which the Go engine calls when
// the user stops the request. Each kai_ocr_token call therefore gets a job, registered under the
// token the Go side chose, so a cancel can find it. The job and its registry are #111's TranslateJob
// and TranslateRegistry (apple_translate.swift), with an instance of their own: first result wins,
// a cancel that arrives before its call is remembered, and the lock order stated there holds.
let ocrRegistry = TranslateRegistry()

/// The Vision request in flight for one recognition, so a cancel can stop Vision itself and not
/// only stop waiting for it. Every field is guarded by lock, which is what makes @unchecked
/// Sendable true; VNRequest.cancel() is never called with the lock held.
final class OCRRequestHolder: @unchecked Sendable {
  private let lock = NSLock()
  private var request: VNRequest? = nil
  private var cancelled = false

  /// Records the request about to run; false when the recognition was already cancelled (the
  /// caller then does not run it).
  func begin(_ r: VNRequest) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    if cancelled { return false }
    request = r
    return true
  }

  /// Cancels the request in flight, and every later one.
  func cancel() {
    lock.lock()
    cancelled = true
    let running = request
    lock.unlock()
    running?.cancel()
  }

  var isCancelled: Bool {
    lock.lock()
    defer { lock.unlock() }
    return cancelled
  }
}

// kai_ocr: the older entry point, kept so a Go side built against it still loads (issue #245). It
// takes a timeout_sec that is ignored: the recognition has no timer, and this entry cannot be
// cancelled (token 0). The current Go side calls kai_ocr_token.
// Parameter order/types must match the Go side's declaration (swiftbridge.KaiOCR).
@_cdecl("kai_ocr")
public func kai_ocr(
  _ base64: UnsafePointer<CChar>?,
  _ out: UnsafeMutablePointer<CChar>?,
  _ out_cap: Int32,
  _ correct: Int32,
  _ timeout_sec: Int32,
  _ retry: Int32
) -> Int32 {
  kaiOcrImpl(base64: base64, token: 0, out: out, out_cap: out_cap, correct: correct, retry: retry)
}

// kai_ocr_token: runs Vision text recognition on the provided image (base64 PNG/JPEG; Chinese by
// default, more languages supported), as the call named by token (issue #245). A separate symbol
// beside kai_ocr (#10's rule), so an older dylib without it still serves kai_ocr.
// Parameter order/types must match the Go side's declaration (swiftbridge.KaiOCRToken).
// out receives {"text":"...","regions":[{"text","conf","box"}]} (OCRSuccess); on failure it
// gets {"code":"...","detail":"..."} (BridgeError), and {"code":"cancelled",...} when
// kai_ocr_cancel stopped it.
// correct is 0/1 (the Go side's usesLanguageCorrection switch); retry is the Vision OCR
// failure-fallback retry count (<=0 uses the default 2), effective only against
// CRImageReaderError-style transient rejections. There is no timeout: the token is the way out.
@_cdecl("kai_ocr_token")
public func kai_ocr_token(
  _ base64: UnsafePointer<CChar>?,
  _ token: Int64,
  _ out: UnsafeMutablePointer<CChar>?,
  _ out_cap: Int32,
  _ correct: Int32,
  _ retry: Int32
) -> Int32 {
  kaiOcrImpl(
    base64: base64, token: token, out: out, out_cap: out_cap, correct: correct, retry: retry)
}

// kai_ocr_cancel: asks the kai_ocr_token call running under token to stop (issue #245, modelled on
// kai_translate_cancel). That call returns at once with {"code":"cancelled",...}; the Vision request
// is cancelled and the recognition unwinds in the background. Returns 1 when a running call was
// found, 0 when none was: the token is then remembered, so a kai_ocr_token that has not begun yet
// answers cancelled as soon as it does. A token of 0 or less can never be cancelled.
@_cdecl("kai_ocr_cancel")
public func kai_ocr_cancel(_ token: Int64) -> Int32 {
  let found = ocrRegistry.cancel(token)
  bridgeFileLog(bridgeLogText("ocr.cancel", token, found ? "running" : "not_running"))
  return found ? 1 : 0
}

func kaiOcrImpl(
  base64: UnsafePointer<CChar>?,
  token: Int64,
  out: UnsafeMutablePointer<CChar>?,
  out_cap: Int32,
  correct: Int32,
  retry: Int32
) -> Int32 {
  let b64 = base64.flatMap { String(cString: $0) } ?? ""
  let correctionOn = correct != 0
  let retryCount = max(Int(retry), 0)
  // Diagnostics: confirm the calling convention works (out_cap should arrive around 1<<20; out
  // must not be nil).
  bridgeFileLog(
    bridgeLogText(
      "ocr.entry", out == nil ? "nil" : "ok", out_cap, correctionOn ? "on" : "off", token),
    level: BRIDGE_LOG_DEBUG)
  bridgeFileLog(
    bridgeLogText("ocr.config", correctionOn ? "on" : "off", retryCount), level: BRIDGE_LOG_DEBUG)

  guard let data = Data(base64Encoded: b64) else {
    bridgeFileLog(bridgeLogText("ocr.base64_fail"), level: BRIDGE_LOG_WARN)
    return writeCString(
      bridgeErrorJSON(
        code: BRIDGE_ERR_DECODE_FAILED,
        detail: "base64 decode failed (len=\(b64.count))"), into: out, cap: out_cap)
  }
  guard let src = CGImageSourceCreateWithData(data as CFData, nil),
    let cg = CGImageSourceCreateImageAtIndex(src, 0, nil)
  else {
    bridgeFileLog(bridgeLogText("ocr.image_fail"), level: BRIDGE_LOG_WARN)
    return writeCString(
      bridgeErrorJSON(
        code: BRIDGE_ERR_DECODE_FAILED,
        detail: "CGImageSource decode failed (input is not a valid image)"), into: out, cap: out_cap
    )
  }

  let w = cg.width
  let h = cg.height
  guard w > 0, h > 0 else {
    bridgeFileLog(bridgeLogText("ocr.empty_size"), level: BRIDGE_LOG_WARN)
    return writeCString(
      bridgeErrorJSON(code: BRIDGE_ERR_EMPTY_IMAGE, detail: "image size is 0x0"),
      into: out, cap: out_cap)
  }

  let rawBpp = cg.bitsPerPixel
  let rawAlpha = cg.alphaInfo.rawValue
  let rawCS = cg.colorSpace?.name as String? ?? "unknown"
  bridgeFileLog(
    bridgeLogText(
      "ocr.redraw_info", rawBpp, rawAlpha, rawCS, cg.bitsPerPixel, cg.alphaInfo.rawValue, w, h),
    level: BRIDGE_LOG_DEBUG)

  // A cancel that arrived before this call did is answered without recognizing anything.
  guard let job = ocrRegistry.begin(token) else {
    bridgeFileLog(bridgeLogText("ocr.cancel", token, "before_start"))
    return writeCString(
      translateCancelledJSON("cancelled before the recognition started"), into: out, cap: out_cap)
  }
  defer { ocrRegistry.end(token) }

  let start = Date()
  let holder = OCRRequestHolder()
  let task = Task.detached(priority: .userInitiated) {
    // Whatever way this Task ends, the caller must get an answer: with no timer, a path that forgot
    // to report would leave it waiting forever. finish keeps only the first result.
    defer {
      job.finish(
        bridgeErrorJSON(code: BRIDGE_ERR_APPLE_OCR, detail: "recognition task ended without a result"))
    }
    _ = await withTaskCancellationHandler {
      job.finish(ocrRecognize(cg, correctionOn: correctionOn, retryCount: retryCount, holder: holder))
    } onCancel: {
      // Stops Vision itself, not only the wait (VNRequest.cancel); runs on the cancelling thread.
      holder.cancel()
    }
  }
  job.attach(task)

  // No timer (issue #245): the wait ends with the recognition's result or with kai_ocr_cancel,
  // which finishes the job at once and leaves the recognition to unwind on its own.
  job.sema.wait()
  bridgeFileLog(
    bridgeLogText("ocr.perform_cost", String(format: "%.3f", Date().timeIntervalSince(start))),
    level: BRIDGE_LOG_DEBUG)
  return writeCString(job.take(), into: out, cap: out_cap)
}

// ocrRecognize runs the recognition with its fallback retries and returns the payload JSON
// (OCRSuccess, or BridgeError). It stops between attempts, and Vision stops inside one, once holder
// is cancelled; the answer is then the cancelled JSON (the caller has normally had it already).
//
// Pixel normalization (root-cures CRImageReaderError error 1):
// Feeding a region screenshot straight into VNImageRequestHandler sporadically fails with
// CRImageReaderError error 1 (an instant rejection, perform in 0.000s).
// The root cause: Vision outright rejects images with an alpha channel / unknown color
// space / semi-transparent pixels. See ocrNormalizedVariant for the double fallback; the
// failure-retry loop **re-normalizes the original cg every time** (rather than reusing one image),
// because a single normalization may not fully cure error 1 on edge-case images; re-running the
// JPEG re-wrap path sometimes succeeds.
func ocrRecognize(
  _ cg: CGImage, correctionOn: Bool, retryCount: Int, holder: OCRRequestHolder
) -> String {
  let w = cg.width
  // Converge the language candidates: on a cs=unknown degenerate image, many language
  // candidates raise the odds of a Vision internal decoder crash (error 1).
  // The primary candidate set keeps only the most common zh/en/zh-Hant, avoiding ja/ko-style
  // rejections on degenerate images.
  let primaryLangs = ["zh-Hans", "zh-Hant", "en"]

  // performOCR runs one Vision recognition pass; it returns the success JSON, or the failure
  // detail (including error 1 etc.) for the caller to decide on retry. img is the (already
  // normalized) pixels to recognize this round. correctionOn (the Go side's correct 0/1): the
  // accurate level either way, with usesLanguageCorrection off for faster inference when off
  // (fast recalls worse in Chinese-dense scenes, so accurate is kept).
  func performOCR(_ langs: [String], _ img: CGImage) -> (json: String?, detail: String?) {
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = correctionOn
    req.recognitionLanguages = langs
    guard holder.begin(req) else { return (nil, "cancelled") }
    let h = VNImageRequestHandler(cgImage: img, options: [:])
    do {
      try h.perform([req])
      guard let observations = req.results, !observations.isEmpty else {
        return (nil, "Vision perform returned nil/empty results")
      }
      var lines: [String] = []
      var regions: [OCRRegion] = []
      for obs in observations {
        guard let candidate = obs.topCandidates(1).first else { continue }
        let txt = candidate.string
        let conf = candidate.confidence
        let bb = obs.boundingBox  // normalized coordinates, origin bottom-left
        let x1 = Int(bb.origin.x * CGFloat(w))
        let y1 = Int((1 - bb.origin.y - bb.height) * CGFloat(img.height))  // flip y to a top-left origin
        let x2 = Int((bb.origin.x + bb.width) * CGFloat(w))
        let y2 = Int((1 - bb.origin.y) * CGFloat(img.height))
        lines.append(txt)
        regions.append(OCRRegion(text: txt, conf: Double(conf), box: [x1, y1, x2, y2]))
      }
      let full = lines.joined(separator: "\n")
      bridgeFileLog(
        bridgeLogText("ocr.done", regions.count, full.utf8.count), level: BRIDGE_LOG_DEBUG)
      return (bridgeEncode(OCRSuccess(text: full, regions: regions)), nil)
    } catch {
      return (nil, error.localizedDescription)
    }
  }

  // Fallback retries: try different language candidate sets in turn + re-normalize the
  // original pixels each time, working around Vision's crash on this image with multi-language
  // candidates / degenerate pixel formats (CRImageReaderError error 1).
  // Candidate-set priority: primary set (zh/en/zh-Hant) → Chinese only → English only
  // (cycled for reuse once exhausted).
  // retry is the user-configured "extra language-candidate retry count" (excluding the
  // first attempt); but CRImageReaderError error 1 is a pixel-format transient rejection and
  // re-normalization is the key fallback that the user should not be able to switch off — hence
  // maxAttempts has a floor of 2 (first attempt + at least one re-normalization retry), so
  // reliably-reproducing error 1 scenarios still get a chance to self-heal.
  let langCandidates: [[String]] = [primaryLangs, ["zh-Hans"], ["en"]]
  let maxAttempts = max(1 + max(retryCount, 0), 2)  // at least 2: first try + at least one re-normalization
  var detail: String?
  var attempt = 0
  while attempt < maxAttempts {
    // A cancel stops the retries: the caller already has its answer.
    if holder.isCancelled {
      return translateCancelledJSON("the recognition was cancelled")
    }
    attempt += 1
    let langs = langCandidates[(attempt - 1) % langCandidates.count]
    // Every attempt normalizes from the original cg, each later one trying a different pixel path.
    let img = ocrNormalizedVariant(cg)
    let res = performOCR(langs, img)
    if let json = res.json { return json }  // success; leave the retry loop
    detail = res.detail
    if holder.isCancelled {
      return translateCancelledJSON("the recognition was cancelled")
    }
    // Non-CRImageReaderError failures are not retried — report directly
    if !(detail ?? "").contains("CRImageReaderError") { break }
    if attempt >= maxAttempts { break }  // retry cap reached
    bridgeFileLog(
      bridgeLogText("ocr.retry", attempt, langs.joined(separator: ","), detail ?? ""),
      level: BRIDGE_LOG_WARN)
  }
  let d = detail ?? "Vision perform returned nil/empty results"
  bridgeFileLog(bridgeLogText("ocr.fail", d), level: BRIDGE_LOG_ERROR)
  return bridgeErrorJSON(code: BRIDGE_ERR_APPLE_OCR, detail: d)
}

// ocrNormalizedVariant normalizes the pixels of src for Vision. Double fallback:
//  1. Redraw via CGContext into "standard sRGB + 8-bit + noneSkipLast (A forced to 255,
//     opaque)", removing the degenerate color space and semi-transparency semantics;
//     note: on macOS 26.2, creating a bitmap context with CGImageAlphaInfo.none returns nil
//     (observed "failed to create bitmap context"), so noneSkipLast is used to guarantee the
//     context can be created; opaque A=255 works well with Vision.
//  2. Then re-wrap through a JPEG container and read back (JPEG has no alpha, forcibly
//     discarding semi-transparent pixels) — the step that truly removes semi-transparency.
// noneSkipLast (RGBA, opaque A) is 4 bytes per pixel → bytesPerRow = w*4 (16-byte aligned).
func ocrNormalizedVariant(_ src: CGImage) -> CGImage {
  let rw = src.width
  let rh = src.height
  let bytesPerRow = (rw * 4 + 15) & ~15
  var work: CGImage = src  // on any step failure, fall back to the previous result rather than failing wholesale
  if let ctx = CGContext(
    data: nil, width: rw, height: rh, bitsPerComponent: 8,
    bytesPerRow: bytesPerRow, space: CGColorSpaceCreateDeviceRGB(),
    bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
  {
    ctx.draw(src, in: CGRect(x: 0, y: 0, width: CGFloat(rw), height: CGFloat(rh)))
    if let img = ctx.makeImage() {
      work = img
    } else {
      bridgeFileLog(bridgeLogText("ocr.redraw_fail"), level: BRIDGE_LOG_WARN)
    }
  } else {
    bridgeFileLog(bridgeLogText("ocr.bitmap_fail"), level: BRIDGE_LOG_WARN)
  }
  if let jpegData = normalizeToJPEG(work) {
    let hint =
      [kCGImageSourceTypeIdentifierHint: UTType.jpeg.identifier as CFString] as CFDictionary
    if let srcImg = CGImageSourceCreateWithData(jpegData as CFData, hint)
      .flatMap({ CGImageSourceCreateImageAtIndex($0, 0, hint) })
    {
      let reBytesPerRow = (srcImg.width * 4 + 15) & ~15
      let reCtx = CGContext(
        data: nil, width: srcImg.width, height: srcImg.height, bitsPerComponent: 8,
        bytesPerRow: reBytesPerRow, space: CGColorSpaceCreateDeviceRGB(),
        bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
      reCtx?.draw(
        srcImg,
        in: CGRect(x: 0, y: 0, width: CGFloat(srcImg.width), height: CGFloat(srcImg.height)))
      if let reImg = reCtx?.makeImage() {
        work = reImg
        bridgeFileLog(
          bridgeLogText(
            "ocr.normalized", work.bitsPerPixel, work.alphaInfo.rawValue, work.width, work.height),
          level: BRIDGE_LOG_DEBUG)
      } else {
        bridgeFileLog(bridgeLogText("ocr.normalize_redraw_fail"), level: BRIDGE_LOG_WARN)
      }
    } else {
      bridgeFileLog(bridgeLogText("ocr.normalize_fail"), level: BRIDGE_LOG_WARN)
    }
  } else {
    bridgeFileLog(bridgeLogText("ocr.normalize_skip"), level: BRIDGE_LOG_WARN)
  }
  return work
}

// normalizeToJPEG encodes a CGImage into JPEG (sRGB, 8-bit, no alpha), returning the
// normalized image data.
// Used to root-cure VNImageRequestHandler's CRImageReaderError error 1: after the JPEG
// container re-wrap,
// pixels are forcibly converted into Vision's most compatible format, avoiding rejections
// caused by unknown color spaces / semi-transparent edges in the source image.
private func normalizeToJPEG(_ image: CGImage) -> Data? {
  let mutData = NSMutableData()
  guard
    let dest = CGImageDestinationCreateWithData(
      mutData as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil)
  else {
    return nil
  }
  let opts =
    [
      kCGImageDestinationLossyCompressionQuality: 0.92
    ] as CFDictionary
  CGImageDestinationAddImage(dest, image, opts)
  guard CGImageDestinationFinalize(dest) else {
    return nil
  }
  return mutData as Data
}
