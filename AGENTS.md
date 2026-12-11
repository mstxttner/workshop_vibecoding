# Loup Garou

## Context

Loup Garou is an original browser game for 4 to 32 friends: a social deduction
"murder mystery" set on a small low-poly village square at night. One player
is secretly the werewolf, the other players are villagers. The werewolf kills a
villager during the night; at dawn the survivors find the body, compare what
they saw, argue on Discord, then vote in the game. The verdict ends the round
and reveals every role.

Audience: a group of friends who already talk on Discord. The default room has four seats.
Why: play one quick, tense round together without cards or a game master.

## MVP features (observable behaviour)

- A player creates a room with a capacity of 4 to 32 and gets a short room
  code to share. Other players join with that code from their own browsers.
- When the room is full, the host starts the round. The server secretly
  assigns one werewolf and the other players are villagers. Each browser only learns
  its own player's role.
- One night, one dawn, one vote, one verdict, following the rules below.
- The village square shows a few clickable locations; characters move between
  them in 3D.
- The verdict screen reveals all roles, night locations, the victim choice and
  every vote.

## Non-goals (do not propose unless asked)

- No in-game chat: discussion happens on Discord.
- No accounts, login, leaderboard or public matchmaking.
- No open world: one square, a handful of fixed locations.
- No chained rounds: one round per room; a new game means a new room.
- No extra roles (seer, witch, hunter...): one werewolf, all other players are villagers.
- No persistence or database: everything lives in server memory.
- No copied assets, card art, role names or texts from commercial editions of
  the werewolf party game; all art is built from simple primitives.

## Game rules

Design principle: the game is decided by voice, bluff and questions, like
the werewolf card game. Clues exist to feed the discussion on Discord; they
never settle the round on their own, and some luck is accepted.

The full rules, with what each player sees in each phase, are in
[RULES.md](RULES.md). Read it before touching game logic. In short:

- The server is the only authority; clients only send intentions.
- Round: hiding (everyone picks a location) -> hunt (the werewolf picks a
  victim) -> dawn (body and private clues) -> day vote -> verdict.
- Single most-voted werewolf: villagers win; villager: werewolf wins; tie:
  draw. Nothing hidden is sent to a browser before the verdict.

## Technical constraints

- Language: TypeScript everywhere, Node.js 22 or newer (developed on 26).
- Allowed libraries: `socket.io` and `socket.io-client` (rooms, reconnection),
  `three` and `@types/three` (3D), `vite` (client dev server and build), `vitest` (tests),
  `typescript`, `@types/node` (Node types for the compiler), `jsdom` (DOM
  for client tests), `tsx` (run the server in dev). Ask before adding any other
  dependency and check its licence.
- Layout: `src/shared/` (network contract and types, imported by both sides),
  `src/server/` (rules and sockets), `src/client/` (UI and 3D scene),
  `tests/`.
- The game rules live in plain functions with no socket code, so they are
  tested directly. Each player's payload is built by one function per player
  (`viewFor(player)`) so the hidden-information tests have one place to check.
- Data: all room state in server memory, nothing written to disk. Player names
  are free display names; tests and examples use fictional names only
  (Alice, Bruno, Chloe, Dario, Emma).
- Remote play: local first (four browser tabs). At step 4, expose the local
  server through a temporary free tunnel (no account, no secret) and test from
  two devices.
- Run the game: `npm run dev`
- Run all tests (must pass before any PR): `npm test`

## Style

- Code, comments, commits and docs in English; every text shown to players in
  French. Exception: README.md is in French, for the players.
- Simple, readable code that a student can explain: plain functions and
  objects, no clever abstractions, no class hierarchies unless needed.
- Never fail silently: a refused action gets a clear message for the player.
- Visual style: low-poly night village built from primitives (boxes, cones,
  cylinders), a dark blue palette, a few warm point lights. Decor and
  animations are the first thing to cut when time is short.

## Git workflow

- `main` is the delivery branch: protected on GitHub (PR required, no force
  push). Nobody commits or pushes to it directly, neither humans nor agents.
- `dev` is the integration branch. Every change starts from `dev` on its own
  branch (`feature/lobby`, `feature/round`, `feature/village-3d`,
  `fix/double-vote`, `docs/...`, `chore/...`).
- Many small commits in Conventional Commits (`docs:`, `chore:`, `test:`,
  `feat:`, `fix:`). One commit = one change you can explain. When possible:
  the failing test, then the implementation, then the review fixes, as
  separate commits.
