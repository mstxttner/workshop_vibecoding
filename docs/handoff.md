# Orchestrator handoff

Written 2026-12-11 ~16:45 by the Claude Opus 5.5 orchestrator (T3 thread),
because its session quota was at 19 %. Rule from Matheo: when the Claude
orchestrator nears 5 %, hand over to a Codex gpt-6.2-sol (high) orchestrator
with everything it needs. Read this file, then `AGENTS.md` and `RULES.md`.

## Your role

You are the technical lead ("CEO technique") of this repo for Matheo, who is
the product owner and final reviewer. You plan, delegate lots to agents in
git worktrees, check their results yourself, integrate, and merge. Matheo
talks in French: answer him in French. Code, comments, commits and docs are in
English; every text shown to players is in French.

## Standing rules from Matheo (all in AGENTS.md "Decisions")

- Go fast; use as many agents in worktrees as useful ("fais autant d'agents
  qu'il faut en worktree"), within quotas.
- You may merge PRs into `dev` and `dev` into `main` yourself when
  `npm test` and all four required CI checks are green and a fresh-session
  review has been handled.
- No `Co-Authored-By` and no "Generated with" line in commits or PRs; commits
  go out under Matheo's git identity. Who did what is recorded in RETRO.md and
  docs/preuves.md instead.
- Never force push. Never push to `main` or `dev` directly (both are protected
  on GitHub: PR and all four checks required, admins included; merge
  commits only, history preserved).
- Many small Conventional Commits; failing test first, keep its real output;
  a PR readable in five minutes (split big lots).
- Every lot gets a fresh read-only review (prompt `.claude/agents/relecteur.md`)
  by another provider than its author. Check each remark yourself; fix or
  answer it; keep counts for RETRO.md.
- Before each delegation wave, check quotas:
  `python3 ~/.gemini/config/skills/quota-orchestrator/scripts/quota_advisor.py status`.
  Record limits reached for RETRO.md.

## Tools and traps

- `gh` is installed and logged in (account `mstxttner`). Repo:
  https://github.com/mstxttner/workshop_vibecoding
- Hooks: `.githooks/pre-push` (enabled by `npm install`) refuses pushes to
  `main`/`dev`, deletions and force pushes. `.claude/hooks/garde-git.py`
  (Claude Code only) does the same on the command text and blocks reading env
  files. Known false positive: a heredoc that merely mentions the env file
  name is blocked; write scripts to a file instead.
- Pushing a fix to a lot branch that is checked out in another worktree:
  work on a local branch and `git push origin HEAD:feature/<name>`
  (fast-forward only).
- `package.json` conflicts happen at every integration: keep `@types/node`
  ^22, `jsdom`, `socket.io` and `socket.io-client` in dependencies, `three`
  and `@types/three` 0.187.0, `engines.node` ">=22.22.2", the `ws` override
  (8.23.2), then take the lock from dev and run `npm install`; check
  `npm audit` (0 so far).
- Quotas at 16:45: Claude session 19 %; Codex session 37 % (reset ~19:55),
  weekly 84 %; Antigravity Gemini 5-hour ~72 %; Antigravity Claude/GPT pool
  BLOCKED until ~21:15 (5-hour window). Gemini (`antigravity`,
  `gemini-4-neon`, `thought_level: high`) did most late work well.

## State

`main` holds steps 0, 1 and 2 (release PRs #7 and #13). `dev` also holds the
3D scene layout (#11) and the 3D scene + demo page (#14), not yet used by the
game screen. All 14 PRs are merged; `dev` has 128 commits (107 without
merges) and about 187 green tests.

| PR | What | Author (lot) | Reviewer |
|---|---|---|---|
| #1 | Framing (AGENTS.md, RULES.md) | orchestrator | Matheo |
| #2 | Tooling: review prompt, skill, hooks, CI | orchestrator | Codex |
| #3 | Network contract | orchestrator | Antigravity Gemini |
| #4 | Lobby server | Codex | Antigravity Claude Opus |
| #5 | Lobby screen | Antigravity Gemini | Codex |
| #6 | Evidence for step 1 | orchestrator | (docs) |
| #7 | Release to main | | |
| #8 | Round engine | Codex | Antigravity Claude Opus |
| #9 | Round panels | Antigravity Claude Sonnet | Codex |
| #10 | Independent acceptance tests | Antigravity Claude Opus (stopped by the 5-hour limit, recovered) | mutation checks |
| #11 | 3D layout (pure) | Antigravity Gemini | Codex |
| #12 | Round over Socket.IO | Codex; fixes by Gemini | Antigravity Gemini |
| #13 | Release to main | | |
| #14 | 3D scene + demo page | Antigravity Gemini | Codex |

## Work in progress

- Lot Y, "3D dans le jeu" (Antigravity Gemini, worktree, branch
  `feature/village-3d-jeu`): wires the scene into `src/client/app.ts` with an
  injected scene factory, a pure `actionForLocationClick(view, location)`
  (hiding -> `night:hide`, day -> `day:move`), the round panel as an overlay,
  then a four-tab manual check. When it reports: read its red/green outputs,
  launch a fresh review on Codex (`gpt-6.2-sol`, medium), fix, open the PR to
  `dev`, merge when green.

## Next steps (roadmap)

1. Step 3 "Done when": four tabs, the body at the same place for all, moving
   by clicking, each tab only its own clues, the round finished from the 3D
   interface. Matheo checks it by hand too.
2. Step 4: `npm test` green; a four-tab demo of the whole flow; expose
   `npm run dev` through a free tunnel without account (for example
   `cloudflared tunnel --url http://localhost:5173`; ask Matheo before
   installing a tool) and have Matheo join from a second device; Vite may
   need `server.allowedHosts` for the tunnel host.
3. `RETRO.md`: real numbers (prompts from Matheo's messages, commits, PRs,
   refused plans = 0, hook blocks, reviewer remarks right/wrong, providers,
   limits), the self-observation grid of the workshop PDF
   (`~/Downloads/Workshop_vibecoding.pdf`, appendix "Auto-observation") with
   evidence, one striking prompt as sent (anonymised), missing evidence.
4. Presentation notes (one page, `docs/presentation.md`): the demo, the
   initial framing and its correction (lanterns replaced by the werewolf kill;
   the host-skip fix), tool evidence (hook blocks, reviews, skill usage), one
   thing that worked, one that failed.
5. Final release PR `dev` -> `main` with RETRO.md and the notes.

## Evidence not yet in docs/preuves.md

- Step 2 networking lot (Codex): red `Tests 5 failed | 4 passed (9)`
  ("Expected a hiding view, received no view") -> green 163; a full round
  played against `npm run dev` with four clients. Its fresh review (Gemini):
  nothing blocking, 4 right remarks (leaks after reconnection untested,
  seat-takeover tab kept dead buttons, all-disconnected round deleted, client
  wiring untested), 3 suggestions taken. Fixes by Gemini, each red first
  (`expected { code: 'NEWR' } to be null`; `Expected a hiding view, received
  no view`; `wrongPhase` instead of `notInRoom`) -> 175. Decision: a round
  room survives everyone disconnecting until the verdict; the first player
  back becomes host (RULES.md).
- 3D lot review (Codex medium): nothing blocking; right: body slid when a
  survivor left, clicks on characters ignored, labels overlapped, portrait
  framing cut characters, `@types/three` needed approval; suggestion: shared
  sprite geometry disposed. Fixes by Gemini, each red first (`expected
  { x: 4.4 } to deeply equal { x: 6.6 }`, `resolveHitLocation is not a
  function`, `labelPosition is not a function`, `cameraDistanceForViewport is
  not a function`, `dispose ... called 1 times`) -> 61; visual check at
  1280x800, 390x844, 390x1000 reported by the agent.
- What went wrong (for RETRO): when splitting the 3D lot into #11, the
  orchestrator committed `b916188` with a message claiming a red run it had
  not re-done (the module was still on disk); disclosed in PR #11, not
  rewritten. The 3D scene PR #14 stayed at 1,311 lines, above the five-minute
  rule.
- What worked (for RETRO): independent acceptance tests written without the
  code (#10) passed against it at once and caught three injected bugs.
- Quotas: at ~16:20 the orchestrator reduced parallelism (Claude 31 %, Codex
  37 %, Antigravity Claude/GPT blocked) and sent the remaining lots to Gemini.

## Update 2026-12-11 ~17:30 (Claude at 8 %: handover now)

### New state

- Merged since the first version: #15 (this handoff), #16 (round played from
  the 3D village), #17 (release of step 3 to `main`), #18 (cross-platform).
- `main` holds steps 0 to 3. `dev` = `main` + #18. About 219 green tests.
- Required checks on `main` and `dev` are now four: `test`, `test (ubuntu-latest)`,
  `test (windows-latest)`, `test (macos-latest)` (CI matrix on three OS plus an
  aggregator job; a fresh review showed the aggregator alone could pass when a
  matrix leg was cancelled).
- New decision from Matheo (in AGENTS.md): the game must be cross-platform
  (desktop browsers on Windows/macOS/Linux, phones with touch); the step 4
  "Done when" was extended accordingly. #18 added touch support
  (`touch-action`, tap vs drag tracker in `src/client/scene/pointer.ts`),
  Windows-safe tests, `.gitattributes`, a French README (exception noted in
  AGENTS.md), and `server.allowedHosts: [".trycloudflare.com"]` in
  `vite.config.ts`.
- `cloudflared` 2026.12.0 is installed (Matheo agreed).
- No lot agent is running.

### Next steps, in order

1. Merge this handoff branch (`docs/handoff-2`) through a PR to `dev` when
   the four checks are green.
2. Step 4 remote play: `npm run dev`, then `cloudflared tunnel --url
   http://localhost:<port Vite prints>`; give Matheo the trycloudflare URL;
   he joins from his phone while tabs on the Mac fill the other seats. Open
   the public URL in at least one Mac tab too, then play a full round. Record
   the phone model and browser, the desktop browser, and the result in
   `docs/preuves.md`. Stop the tunnel afterwards.
3. Matheo should also check by hand: five tabs for step 1, four tabs for
   step 3 (open tabs independently, not duplicated).
4. `RETRO.md` with real numbers and the workshop self-observation grid (see
   the first part of this file).
5. Presentation, as Matheo asked: a short pitch deck that reuses the graphic
   style of the workshop PDF (`~/Downloads/Workshop_vibecoding.pdf`:
   background, cover "WORKSHOP VIBECODING / < BUILT BY YOU. FOR YOU. />",
   first pages), adapted to Loup Garou, with game excerpts (screenshots of the
   lobby, night, the body at dawn, the verdict, the 3D village), the game
   rules (hiding, hunt, dawn clues, vote, verdict; "voice, bluff and
   questions"), and a "flex" section with big stats (PRs, commits, tests,
   agents and providers in parallel, worktrees, fresh reviews and remarks
   fixed, mutation checks, CI on three OS, hook blocks, limits hit). Every
   number must be real and sourced (git, gh, docs/preuves.md, RETRO.md).
   Matheo's words: "reprends le style graphique autour et du fond et des
   premières pages ... fais-en un petit pitch et mets des extraits du jeu" and
   "avec les rules etc, et mets des trucs de flexeur/larper avec des stats".
6. Final release PR `dev` -> `main` with RETRO.md and the presentation.

### Evidence to add to docs/preuves.md

- Step 3 wiring (#16): red `tsc` TS2305/TS2307 and `5 failed | 7 passed (12)`
  -> 197; four-tab check by the lot agent (room JPBB, Dario werewolf, Bruno's
  body at the Forge in all tabs, private clues per tab, moves by clicking,
  verdict everywhere, phone width). Review (Codex): double click sent two
  hiding choices; actions sent while reconnecting; fixed red first -> 200.
- Cross-platform (#18): reds for cp1252 stderr (`Bloqu�`), missing
  pointer module, `allowedHosts` undefined, tap round trip, synthetic click
  after a drag (`expected 1 to be +0`), settings hook without python fallback
  -> 219; first real Windows CI run green. Review (Codex): 2 blocking (CI
  aggregator could pass on a cancelled leg -> four required checks; tunnel
  403 -> allowedHosts), 2 to fix, 2 suggestions, all handled.
- Limits: Claude orchestrator session went 73 % -> 8 % over the afternoon;
  Codex session 37 % at 16:20; Antigravity Claude/GPT pool blocked from
  ~15:05 for 5 hours; Gemini carried the late lots.
