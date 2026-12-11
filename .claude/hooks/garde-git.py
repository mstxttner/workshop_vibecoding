"""PreToolUse hook on Bash: refuse the commands AGENTS.md forbids.

Claude Code sends the tool call as JSON on stdin. Exit code 2 blocks the
command and sends the message printed on stderr back to the agent.
Exit code 0 lets the command run.

Blocked:
- any push to the protected branches (main, dev), including deletions;
- any force push (-f, --force, --force-with-lease, +refspec), --all, --mirror;
- reading a .env file (.env.example is allowed: it holds no secret).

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
                             cwd=cwd, capture_output=True, text=True)
    except OSError:
        return ""
    return out.stdout.strip()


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
        branch = branch_name(destination, cwd)
        if branch in PROTECTED:
            action = "suppression" if (deleting or spec.startswith(":")) else "push"
            block("pas de " + action + " direct vers " + branch)


def is_env_file(word):
    name = os.path.basename(word)
    return (name == ".env" or name.startswith(".env.")) and name != ".env.example"


def check_segment(words, cwd):
    for word in words:
        if is_env_file(word):
            block("pas de lecture de fichier .env (" + word + ")")

    if not words or words[0] != "git":
        return
    rest = words[1:]
    # Skip global git options such as "-C dir" or "-c key=value".
    while rest and rest[0].startswith("-"):
        rest = rest[2:] if rest[0] in ("-C", "-c") else rest[1:]
    if rest and rest[0] == "push":
        check_push(rest[1:], cwd)


def main():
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
