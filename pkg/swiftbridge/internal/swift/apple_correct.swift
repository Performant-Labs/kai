// apple_correct.swift
// Text correction on Apple's on-device model (issue #208): kai_correct / kai_correct_token /
// kai_correct_cancel (issue #245) / kai_correct_availability.
//
// The Go translate service owns the wording of the instructions (translate.CorrectionInstructions,
// the one place); this file only runs them. kai_correct_token is called from a service goroutine,
// never the main thread, and blocks that goroutine until the model answers or kai_correct_cancel
// stops the call (issue #245, ADR-0001: no timer; the user's Stop is the way out); the model call
// itself runs in a Task, off every actor. The text the user gave is never written to the bridge
// log: only lengths and status words are.
import Foundation
import FoundationModels

/// What the model is asked to produce (guided generation): one field, the corrected text. The
/// framework constrains the model to this shape, so the answer is the text itself, with no
/// preamble, no quotes and no explanation to scrape off.
@Generable
struct CorrectedText {
  @Guide(
    description:
      "The corrected text and nothing else. Same language, same variant, same line breaks. No preamble, no quotation marks, no explanation."
  )
  var text: String
}

/// kai_correct success: {"text":"..."}
struct CorrectionSuccess: Codable {
  let text: String
}

/// kai_correct_availability: {"status":"available"} or the reason the model cannot run.
struct CorrectionAvailability: Codable {
  let status: String
}

// The jobs of the kai_correct_token calls in flight (issue #245): #111's TranslateJob /
// TranslateRegistry (apple_translate.swift), with an instance of their own, so a cancel can find
// its call by token, a cancel that arrives first is remembered, and the first result wins.
let correctRegistry = TranslateRegistry()

/// The availability word for `locale` ("" = the model alone): available, or why not. The words are
/// the Go side's engine.CorrectionStatus values.
func correctionStatus(locale: String) -> String {
  let model = SystemLanguageModel.default
  switch model.availability {
  case .available:
    break
  case .unavailable(let reason):
    switch reason {
    case .deviceNotEligible: return "unsupported_hardware"
    case .appleIntelligenceNotEnabled: return "apple_intelligence_off"
    case .modelNotReady: return "model_not_ready"
    @unknown default: return "unavailable"
    }
  }
  if !locale.isEmpty && !model.supportsLocale(Locale(identifier: locale)) {
    return "unsupported_language"
  }
  return "available"
}

// kai_correct_availability: writes {"status":"..."} (CorrectionAvailability). A synchronous query
// of the framework's own state: no model call, no Task, no wait.
@_cdecl("kai_correct_availability")
public func kai_correct_availability(
  _ locale: UnsafePointer<CChar>?,
  _ out: UnsafeMutablePointer<CChar>?,
  _ out_cap: Int32
) -> Int32 {
  let loc = locale.flatMap { String(cString: $0) } ?? ""
  let status = correctionStatus(locale: loc)
  return writeCString(bridgeEncode(CorrectionAvailability(status: status)), into: out, cap: out_cap)
}

// kai_correct: the older entry point, kept so a Go side built against it still loads (issue
// #245). It cannot be cancelled (token 0) and, like kai_correct_token, has no timer. The current
// Go side calls kai_correct_token.
@_cdecl("kai_correct")
public func kai_correct(
  _ instructions: UnsafePointer<CChar>?,
  _ text: UnsafePointer<CChar>?,
  _ out: UnsafeMutablePointer<CChar>?,
  _ out_cap: Int32
) -> Int32 {
  kaiCorrectImpl(instructions: instructions, text: text, token: 0, out: out, out_cap: out_cap)
}

