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
  if (result.error) throw result.error;
  return { code: result.status, stderr: result.stderr, stdout: result.stdout };
}

// Setup steps must not fail silently, or the tests below prove nothing.
function setup(cwd: string, ...args: string[]) {
  const result = git(cwd, ...args);
  if (result.code !== 0) throw new Error(`setup failed: git ${args.join(" ")}\n${result.stderr}`);
  return result;
}

function remoteSha(branch: string) {
  return git(work, "ls-remote", "origin", `refs/heads/${branch}`).stdout.split("\t")[0];
}

function commit(cwd: string, message: string) {
  writeFileSync(join(cwd, "file.txt"), message);
  setup(cwd, "add", "file.txt");
  setup(cwd, "commit", "-q", "-m", message);
}

let work: string;

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), "pre-push-"));
  const remote = join(root, "remote.git");
  work = join(root, "work");
  setup(root, "init", "-q", "--bare", remote);
  setup(root, "init", "-q", "-b", "main", work);
  setup(work, "config", "user.name", "Test Bot");
  setup(work, "config", "user.email", "bot@example.invalid");
  setup(work, "remote", "add", "origin", remote);
  commit(work, "first");
  // Seed main and dev on the remote without the hook (bootstrap).
  setup(work, "push", "-q", "--no-verify", "origin", "main", "main:dev");
  setup(work, "config", "core.hooksPath", HOOKS_DIR);
});

describe("pre-push hook", () => {
  it("allows pushing a feature branch", () => {
    git(work, "switch", "-q", "-c", "feature/x");
    commit(work, "feature work");
    expect(git(work, "push", "-q", "origin", "feature/x").code).toBe(0);
  });

  it("allows a fast-forward update of an existing feature branch", () => {
    git(work, "switch", "-q", "-c", "feature/ff");
    commit(work, "v1");
    expect(git(work, "push", "-q", "origin", "feature/ff").code).toBe(0);
    commit(work, "v2");
    expect(git(work, "push", "-q", "origin", "feature/ff").code).toBe(0);
    expect(remoteSha("feature/ff")).toBe(git(work, "rev-parse", "HEAD").stdout.trim());
  });

  it("refuses a push to main", () => {
    const before = remoteSha("main");
    commit(work, "direct change");
    const { code, stderr } = git(work, "push", "origin", "main");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
    expect(remoteSha("main")).toBe(before);
  });

  it("refuses a push to dev through a refspec", () => {
    git(work, "switch", "-q", "-c", "feature/y");
    commit(work, "sneaky");
    const { code, stderr } = git(work, "push", "origin", "HEAD:dev");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
  });

  it("refuses deleting dev", () => {
    const before = remoteSha("dev");
    const { code, stderr } = git(work, "push", "origin", ":dev");
    expect(code).not.toBe(0);
    expect(stderr).toContain("Bloqué par le hook pre-push");
    expect(remoteSha("dev")).toBe(before);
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
