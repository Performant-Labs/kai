# AGENTS.md — kai (OpenCode)

Agent instructions for OpenCode in this repo. (Claude Code reads `CLAUDE.md` instead; this file
is the OpenCode equivalent and is what the Aftersight loader's `pipeline_*` tools drive.)

## Project docs

Read before proposing work:

- `README_EN.md` — project overview, layout and setup (the repo's English README).
- `docs/PLAN.md` — the plan behind the app; specs for this repo live in the GitHub issues themselves.
- `Makefile` / `Taskfile.yml` — the build order (Swift bridge → frontend → Go backend; test targets).

Per-story handoffs live in `docs/handoffs/` (run state, briefs, reviews). A decision belongs in
exactly one place: link to it, do not restate it.

## Ground rules

- All work happens in a per-issue worktree under `.worktrees/` (branch `issue-NNNN-<slug>`),
  never in the primary checkout.
- Issues and PRs go to `Performant-Labs/kai` (the public home), never to the upstream
  `dtapps/kai`. Always pass `--repo Performant-Labs/kai --base master` to `gh pr create`:
  this repository began as a fork, and the default target of a fork is its parent. The old
  private repository `Performant-Labs/kai-private` is archived; its issue and PR numbers
  (`#N`) in older comments refer to it.
- Upstream `dtapps/kai` is touched **only** for upstream contributions, and only when an
  issue explicitly asks for one.
- Upstream contribution recipe (only when an issue asks for it): branch off
  `upstream/master` containing **only** the intended change, and **never** `.aftersight/`, `.opencode/`,
  `AGENTS.md`, `opencode.json`, `docs/handoffs/`, or `.github/workflows/ci.yml`; open the PR
  with `gh pr create --repo dtapps/kai --head Performant-Labs:<branch>`.

## Coding pipeline (Aftersight)

This project runs its stories with an Aftersight coding pipeline through the loader in your client
configuration; nothing of it is in this repository. Before you set it up or run a story, read the runbook
and follow it. The repository is private, so fetch it with your `gh` login:
`gh api repos/Performant-Labs/aftersight/contents/docs/runbooks/pipeline-for-agents.md --jq .content | base64 -d`

- Server: `https://mercury.tail26a498.ts.net:3443` (project `kai`); the operator sets `AFTERSIGHT_API_TOKEN`, you never do.
- The `aftersight` command is one file of a product release, fetched and checked as the runbook's R7 says
  (`gh release download <tag> -R Performant-Labs/aftersight -p aftersight.mjs -p SHA256SUMS`, then
  the named-file `sha256sum --check --strict` of R7, which fails when the file is missing); do not clone or build Aftersight to get it.
- Run a story only when the operator names the issue and the rigor.
- Never print or store a token or key; never edit gate settings or credentials, force, or move a tag.
- Check `Closes` or `Refs` in the body of a pipeline pull request.
- A failing check is a stop: report the row and message, and ask.

## Verification

The authoritative suite is the unit suite named by `.aftersight/project.json`:
`bash scripts/test-unit.sh` (Swift bridge build → Go tests → frontend tests → release-script tests). It runs in the
**t-red** and **t-green** phases (the release reads its exit code), never in pre-flight.
