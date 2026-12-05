#!/usr/bin/env bash
# The project's unit test suite, as the Aftersight pipeline's seed runs it
# (.aftersight/project.json names this script as one plain command).
set -euo pipefail
(cd pkg/swiftbridge/scripts && bash ./build.sh)
go test -vet=off ./internal/... ./pkg/... -count=1
bash scripts/server-mode.test.sh
pnpm --dir frontend test
bash scripts/release.test.sh
bash scripts/release-ask-ai.test.sh
bash scripts/install-release.test.sh
bash scripts/history-gaps.test.sh
