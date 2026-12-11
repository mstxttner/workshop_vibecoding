# Loup Garou

## Context

Loup Garou is an original browser game for four friends: a social deduction
"murder mystery" set on a small low-poly village square at night. One player
is secretly the werewolf, the other three are villagers. The werewolf kills a
villager during the night; at dawn the survivors find the body, compare what
they saw, argue on Discord, then vote in the game. The verdict ends the round
and reveals every role.

Audience: a fixed group of four friends who already talk on Discord.
Why: play one quick, tense round together without cards or a game master.

## MVP features (observable behaviour)

- A player creates a room and gets a short room code to share.
- Three other players join with that code from their own browsers; a fifth
  player is refused with a clear message.
- When four players are in the room, the host starts the round. The server
  secretly assigns one werewolf and three villagers; each browser only learns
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
- No extra roles (seer, witch, hunter...): one werewolf, three villagers.
- No persistence or database: everything lives in server memory.
- No copied assets, card art, role names or texts from commercial editions of
  the werewolf party game; all art is built from simple primitives.

## Game rules (decided 2026-12-11 in the grill-me interview)

The server is the only authority: it decides roles, phases, allowed moves,
votes and the result. A client only sends intentions; the server validates
every one of them and ignores or refuses anything not allowed in the current
phase.

### Lobby

- Exactly four seats. The creator is the host. A fifth join attempt is
  refused with "Salle complète (4/4)".
- Before the round starts, a disconnected player frees their seat.
- The host starts the round only when four players are present.

### Locations

Four night locations around the square: Well, Forge, Chapel, Mill (shown in
French in the UI). Each player always has a current location; at the start
each seat stands at a different location (seat 1 Well, seat 2 Forge...).

### Night, part 1: hiding

- Every living player secretly picks a location for the night.
- Nobody sees the other characters during the night: each player only sees
  their own character.
- Ends when all four have picked, or when the host forces it. A player who
  did not pick stays at their current location.

### Night, part 2: the hunt

- Only the werewolf acts: they see where every player is hiding and pick one
  villager as the victim. Villagers wait.
- Ends when the werewolf picks, or when the host forces it; then the server
  picks a random villager.

### Dawn: the clues

- Everyone sees who was killed and the location where the body was found.
- Each surviving player privately learns who else was at their own location
  when night fell.
- Players who were at the werewolf's location see that the werewolf left
  during the night if the victim was somewhere else.
- Villagers who were at the victim's location (other than the victim)
  witnessed the murder: they learn who the werewolf is. The werewolf saw all
  hiding spots before choosing, so they normally avoid this.
- The victim's role is not revealed (it is always a villager).

Example: Alice (werewolf) and Bruno hide at the Well, Chloe hides alone at
the Forge, Dario hides alone at the Chapel. Alice kills Chloe. At dawn the
body is at the Forge; Bruno learns he was with Alice and that Alice left
during the night; Dario learns he was alone.

### Day: discussion and vote

- Discussion happens on Discord, outside the game.
- Living players may move between locations; during the day everyone sees
  everyone.
- Each living player casts one final vote for another living player (no
  self-vote, no change, no second vote). Everyone sees how many votes are
  cast, nobody sees who voted for whom before the verdict.
- Ends when all living players have voted, or when the host forces it; a
  missing vote counts as an abstention.

### Verdict

- The single most-voted player is eliminated.
  - The werewolf is eliminated: villagers win.
  - A villager is eliminated: the werewolf wins (one werewolf against one
    villager left).
- A tie for the most votes (including no vote at all): draw.
- The verdict reveals every role, every night location, the victim choice and
  every vote. The round is over.

### The dead player

- Blind spectator: still sees the public scene, cannot vote, and receives no
  hidden information (no roles, no other player's clues) before the verdict.
- House rule on Discord: the dead stay silent.

### Disconnection during the round

- The seat is kept. Reopening the game in the same browser (fictional session
  token stored locally) restores the player, their role and their view.
- The round waits for them; the host can force the current step (see the
  defaults above).
- If the host is disconnected, the next connected player in seat order gets
  the host controls.

### What each player can see

| Phase | Villager | Werewolf | Dead player |
|---|---|---|---|
| Lobby | seats, names | same | - |
| Night 1 | own role, own character | own role, own character | - |
| Night 2 | waiting screen | every hiding spot, victim choice | - |
| Dawn | victim, body location, own clues | same as a villager | victim, body location |
| Day | everyone's position, vote count | same | same, cannot vote |
| Verdict | everything | everything | everything |

## Technical constraints

- Language: TypeScript everywhere, Node.js 22 or newer (developed on 26).
- Allowed libraries: `socket.io` and `socket.io-client` (rooms, reconnection),
  `three` (3D), `vite` (client dev server and build), `vitest` (tests),
  `typescript`, `tsx` (run the server in dev). Ask before adding any other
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
  French.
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
- Only Matheo merges. Agents never merge and never force push.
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
- Never `git push --force`, never merge into `main` or `dev`.
- Ask before installing a dependency.
- No real personal data in code, tests, examples or pasted logs: fictional
  names and identifiers only.
- Keep normal permissions; never use a "skip all permissions" mode.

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
- Done when: `npm test` passes, a four-tab demo covers the whole flow, two
  devices play through the shared tunnel URL, and the `dev` to `main` PR is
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