// kai_correct_token: runs `instructions` (the system prompt) over `text` on the on-device model
// with guided generation and greedy sampling (the same text corrects the same way twice), as the
// call named by token, and writes {"text":"..."} (CorrectionSuccess), or
// {"code":"correct_refused|correct_failed|cancelled","detail":"..."} (BridgeError). A separate
// symbol beside kai_correct (#10's rule), so an older dylib without it still serves kai_correct.
// Never touches the main thread.
@_cdecl("kai_correct_token")
public func kai_correct_token(
  _ instructions: UnsafePointer<CChar>?,
  _ text: UnsafePointer<CChar>?,
  _ token: Int64,
  _ out: UnsafeMutablePointer<CChar>?,
  _ out_cap: Int32
) -> Int32 {
  kaiCorrectImpl(instructions: instructions, text: text, token: token, out: out, out_cap: out_cap)
}

// kai_correct_cancel: asks the kai_correct_token call running under token to stop (issue #245,
// modelled on kai_translate_cancel). That call returns at once with {"code":"cancelled",...}; the
// model's Task is cancelled and unwinds in the background. Returns 1 when a running call was found,
// 0 when none was: the token is then remembered, so a call that has not begun yet answers cancelled
// as soon as it does. A token of 0 or less can never be cancelled.
@_cdecl("kai_correct_cancel")
public func kai_correct_cancel(_ token: Int64) -> Int32 {
  let found = correctRegistry.cancel(token)
  bridgeFileLog(bridgeLogText("correct.cancel", token, found ? "running" : "not_running"))
  return found ? 1 : 0
}

func kaiCorrectImpl(
  instructions: UnsafePointer<CChar>?,
  text: UnsafePointer<CChar>?,
  token: Int64,
  out: UnsafeMutablePointer<CChar>?,
  out_cap: Int32
) -> Int32 {
  let system = instructions.flatMap { String(cString: $0) } ?? ""
  let input = text.flatMap { String(cString: $0) } ?? ""
  if input.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
    return writeCString(
      bridgeErrorJSON(code: BRIDGE_ERR_EMPTY_TEXT, detail: ""), into: out, cap: out_cap)
  }
  // A cancel that arrived before this call did is answered without running the model.
  guard let job = correctRegistry.begin(token) else {
    bridgeFileLog(bridgeLogText("correct.cancel", token, "before_start"))
    return writeCString(
      translateCancelledJSON("cancelled before the correction started"), into: out, cap: out_cap)
  }
  defer { correctRegistry.end(token) }
  let start = Date()
  let task = Task {
    // Whatever way this Task ends, the caller must get an answer: with no timer, a path that forgot
    // to report would leave it waiting forever. finish keeps only the first result.
    defer {
      job.finish(
        bridgeErrorJSON(code: BRIDGE_ERR_CORRECT_FAILED, detail: "correction task ended without a result"))
    }
    do {
      let session = LanguageModelSession(instructions: system)
      let response = try await session.respond(
        to: input,
        generating: CorrectedText.self,
        options: GenerationOptions(samplingMode: .greedy))
      job.finish(bridgeEncode(CorrectionSuccess(text: response.content.text)))
    } catch {
      // A cancel is not a failure: kai_correct_cancel has already answered the caller, so this is
      // the abandoned work unwinding.
      if error is CancellationError || Task.isCancelled {
        job.finish(translateCancelledJSON("the correction was cancelled"))
        return
      }
      // Only the kind of failure is reported, never the error's own description: a framework
      // error can quote the prompt, and the text is the user's.
      let described = String(describing: error).lowercased()
      let refused = described.contains("guardrail") || described.contains("refus")
      job.finish(
        bridgeErrorJSON(
          code: refused ? BRIDGE_ERR_CORRECT_REFUSED : BRIDGE_ERR_CORRECT_FAILED,
          detail: String(describing: type(of: error))))
    }
  }
  job.attach(task)
  // No timer (issue #245): the wait ends with the model's answer or with kai_correct_cancel.
  job.sema.wait()
  let answer = job.take()
  let elapsedMs = Int(Date().timeIntervalSince(start) * 1000)
  bridgeFileLog("correct: \(input.count) chars in, \(answer.count) bytes out, \(elapsedMs) ms", level: BRIDGE_LOG_DEBUG)
  return writeCString(answer, into: out, cap: out_cap)
}
