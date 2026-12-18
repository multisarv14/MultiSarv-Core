/**
 * DEV-000172: per-project code map. A small text map of the repo (folders, main files with a one-line purpose,
 * routes / screens, Firestore collections) that goes into Sarvi's system prompt, so a job opens only the files it
 * needs instead of exploring the repo from scratch. Built from `git ls-files` + file headers: no Claude call, no cost.
 * Stored in `ceoProjects/{id}/codeMap/current`; rebuilt after every merge to the production branch.
 */
import fs from "node:fs";
import path from "node:path";

import { db, now } from "./firebase.ts";
import type { Project } from "./projects.ts";
import { run, sh } from "./sh.ts";

/** Size cap of the map text inside the prompt (characters). */
export const MAP_MAX = 14_000;

const SOURCE = /\.(tsx?|jsx?|mjs|cjs|dart|kt|swift|py|go|rs|java|rules|sh|ya?ml|json|md)$/i;
const SKIP_FILE = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|pubspec\.lock|firebase-debug\.log)$|\.(png|jpe?g|gif|webp|svg|ico|ttf|otf|woff2?|mp[34]|wav|pdf|jar|keystore|jks|lock|map)$/i;
const SKIP_DIR = /(^|\/)(node_modules|build|dist|\.dart_tool|\.gradle|ios\/Pods|android\/app\/src\/main\/res|public|assets|generated|\.github)(\/|$)/;
/** Config files read only for a name, never for a description (a JSON "comment" would be noise). */
const NO_DESC = /\.(json|ya?ml|lock)$/i;

/** First meaningful comment line of a file (doc block, `//`, `///`, `#`) — the file's own statement of purpose. */
function describe(text: string): string {
  const head = text.slice(0, 2500);
  for (const raw of head.split("\n").slice(0, 40)) {
    const l = raw
      .trim()
      .replace(/^\/\*\*?|^\*\/?|^\/\/\/?|^#(?!!)|^<!--|-->$/g, "")
      .trim();
    if (!l || /^(eslint|@ts-|ignore|import|export|use |'use|"use|package |library |part |\/\/ ?@)/i.test(l) || l.length < 6) continue;
    if (/^(@|\{|\}|\[|<)/.test(l)) continue;
    if (!/^[A-Za-z0-9`'"(]/.test(l)) continue;
    // Only lines that really were comments count: re-check the raw line.
    if (!/^\s*(\/\*|\*|\/\/|#|<!--)/.test(raw)) continue;
    return l.replace(/\s+/g, " ").slice(0, 110);
  }
  return "";
}

/** Directory → files, with the dirs sorted so the top-level ones read first. */
function group(files: string[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const f of files) {
    const d = path.posix.dirname(f);
    m.set(d, [...(m.get(d) ?? []), f]);
  }
  return new Map([...m.entries()].sort((a, b) => a[0].split("/").length - b[0].split("/").length || a[0].localeCompare(b[0])));
}

export interface CodeMap {
  text: string;
  files: number;
  /** Number of source files left out because of the size cap. */
  omitted: number;
}

/** Build the map of the checkout in `dir`. Pure local work (git + file reads). */
export async function buildCodeMap(p: Project, dir: string): Promise<CodeMap> {
  const listed = (await run("git ls-files", dir)).split("\n").filter(Boolean);
  const files = listed.filter((f) => !SKIP_FILE.test(f) && !SKIP_DIR.test(f));

  const routes = new Set<string>();
  const collections = new Map<string, number>();
  const described = new Map<string, string>();
  for (const f of files) {
    if (!SOURCE.test(f)) continue;
    let text: string;
    try {
      const full = path.join(dir, f);
      if (fs.statSync(full).size > 400_000) continue;
      text = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    if (!NO_DESC.test(f)) described.set(f, describe(text));
    if (/\.(tsx?|jsx?|dart)$/.test(f)) {
      // React Router (`path="/x"`, `path: "/x"`) and Flutter go_router (`path: '/x'`) routes.
      for (const m of text.matchAll(/\bpath\s*[=:]\s*[{]?\s*["'`](\/?[\w:/*.-]*)["'`]/g)) if (m[1] && routes.size < 80) routes.add(`${m[1]}  (${f})`);
      // Firestore collections: collection("x") / .collection('x').
      for (const m of text.matchAll(/\bcollection\(\s*["'`]([A-Za-z][\w-]*)["'`]/g)) collections.set(m[1], (collections.get(m[1]) ?? 0) + 1);
    }
  }

  const head = [
    `Code map of ${p.name} (built from ${files.length} tracked files on ${p.branch}). Use it to open only the files you need; use Grep / Glob for the rest.`,
    "",
  ];
  const tail: string[] = [];
  if (routes.size) tail.push("", "Routes / screens (path  (file)):", ...[...routes].sort().slice(0, 60).map((r) => `- ${r}`));
  if (collections.size)
    tail.push("", "Firestore collections (name ×uses in code):", `- ${[...collections.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([n, c]) => `${n}×${c}`).join(", ")}`);

  // Files: source files with a description first, bigger value per character; plain files are listed by name only.
  const body: string[] = [];
  let used = head.join("\n").length + tail.join("\n").length;
  let omitted = 0;
  for (const [d, fs_] of group(files)) {
    const src = fs_.filter((f) => SOURCE.test(f)).sort();
    if (!src.length) continue;
    const lines = [`${d === "." ? "(root)" : d + "/"}  [${fs_.length} files]`];
    for (const f of src) {
      const desc = described.get(f);
      lines.push(`  ${path.posix.basename(f)}${desc ? ` — ${desc}` : ""}`);
    }
    const block = lines.join("\n");
    if (used + block.length + 1 > MAP_MAX) {
      // Keep the folder line itself so the folder is at least known, drop its files.
      const bare = lines[0];
      if (used + bare.length + 1 <= MAP_MAX) {
        body.push(bare + "  (files not listed)");
        used += bare.length + 24;
      }
      omitted += src.length;
      continue;
    }
    body.push(block);
    used += block.length + 1;
  }
  if (omitted) tail.unshift("", `(${omitted} source files are not listed because of the size cap — find them with Glob / Grep.)`);
  return { text: [...head, ...body, ...tail].join("\n").slice(0, MAP_MAX + 400), files: files.length, omitted };
}

const mapDoc = (projectId: string) => db.collection("ceoProjects").doc(projectId).collection("codeMap").doc("current");

/** Build the map of `dir` and store it. Never throws into a job: the map is a help, not a requirement. */
export async function refreshCodeMap(p: Project, dir: string, log: (l: string) => void): Promise<string | null> {
  try {
    const t0 = Date.now();
    const map = await buildCodeMap(p, dir);
    const commit = (await sh("git rev-parse --short HEAD", dir)).out.trim();
    await mapDoc(p.id).set({ text: map.text, files: map.files, omitted: map.omitted, commit, builtAt: now(), ms: Date.now() - t0 });
    log(`🗺 code map updated (${map.files} files, ${map.text.length} chars, commit ${commit})`);
    return map.text;
  } catch (e) {
    log(`⚠ code map: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** The stored map for the system prompt. Missing → built once from this job's checkout (and stored). */
export async function codeMapPrompt(p: Project, dir: string, log: (l: string) => void): Promise<string> {
  let text: string | null = null;
  try {
    const snap = await mapDoc(p.id).get();
    text = typeof snap.get("text") === "string" ? (snap.get("text") as string) : null;
  } catch {
    /* read failed: fall through and build */
  }
  text ??= await refreshCodeMap(p, dir, log);
  return text ? text.slice(0, MAP_MAX + 400) : "";
}
