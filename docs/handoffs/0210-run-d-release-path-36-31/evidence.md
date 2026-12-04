# Evidence — issue #210 (Run D: release path)

Source facts the diff relies on that live in unchanged code.

## F (Phase 5/6 implementation)

- **Fact:** `--no-release-check` skips only check 4 of the gates (whether a GitHub release already exists for the tag). Checks 1-3 (tag shape, on origin/master, CI green) still run.
  **Source:** `scripts/release-gates.sh:12-13`
  **Verbatim excerpt:**
  > #   4. no GitHub release, draft included, already exists for the tag (never overwrite one);
  > #      skipped with --no-release-check.

- **Fact:** the flag is read from the second argument, so `release-gates.sh "$TAG" --no-release-check` turns check 4 off and nothing else.
  **Source:** `scripts/release-gates.sh:21-22`
  **Verbatim excerpt:**
  > release_check=1
  > [[ "${2:-}" == "--no-release-check" ]] && release_check=0

- **Fact:** `EXCLUDE_CHECK` drops check runs whose name equals it exactly from the CI gate, so the job `name:` and both `EXCLUDE_CHECK` copies must be the same string.
  **Source:** `scripts/release-gates.sh:46`
  **Verbatim excerpt:**
  > [[ -z "${EXCLUDE_CHECK:-}" ]] || runs="$(printf '%s\n' "$runs" | awk -F'\t' -v x="$EXCLUDE_CHECK" '$1 != x')"

- **Fact:** with `KAI_SIGN_IDENTITY` unset, the build signs ad-hoc. The workflow sets no identity, so its artifact is ad-hoc signed, not unsigned. That is why it is named `-verification-adhoc`.
  **Source:** `scripts/codesign-app.sh:7-8`
  **Verbatim excerpt:**
  > # With KAI_SIGN_IDENTITY unset (or empty) this is the historical ad-hoc signature, byte for byte:
  > #   codesign --force --deep --sign - APP

- **Fact:** `release-local.sh` remains the only place that creates the draft release. Its `gh release create` line is unchanged by this run.
  **Source:** `scripts/release-local.sh:161`
  **Verbatim excerpt:**
  > gh release create "$tag" "$out"/assets/* --repo "$repo" --draft --verify-tag \

- **Fact:** CI's actionlint job ignores unknown runner labels, so `runs-on: xcode-27`, which actionlint 1.7.7 does not list, does not fail the `Pre-flight (actionlint)` check.
  **Source:** `.github/workflows/ci.yml:31`
  **Verbatim excerpt:**
  > ./actionlint -ignore 'label ".*" is unknown' -ignore 'shellcheck reported issue'
