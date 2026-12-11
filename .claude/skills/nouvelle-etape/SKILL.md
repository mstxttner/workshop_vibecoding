---
name: nouvelle-etape
description: Start a Loup Garou roadmap step or lot from AGENTS.md - read its "Done when", branch from dev, show the failing test, implement, run the suite, launch the fresh-session review, open a draft PR to dev. Use whenever a new step, lot or feature begins.
---

# Start a roadmap step

1. Read the step in the Roadmap section of `AGENTS.md`, its "Done when"
   criterion word for word, and the parts of `RULES.md` it touches. Say in
   one sentence what will be observable when it is done.
2. `git fetch origin` then create `feature/<short-name>` (or `fix/...`) from
   `origin/dev`. Never work on `main` or `dev`.
3. Write the tests that turn the "Done when" into checks first. Run them and
   show the real failing output, with the expected reason for the failure.
   If a test passes before the code exists, it proves nothing: fix the test.
   Commit it alone: `test: ...`.
4. Write the simplest code that makes them pass, then run the whole suite
   with `npm test`. Commit in small Conventional Commits (`feat:`, `fix:`).
5. Review: start a fresh read-only session (a new T3 delegate, preferably
   another provider than the author) with `.claude/agents/relecteur.md`, the
   branch name, the "Done when" and `npm test`, and no implementation
   history. Check every remark yourself; fix the right ones in separate
   `fix:` commits, and write down why you reject the others.
6. Push the branch and open a draft PR to `dev` with: what changed, the red
   output, the green output, how to check the "Done when" by hand, the review
   remarks and their outcome, what is not tested.
7. Merge only as AGENTS.md allows: the orchestrating agent merges into
   `dev` once `npm test`, the CI and the fresh review are green; lot agents
   never merge.
8. Log the usage (date, step, thread) in the "Skill usage" section of
   `RETRO.md` when it exists, so the workshop keeps a trace.
