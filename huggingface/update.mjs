#!/usr/bin/env node
// Lists, checks, updates and adds the squashed git subtrees in subtrees.json.
// It writes the same commits and trailers as `git subtree --squash`.
// It only runs git. It never pushes and never runs code from the subtrees.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const folder = basename(here);
const root = dirname(here);

function git(args, env = {}) {
  const run = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    env: { ...process.env, GIT_LFS_SKIP_SMUDGE: "1", ...env },
  });
  if (run.error) throw run.error;
  if (run.status !== 0) {
    throw new Error(`git ${args[0]} failed\n${run.stdout}${run.stderr}`);
  }
  return run.stdout.trim();
}

const prefixOf = (entry) => `${folder}/${entry.name}`;
const short = (sha) => sha.slice(0, 12);

// The newest squash commit of a subtree and the upstream commit it came from.
function current(entry) {
  const dir = prefixOf(entry).replaceAll(".", "\\.");
  const log = git(["log", "-1", "--format=%H%n%B", "--extended-regexp", `--grep=^git-subtree-dir: ${dir}/?$`]);
  const upstream = log.match(/^git-subtree-split: ([0-9a-f]{40,64})$/m)?.[1];
  return upstream ? { squash: log.split("\n")[0], upstream } : null;
}

function latest(entry) {
  const sha = git(["ls-remote", entry.url, `refs/heads/${entry.branch}`]).split(/\s/)[0];
  if (!sha) throw new Error(`${entry.url} has no branch ${entry.branch}`);
  return sha;
}

// The upstream files at one commit, minus the paths listed under "omit".
function snapshot(entry, sha) {
  // A squashed subtree needs one snapshot, so the upstream history is skipped.
  git(["fetch", "--quiet", "--no-tags", "--depth", "1", entry.url, sha]);
  if (!entry.omit?.length) return git(["rev-parse", `${sha}^{tree}`]);
  const dir = mkdtempSync(join(tmpdir(), "subtree-"));
  try {
    const env = { GIT_INDEX_FILE: join(dir, "index") };
    git(["read-tree", sha], env);
    git(["rm", "--quiet", "--cached", "--ignore-unmatch", "--", ...entry.omit.map((path) => `:(top,literal)${path}`)], env);
    return git(["write-tree"], env);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function update(entry) {
  const present = existsSync(join(here, entry.name));
  const old = present ? current(entry) : null;
  if (present && !old) {
    throw new Error(`No subtree record for ${prefixOf(entry)}. If this is a shallow clone, run: git fetch --unshallow`);
  }
  const next = latest(entry);
  if (old?.upstream === next) return console.log(`${entry.name}: up to date`);

  const prefix = prefixOf(entry);
  const tree = snapshot(entry, next);
  const change = old ? `changes from ${short(old.upstream)}..${short(next)}` : `content from commit ${short(next)}`;
  const squash = git([
    "commit-tree", tree, ...(old ? ["-p", old.squash] : []),
    "-m", `Squashed '${prefix}/' ${change}`,
    "-m", `git-subtree-dir: ${prefix}\ngit-subtree-split: ${next}`,
  ]);
  const message = `${old ? "Update" : "Add"} ${entry.name} subtree at ${short(next)}`;

  if (old) {
    git(["merge", "--no-ff", `-Xsubtree=${prefix}`, "-m", message, squash]);
  } else {
    git(["read-tree", `--prefix=${prefix}/`, "-u", tree]);
    const merged = git(["commit-tree", git(["write-tree"]), "-p", "HEAD", "-p", squash, "-m", message]);
    git(["update-ref", "-m", message, "HEAD", merged]);
  }
  console.log(`${entry.name}: ${old ? `${short(old.upstream)} -> ` : "added at "}${short(next)}`);
}

const [command = "help", ...names] = process.argv.slice(2);

try {
  const { subtrees } = JSON.parse(readFileSync(join(here, "subtrees.json"), "utf8"));
  const unknown = names.filter((name) => !subtrees.some((entry) => entry.name === name));
  if (unknown.length) throw new Error(`Not in subtrees.json: ${unknown.join(", ")}`);
  const chosen = names.length ? subtrees.filter((entry) => names.includes(entry.name)) : subtrees;

  if (command === "list") {
    for (const entry of chosen) console.log(entry.name.padEnd(24) + (current(entry)?.upstream ?? "not added"));
  } else if (command === "check") {
    for (const entry of chosen) {
      const now = current(entry);
      const state = !now ? "not added" : now.upstream === latest(entry) ? "up to date" : "update available";
      console.log(entry.name.padEnd(24) + state);
    }
  } else if (command === "update") {
    if (git(["status", "--porcelain", "--untracked-files=no"])) {
      throw new Error("Commit or stash your changes first.");
    }
    for (const entry of chosen) update(entry);
  } else {
    console.log("Usage: node huggingface/update.mjs <list|check|update> [name ...]");
    process.exitCode = command === "help" ? 0 : 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
