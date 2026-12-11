# Evidence log

Real outputs kept along the way for the workshop review and RETRO.md.
Names and paths are anonymised.

## Step 0: workshop tooling (2026-12-11)

### garde-git hook, red then green

Red (`npm test`, hook script missing), commit `099c2de`:

```
Tests  30 failed (30)
```

Two tests first passed by accident: `python3` exits 2 when the script file
does not exist, and those tests only checked the exit code. They now also
check the message. This is the "test that passes without proving anything"
from the workshop, caught before the code existed.

First green attempt: 28 passed, 2 failed. A fresh repository has no commit,
so `git rev-parse --abbrev-ref HEAD` failed; switched to
`git symbolic-ref --short HEAD`. Then:

```
Tests  30 passed (30)
```

Workshop check, blocked case then allowed case:

```
$ echo '{"tool_input": {"command": "git push origin main"}}' | python3 .claude/hooks/garde-git.py; echo "exit=$?"
Bloqué par le hook garde-git : pas de push direct vers main. Passer par une branche et une PR (voir AGENTS.md).
exit=2
$ echo '{"tool_input": {"command": "git status"}}' | python3 .claude/hooks/garde-git.py; echo "exit=$?"
exit=0
```

Real block inside Claude Code (the agent ran a harmless dry run):

```
$ git push --dry-run origin main
PreToolUse:Bash hook error: [python3 "$CLAUDE_PROJECT_DIR/.claude/hooks/garde-git.py"]: Bloqué par le hook garde-git : pas de push direct vers main. Passer par une branche et une PR (voir AGENTS.md).
```

### git pre-push hook, red then green

Red, commit `5e366a9` (throwaway bare remote, never GitHub):

```
× refuses a push to main
× refuses a push to dev through a refspec
× refuses deleting dev
× refuses a force push that rewrites a feature branch
Tests  4 failed | 1 passed (5)
```

The passing test is the allowed case (feature branch push). Green after
`.githooks/pre-push`:

```
Tests  35 passed (35)
```

### Fresh review (Codex gpt-6.2-sol, high, new T3 thread, read-only)

Summary line reported by the reviewer: `Tests  35 passed (35)`.

| Remark | Verdict | Outcome |
|---|---|---|
| B1: a bare push can reach `main` through the upstream config; `-C dir` ignored | Right | Red tests, then `fix:` commit (hook reads `branch.<name>.merge` and applies `-C`) |
| B2: a program reading the env file by itself escapes the hook | Right about the limit, disagree on "blocking" | Documented as a known limit; no secret lives in the repo, and a command-text hook cannot see inside programs |
| `git check-ignore` and `echo` on the env file blocked | Right | Red tests, then fixed |
| `Read(./.env.*)` also denied the example file | Right | Deny list narrowed to the real env files |
| Pre-push tests: no fast-forward update case, silent setup failures, remote ref not checked after a refusal | Right | Tests added; setup now throws on failure |
| Declare Node `>=22.12.0` | Right | `engines` added |

Score: 6 remarks, 5 right, 1 right but over-ranked. 0 wrong.

Red after the new tests: `Tests  4 failed | 36 passed (40)`. Green after the
fixes: `Tests  40 passed (40)`.

### The hook blocked the agent itself, wrongly

While fixing the review, the agent ran a Python heredoc that merely
contained the text of the deny rule for the env file. The hook read the
heredoc body as words and blocked it:

```
PreToolUse:Bash hook error: [...garde-git.py]: Bloqué par le hook garde-git : pas de lecture de fichier .env ("deny": ["Read(./.env)", "Read(./.env.*)"],). Passer par une branche et une PR (voir AGENTS.md).
```

A false positive, exactly the workshop's warning about patterns that are too
broad. Kept as is (the cost is low: write the script to a file) and
documented in the hook.

### Plan

- Plan v1 (steps 0 and 1) was approved with "go" without a correction.
  Missing evidence: the workshop asks for at least one refused or corrected
  plan.