- For every behaviour change: a failing test first (keep its real output for
  the PR), then the code, then the full suite.
- Draft PR to `dev` after the suite passes and the review ran. A PR must be
  readable in five minutes. Delivery is a PR from `dev` to `main`.
- Merging (since 2026-12-11, see decisions): the orchestrating agent merges a
  PR into `dev`, and `dev` into `main`, only when `npm test` and the CI are
  green and the fresh-session review has been handled. Otherwise Matheo
  merges. No agent ever force pushes, and lot agents never merge.
- Priorities: 1. a red suite on `dev` is fixed first; 2. the current roadmap
  step; 3. the rest.

## Tools: when and why

- Review prompt `.claude/agents/relecteur.md`: after any code change, before
  opening a PR, run it in a fresh read-only session (a new T3 thread or a
  Claude `relecteur` subagent, possibly another provider than the author).
  Why: a fresh context does not share the blind spots of the session that
  wrote the code. Every remark is checked, then fixed or answered in the PR.
- Skill `.claude/skills/nouvelle-etape/`: at the start of every roadmap step.
  It reads the "Done when" criterion, creates the branch from `dev`, shows the
  failing test, implements, verifies and launches the review. Why: the same
  loop repeats at each step and must not lose a stage.
- Hook `.claude/hooks/garde-git.py` (Claude Code PreToolUse on Bash) and git
  hook `.githooks/pre-push` (every agent and human, enabled with
  `git config core.hooksPath .githooks`): block pushes to `main`, force pushes
  and reading `.env`. Why: the written rule can be forgotten, the hook cannot.
- A rule given twice in a conversation is written here, with its date and
  origin, in "Decisions made along the way".
- Bonus: a GitHub Actions workflow running `npm test` on every PR.

## Guardrails

- Never read, print or commit a `.env` file or any secret; `.env` is ignored.
- Never `git push --force`. Merges into `main` or `dev` only through a PR,
  under the conditions of the Git workflow section.
- Ask before installing a dependency.
- No real personal data in code, tests, examples or pasted logs: fictional
  names and identifiers only.
- Permission mode: see the 2026-12-11 decision below; the hooks are the
  mechanical safeguard either way.

## Roadmap

### Step 0: workshop tooling
- Goal: the review prompt, the skill and the hooks are in the repo and proven
  before any game code.
- Deliverables: `.claude/agents/relecteur.md`, `.claude/skills/nouvelle-etape/SKILL.md`,
  `.claude/hooks/garde-git.py`, `.claude/settings.json`, `.githooks/pre-push`.
- Done when: `echo '{"tool_input":{"command":"git push origin main"}}' | python3 .claude/hooks/garde-git.py`
  exits 2 with a clear message and the same with `git status` exits 0; the
  pre-push hook refuses a push targeting `main` in a dry run against a
  throwaway local bare remote.

### Step 1: lobby of four
- Goal: create a room, share its code, four players join.
- Deliverables: `npm test`, `npm run dev`, room creation and join over
  Socket.IO, lobby screen.
- Done when: an automated test connects four distinct clients with the same
  code and all four see the four seats, and a fifth client is refused with
  "Salle complète (4/4)"; the same works by hand with five browser tabs.

### Step 2: multiplayer round
- Goal: a full round (hiding, hunt, dawn, vote, verdict) with plain UI.
- Done when: an automated test plays a round with four clients to the
  verdict, and tests prove that no player receives another player's role or
  clues before the verdict, that a player cannot vote twice, that the dead
  cannot vote, that a tie gives a draw, and that the dawn clues follow the
  rules (who was with you, who left, witnesses).

### Step 3: 3D village
- Goal: the same round played in a low-poly 3D square.
- Done when: in four tabs, all players see the body at the same location,
  move between locations by clicking, each sees only their own clues, and the
  round is finished from the 3D interface.

### Step 4: demo and delivery
- Goal: a demo-ready build and a delivery PR.
- Done when: `npm test` passes in CI on ubuntu, windows and macos; the game is
  played on at least one phone with touch and one desktop browser through the
  tunnel; a four-tab demo covers the whole flow, and the `dev` to `main` PR is
  open with `RETRO.md` and the presentation notes.

## Decisions made along the way

- 2026-12-11: the T3-generated initial commit (README and icon) stays the
  root of `main`; `dev` starts from it instead of a new empty commit (origin:
  Claude while inspecting the repo, no objection from Matheo).
