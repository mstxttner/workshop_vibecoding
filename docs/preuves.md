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

### Plan

- Plan v1 (steps 0 and 1) was approved with "go" without a correction.
  Missing evidence: the workshop asks for at least one refused or corrected
  plan.
