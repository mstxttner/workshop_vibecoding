import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const HOOK = join(process.cwd(), ".claude", "hooks", "garde-git.py");
const SETTINGS = join(process.cwd(), ".claude", "settings.json");

function pythonCommand(platform: NodeJS.Platform = process.platform): string {
  return platform === "win32" ? "python" : "python3";
}

// Runs the hook like Claude Code does: the tool call as JSON on stdin.
function runHook(command: string, cwd?: string, env?: NodeJS.ProcessEnv) {
  const payload = { tool_name: "Bash", tool_input: { command }, cwd };
  const result = spawnSync(pythonCommand(), [HOOK], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: env ?? process.env,
  });
  if (result.error) throw result.error;
  return { code: result.status, stderr: result.stderr };
}

// A throwaway git repository checked out on the given branch.
function repoOnBranch(branch: string) {
  const dir = mkdtempSync(join(tmpdir(), "garde-git-"));
  const result = spawnSync("git", ["init", "-q", "-b", branch], { cwd: dir, encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`git init failed: ${result.stderr}`);
  return dir;
}

describe("garde-git hook: blocked commands", () => {
  const blocked = [
    "git push origin main",
    "git push origin HEAD:main",
    "git push origin feature/x:main",
    "git push origin refs/heads/main",
    "git push origin dev",
    "git push -f origin feature/x",
    "git push --force origin feature/x",
    "git push --force-with-lease origin feature/x",
    "git push origin +feature/x",
    "git push --all origin",
    "git push --mirror origin",
    "git push origin :dev",
    "git push --delete origin dev",
    "git -C some/dir push origin main",
    "npm test && git push origin main",
    "cat .env",
    "cat ./.env.local",
    "source .env",
    "grep TOKEN .env",
  ];

  for (const command of blocked) {
    it(`blocks: ${command}`, () => {
      const { code, stderr } = runHook(command);
      expect(code).toBe(2);
      expect(stderr).toContain("Bloqué par le hook garde-git");
    });
  }

  it("blocks a bare push while the current branch is main", () => {
    const { code, stderr } = runHook("git push", repoOnBranch("main"));
    expect(code).toBe(2);
    expect(stderr).toContain("Bloqué par le hook garde-git");
  });

  it("blocks a bare push whose upstream is main (review remark B1)", () => {
    const dir = repoOnBranch("feature/sneaky");
    spawnSync("git", ["config", "branch.feature/sneaky.remote", "origin"], { cwd: dir });
    spawnSync("git", ["config", "branch.feature/sneaky.merge", "refs/heads/main"], { cwd: dir });
    spawnSync("git", ["config", "push.default", "upstream"], { cwd: dir });
    const { code, stderr } = runHook("git push", dir);
    expect(code).toBe(2);
    expect(stderr).toContain("Bloqué par le hook garde-git");
  });

  it("resolves HEAD inside the directory given with -C (review remark B1)", () => {
    const dir = repoOnBranch("main");
    // Quote the path so backslashes (Windows) and spaces survive shlex parsing.
    const { code, stderr } = runHook(`git -C ${JSON.stringify(dir)} push origin HEAD`, tmpdir());
    expect(code).toBe(2);
    expect(stderr).toContain("Bloqué par le hook garde-git");
  });

  it("writes UTF-8 stderr even under a legacy Windows code page (cp1252)", () => {
    const { code, stderr } = runHook("git push origin main", undefined, {
      ...process.env,
      PYTHONIOENCODING: "cp1252",
      PYTHONUTF8: "0",
    });
    expect(code).toBe(2);
    expect(stderr).toContain("Bloqué par le hook garde-git");
  });

  it("blocks pushing HEAD while the current branch is dev", () => {
    const { code, stderr } = runHook("git push origin HEAD", repoOnBranch("dev"));
    expect(code).toBe(2);
    expect(stderr).toContain("Bloqué par le hook garde-git");
  });
});

describe("garde-git hook: allowed commands", () => {
  const allowed = [
    "git status",
    "git push -u origin feature/main-menu",
    "git push origin feature/dev-tools",
    "git push origin docs/cadrage:docs/cadrage",
    "cat .env.example",
    "git check-ignore .env",
    "echo .env",
    "git log --oneline main",
    "echo 'git push origin main'",
    `echo '{"tool_input": {"command": "git push origin main"}}' | python3 .claude/hooks/garde-git.py`,
  ];

  for (const command of allowed) {
    it(`allows: ${command}`, () => {
      expect(runHook(command).code).toBe(0);
    });
  }

  it("allows a bare push from a feature branch", () => {
    const { code } = runHook("git push", repoOnBranch("feature/salon"));
    expect(code).toBe(0);
  });
});

describe("pythonCommand", () => {
  it("uses python on Windows and python3 on POSIX platforms", () => {
    expect(pythonCommand("win32")).toBe("python");
    expect(pythonCommand("linux")).toBe("python3");
    expect(pythonCommand("darwin")).toBe("python3");
  });
});

function findPosixShell(): string {
  if (process.platform !== "win32") return "sh";
  const direct = spawnSync("sh", ["-c", "exit 0"], { encoding: "utf8" });
  if (!direct.error && direct.status === 0) return "sh";
  const gitExec = spawnSync("git", ["--exec-path"], { encoding: "utf8" });
  if (!gitExec.error && gitExec.status === 0) {
    let dir = gitExec.stdout.trim();
    for (let i = 0; i < 4; i++) {
      for (const candidate of [join(dir, "bin", "sh.exe"), join(dir, "usr", "bin", "sh.exe")]) {
        if (existsSync(candidate)) return candidate;
      }
      dir = dirname(dir);
    }
  }
  throw new Error("No POSIX sh found to test .claude/settings.json hook command");
}

function readBashHookCommand(): string {
  const settings = JSON.parse(readFileSync(SETTINGS, "utf8")) as {
    hooks?: { PreToolUse?: Array<{ matcher?: string; hooks?: Array<{ command?: string }> }> };
  };
  const bashEntry = settings.hooks?.PreToolUse?.find((entry) => entry.matcher === "Bash");
  const command = bashEntry?.hooks?.[0]?.command;
  if (!command) throw new Error("Missing Bash PreToolUse hook command in .claude/settings.json");
  return command;
}

describe(".claude/settings.json hook command", () => {
  it("is valid JSON and falls back to python when python3 is absent", () => {
    const command = readBashHookCommand();
    expect(command).toContain("python3");
    expect(command).toMatch(/\bpython\b/);
  });

  it("blocks git push origin main (exit 2) and allows git status (exit 0) via sh -c", () => {
    const shell = findPosixShell();
    const command = readBashHookCommand();
    const env = { ...process.env, CLAUDE_PROJECT_DIR: process.cwd() };

    const blocked = spawnSync(shell, ["-c", command], {
      input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "git push origin main" } }),
      encoding: "utf8",
      env,
    });
    if (blocked.error) throw blocked.error;
    expect(blocked.status).toBe(2);
    expect(blocked.stderr).toContain("Bloqué par le hook garde-git");

    const allowed = spawnSync(shell, ["-c", command], {
      input: JSON.stringify({ tool_name: "Bash", tool_input: { command: "git status" } }),
      encoding: "utf8",
      env,
    });
    if (allowed.error) throw allowed.error;
    expect(allowed.status).toBe(0);
  });
});