- 2026-12-11: the lantern sabotage from the first brief is replaced by a
  classic werewolf kill with a murder-mystery investigation (origin: Matheo
  during the grill-me interview: "je veux vraiment un loup garou comme le jeu
  de cartes et murder mystery en 3d pas les lanternes").
- 2026-12-11: AGENTS.md is the single source of truth; CLAUDE.md only imports
  it so Claude Code and Codex read the same rules (origin: Claude, because
  several providers work on this repo).
- 2026-12-11: the game is decided by voice, bluff and questions like the card
  game; clues only feed the discussion and luck is accepted (origin: Matheo
  after the framing summary: "le but c'est que ca passe par le vocal, le bluff
  et les questions comme un vrai jeu de cartes loup garou, c'est ca la base").
- 2026-12-11: the host can only skip disconnected players, so a villager host
  cannot make the hunt random (origin: risk raised by Claude in the framing
  summary, fix requested by Matheo).
- 2026-12-11: the rules moved to RULES.md to keep this file short (origin:
  Claude noticed AGENTS.md had grown to 270 lines; Matheo asked to fix it).
- 2026-12-11: Matheo keeps this agent session in "bypass permissions" mode,
  against the workshop rule; deviation accepted and logged for RETRO.md
  (origin: Matheo, "le bypass on s'en tape").
- 2026-12-11: the orchestrating agent may merge PRs itself (into `dev`, and
  `dev` into `main`) once tests, CI and the fresh review are green; this
  departs from the workshop rule that the human keeps the keys of `main`
  and is logged for RETRO.md (origin: Matheo during step 0: "fait auto le
  merge sur main quand t'es bien sur").
- 2026-12-11: the session token lives in `sessionStorage` (one per tab), not
  `localStorage`: four tabs of one browser must be four players for the demo;
  a reload keeps the seat, closing the tab loses it (origin: Claude while
  planning step 1, confirmed by the contract review).
- 2026-12-11: at the start of the day every living player stands at their
  seat location, so `players[].location` never leaks the hiding spots
  (origin: fresh contract review by Antigravity, remark 1).
- 2026-12-11: `@types/node` is allowed and pinned to Node 22, the CI version
  (origin: Claude needed Node types for the compiler; the contract review
  noticed the version gap).
- 2026-12-11: `package.json` overrides `ws` to 8.23.2 under
  `engine.io-client` because the pinned `~8.21.0` is hit by advisory
  GHSA-37g9-w4hg-h9qr (memory DoS through pong frames); remove the override
  once engine.io-client moves on (origin: Codex while building the lobby
  server, checked by the fresh review).
- 2026-12-11: `jsdom` joins the allowed list for the client DOM tests; it
  needs Node 22.22.2 or newer (origin: the lobby client lot; flagged by the
  fresh review because it was not on the list).
- 2026-12-11: reloading a tab in the lobby, before the round, frees the seat
  and the player re-joins as a new seat (the host role may pass to the next
  seat); only during the round is the seat kept (origin: question from the
  lobby server review, Claude kept RULES.md as written).
- 2026-12-11: commits and PRs carry no AI co-author or "generated with"
  line; they go out under Matheo's git identity. Who did what stays recorded
  in RETRO.md and docs/preuves.md (origin: Matheo, "tu mets pas en co
  author, fais comme si t'étais moi").
- 2026-12-11: `@types/three` joins the allowed list, same version as
  `three` (0.187.0), MIT licence (origin: the 3D scene lot added it; the
  fresh review asked for an explicit approval, given by Claude as
  orchestrator).
- 2026-12-11: when the orchestrating agent's quota nears 5 %, it hands over
  to a Codex gpt-6.2-sol (high) orchestrator through `docs/handoff.md`, kept
  up to date with the state, the standing rules and the next steps (origin:
  Matheo, "si tu tombes vers les 5% tu transmets a un autre orchestrateur
  codex 6.2 Sol High et tu expliques tout").
- 2026-12-11: the game must work cross-platform: desktop browsers on Windows,
  macOS and Linux and phones with touch (iOS Safari, Android Chrome);
  `npm test` must pass on Windows, macOS and Linux in CI (origin: Matheo
  during step 3, "l'objectif c'est aussi que ce soit cross platform").
- 2026-12-11: voting opens 60 seconds after dawn so players have time to
  discuss on Discord (origin: Matheo during the phone demo).
- 2026-12-11: the host can choose 4 to 32 seats, with four as the default.
  The same four village locations are shared by all seats (origin: Matheo
  while preparing the live demo).
