"""PreToolUse hook on Bash: refuse the commands AGENTS.md forbids.

Claude Code sends the tool call as JSON on stdin. Exit code 2 blocks the
command and sends the message printed on stderr back to the agent.
Exit code 0 lets the command run.

Blocked:
- any push to the protected branches (main, dev), including deletions;
- any force push (-f, --force, --force-with-lease, +refspec), --all, --mirror;
- reading a .env file (.env.example is allowed: it holds no secret).

Known limits: the hook only sees the command text. A program that opens
.env by itself (a script, a test) is not caught; the real protection is
that no secret ever lives in this repository. A heredoc body is read as
words too, so a heredoc that merely mentions .env is blocked: write the
script to a file instead.

The command is split into words with shlex, so text inside quotes (for
example an echo of "git push origin main") is not mistaken for a command.
"""
import json
import os
import shlex
import subprocess
import sys

PROTECTED = ("main", "dev")
SEPARATORS = (";", "&&", "||", "|", "&", "(", ")")
FORCE_FLAGS = ("-f", "--force", "--force-with-lease", "--force-if-includes")
PUSH_ALL_FLAGS = ("--all", "--mirror")
DELETE_FLAGS = ("-d", "--delete")
# Commands that mention a file name without reading the file.
NAME_ONLY_COMMANDS = ("echo", "ls", "test", "[")
# Options of git push that take a value as the next word.
OPTIONS_WITH_VALUE = ("-o", "--push-option", "--repo", "--receive-pack", "--exec")


def block(reason):
    print("Bloqué par le hook garde-git : " + reason
          + ". Passer par une branche et une PR (voir AGENTS.md).",
          file=sys.stderr)
    sys.exit(2)


def split_segments(command):
    """Split a shell command into simple commands (lists of words)."""
    lexer = shlex.shlex(command, posix=True, punctuation_chars=";&|()")
    lexer.whitespace_split = True
    segments = [[]]
    for word in lexer:
        if word in SEPARATORS:
            segments.append([])
        else:
            segments[-1].append(word)
    return [s for s in segments if s]


def current_branch(cwd):
    try:
        # symbolic-ref also works on a branch with no commit yet.
        out = subprocess.run(["git", "symbolic-ref", "--short", "HEAD"],
                             cwd=cwd, capture_output=True, text=True,
                             encoding="utf-8", errors="replace")
    except OSError:
        return ""
    return out.stdout.strip()


def upstream_branch(branch, cwd):
    """The branch a bare push may target through the upstream config."""
    try:
        out = subprocess.run(["git", "config", "branch." + branch + ".merge"],
                             cwd=cwd, capture_output=True, text=True,
                             encoding="utf-8", errors="replace")
    except OSError:
        return ""
    return branch_name(out.stdout.strip(), cwd)


def branch_name(ref, cwd):
    """Turn a push destination into a plain branch name."""
    if ref == "HEAD":
        return current_branch(cwd)
    if ref.startswith("refs/heads/"):
        return ref[len("refs/heads/"):]
    return ref


def check_push(args, cwd):
    """args: the words after 'git push'."""
    positional = []
    deleting = False
    skip_next = False
    for word in args:
        if skip_next:
            skip_next = False
            continue
        if word in OPTIONS_WITH_VALUE:
            skip_next = True
        elif word in FORCE_FLAGS or word.startswith("--force-with-lease="):
            block("pas de push forcé")
        elif word in PUSH_ALL_FLAGS:
            block("pas de push de toutes les branches (" + word + ")")
        elif word in DELETE_FLAGS:
            deleting = True
        elif not word.startswith("-"):
            positional.append(word)

    refspecs = positional[1:]  # positional[0] is the remote
    if not refspecs:
        # A bare push sends the current branch.
        refspecs = ["HEAD"]

    for spec in refspecs:
        if spec.startswith("+"):
            block("pas de push forcé (" + spec + ")")
        destination = spec.split(":", 1)[1] if ":" in spec else spec
        targets = [branch_name(destination, cwd)]
        if destination == "HEAD":
            # Depending on push.default, git may push to the upstream branch.
            targets.append(upstream_branch(targets[0], cwd))
        for branch in targets:
            if branch in PROTECTED:
                action = "suppression" if (deleting or spec.startswith(":")) else "push"
                block("pas de " + action + " direct vers " + branch)


def is_env_file(word):
    name = os.path.basename(word)
    return (name == ".env" or name.startswith(".env.")) and name != ".env.example"


def reads_files(words):
    """False for commands that only name a file without reading it."""
    if words[0] in NAME_ONLY_COMMANDS:
        return False
    return words[:2] != ["git", "check-ignore"]


def check_segment(words, cwd):
    if reads_files(words):
        for word in words:
            if is_env_file(word):
                block("pas de lecture de fichier .env (" + word + ")")

    if words[0] != "git":
        return
    rest = words[1:]
    # Skip global git options such as "-C dir" or "-c key=value";
    # "-C dir" also changes the directory git works in.
    while rest and rest[0].startswith("-"):
        if rest[0] == "-C" and len(rest) > 1:
            cwd = os.path.join(cwd, rest[1])
        rest = rest[2:] if rest[0] in ("-C", "-c") else rest[1:]
    if rest and rest[0] == "push":
        check_push(rest[1:], cwd)


def configure_utf8():
    """Keep stdin/stderr in UTF-8 even on Windows legacy code pages."""
    for stream in (sys.stdin, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")


def main():
    configure_utf8()
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        return  # Not a tool call we understand: let Claude Code decide.
    command = payload.get("tool_input", {}).get("command", "")
    cwd = payload.get("cwd") or os.getcwd()
    try:
        segments = split_segments(command)
    except ValueError:
        # Unbalanced quotes: fall back to a plain split.
        segments = [command.split()]
    for words in segments:
        check_segment(words, cwd)


if __name__ == "__main__":
    main()
