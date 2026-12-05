# [Run C: failure reasons (#146-#151, #164, #201)](https://github.com/Performant-Labs/kai/issues/212)

Run C of epic #198 (wave 1). One pipeline run, one PR.

**Area:** `internal/engine/*`, the Swift bridge's Translation error case, engine i18n

**Needs from the owner:** none

## Stories

- [ ] #146 Failure reasons for OpenAI: map its error codes (insufficient_quota, rate limit, invalid key, overloaded) to clear messages
- [ ] #147 Failure reasons for Anthropic: map its error types (billing_error, rate_limit_error, overloaded_error, authentication_error) to clear messages
- [ ] #148 Failure reasons for Gemini: map its error codes (RESOURCE_EXHAUSTED, PERMISSION_DENIED, UNAVAILABLE) to clear messages
- [ ] #149 Failure reasons for DeepL: check the status before decoding the body; map 456 (quota exceeded), 403, 429, 5xx
- [ ] #150 Failure reasons for Tencent TMT: map its error codes to clear messages
- [ ] #151 Failure reasons for Youdao: map its errorCode values to clear messages
- [ ] #164 Failure reasons for Baidu Translate: map its in-body error codes to clear messages
- [ ] #201 Failure reasons for Apple: report a fixed Translation error case from the Swift bridge, independent of the macOS language

The PR says `Closes #N` for each story it finishes and `Refs #N` for a story that waits on a hand check. Each story's own issue is the authority; its criteria are copied here so the brief sees them in one place.

## #146: Failure reasons for OpenAI: map its error codes (insufficient_quota, rate limit, invalid key, overloaded) to clear messages

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #147: Failure reasons for Anthropic: map its error types (billing_error, rate_limit_error, overloaded_error, authentication_error) to clear messages

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #148: Failure reasons for Gemini: map its error codes (RESOURCE_EXHAUSTED, PERMISSION_DENIED, UNAVAILABLE) to clear messages

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #149: Failure reasons for DeepL: check the status before decoding the body; map 456 (quota exceeded), 403, 429, 5xx

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #150: Failure reasons for Tencent TMT: map its error codes to clear messages

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #151: Failure reasons for Youdao: map its errorCode values to clear messages

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #164: Failure reasons for Baidu Translate: map its in-body error codes to clear messages

_From the story's **Acceptance** section:_

Each category above is produced from the provider's real error shape in a test, with a doc link in the test comment; nothing in the shown detail contains a key or token; the engine's existing behaviour on success is unchanged.

## #201: Failure reasons for Apple: report a fixed Translation error case from the Swift bridge, independent of the macOS language

_From the story's **Acceptance** section:_

With macOS set to a non-English language, an unsupported pair and a missing language pack still show the language-pair message; a timeout shows as a timeout; output over 64 KB is reported, not truncated.


> **Decision (principal, 2026-09-26): no fixed time limits.** Progress plus a Cancel control replace timers; see #109. The 20-second-wait item is handled by #109 (the wait is removed); keep the 64 KB buffer and error-case items here.

---
Copied from the archived Performant-Labs/kai-private#106 (opened 2026-09-26) before that repository was deleted on 2026-12-03.

Refs #198

## Source material read

- internal/engine/*
