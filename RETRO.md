# Retrospective (in progress)

Filled along the way with real numbers; the final counts and the
self-observation grid are completed at step 4.

## Skill usage

| Date | Step | Who | Trace |
|---|---|---|---|
| 2026-12-11 | Step 1, lobby of four | Orchestrator (Claude Opus 5.5) invoked `nouvelle-etape` after Matheo's "fait des worktree pour aller plus vite" | The skill launched two lots in parallel worktrees: server on Codex, client on Antigravity |

## Providers used

| Provider, model | Role | Lot |
|---|---|---|
| Claude Opus 5.5 (T3, this thread) | Orchestration, framing, step 0 tooling, network contract, integration | all |
| Codex gpt-6.2-sol, high | Fresh read-only review | Step 0 tooling (6 remarks, 5 right, 1 over-ranked) |
| Antigravity gemini-4-neon, high | Fresh read-only review | Network contract |
| Codex gpt-6.2-sol, high | Implementation, worktree | Step 1 lobby server |
| Antigravity gemini-4-neon, high | Implementation, worktree | Step 1 lobby client |

Quotas checked before each wave (quota-orchestrator): at 14:42, Claude
weekly 61 %, Codex 92 %, Antigravity 89 to 98 %. No limit reached so far.

## Deviations from the workshop rules (decided by Matheo)

- The agent session runs in "bypass permissions" mode.
- The orchestrating agent merges green, reviewed PRs itself.
- Plan v1 was approved with "go", without a correction: the "refused plan"
  evidence is missing so far.
