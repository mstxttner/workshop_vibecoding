import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

// Every push goes to a throwaway bare repository in a temp folder.
// Nothing is ever pushed to GitHub.
const HOOKS_DIR = join(process.cwd(), ".githooks");

function git(cwd: string, ...args: string[]) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  return { code: result.status, stderr: result.stderr };
}

function commit(cwd: string, message: string) {
  writeFileSync(join(cwd, "file.txt"), message);
  git(cwd, "add", "file.txt");
  git(cwd, "commit", "-q", "-m", message);
}

let work: string;

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "pre-push-"));
  const remote = join(root, "remote.git");
  work = join(root, "work");
  git(root, "init", "-q", "--bare", remote);
  git(root, "init", "-q", "-b", "main", work);
  git(work, "config", "user.name", "Test Bot");
  git(work, "config", "user.email", "bot@example.invalid");
  git(work, "remote", "add", "origin", remote);
  commit(work, "first");
  // Seed main and dev on the remote without the hook (bootstrap).
  git(work, "push", "-q", "--no-verify", "origin", "main", "main:dev");
  git(work, "config", "core.hooksPath", HOOKS_DIR);
});

describe("pre-push hook", () => {
  it("allows pushing a feature branch", () => {
    git(work, "switch", "-q", "-c", "feature/x");
    commit(work, "feature work");
    expect(git(work, "push", "-q", "origin", "feature/x").code).toBe(0);
  });

  it("refuses a push to main", () => {
    commit(work, "direct change");
    const { code, stderr } = git(work, "push", "origin", "main");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
  });

  it("refuses a push to dev through a refspec", () => {
    git(work, "switch", "-q", "-c", "feature/y");
    commit(work, "sneaky");
    const { code, stderr } = git(work, "push", "origin", "HEAD:dev");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
  });

  it("refuses deleting dev", () => {
    const { code, stderr } = git(work, "push", "origin", ":dev");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
  });

  it("refuses a force push that rewrites a feature branch", () => {
    git(work, "switch", "-q", "-c", "feature/z");
    commit(work, "v1");
    expect(git(work, "push", "-q", "origin", "feature/z").code).toBe(0);
    git(work, "commit", "-q", "--amend", "-m", "v1 rewritten");
    const { code, stderr } = git(work, "push", "--force", "origin", "feature/z");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
  });
});
