/**
 * `projects.json` — runner kontya projects var kaam karu shakto. Paths ani commands
 * fakt ya Mac var (Firestore madhe nahi) — panel madhun kontihi command chalvta yet nahi.
 * Panel la fakt naav / prakar / context `ceoProjects` madhe jato.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { GoogleAuth } from "google-auth-library";

import { CLOUD, db, now, PROJECT_ID } from "./firebase.ts";
import { q, run } from "./sh.ts";

export type ProjectType = "web" | "mobile" | "webMobile" | "backend";

export interface ProjectConfig {
  id: string;
  name: string;
  /** Multisarv repo root pasun relative kinva absolute (Mac var). */
  repo: string;
  /** GitHub `owner/name` — cloud job ithun clone karto. */
  github?: string;
  /** Approve nantar ya sagalya remotes var push (pahila = fetch / merge cha base). */
  remotes: string[];
  /** Production branch — `ceo/<task>` ithun nighto ani ithech merge hoto. */
  branch: string;
  type: ProjectType;
  /** Project kashasathi — command konta project ahe he olkhayla ani agent la samjayla. */
  context: string;
  keywords?: string[];
  /** Mool checkout madhun symlink (node_modules — punha install nako). */
  link?: string[];
  /** Git madhe nasleli files copy (.env.local, keystore) — nasel tar sodun deto. */
  copy?: string[];
  /** Worktree banlyavar ekda. */
  setup?: string[];
  /** Agent nantar ani merge nantar — fail tar preview / deploy nahi. */
  checks?: string[];
  /** Firebase Hosting — preview channel ani "Web live". */
  web?: { firebaseProject: string; only?: string };
  mobile?: { dir: string };
  /** Approve nantar: badallelya files paiki konti `when` ne survat hote tar `run`. */
  deploy?: { when: string; run: string }[];
}

export type Project = ProjectConfig & { root: string };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MULTISARV = path.resolve(HERE, "../..");
const FILE = path.resolve(HERE, "../projects.json");

const CLOUD_HOME = process.env.CEO_HOME || path.join(process.env.HOME ?? "/tmp", ".ceo-runner");

export function loadProjects(): Project[] {
  const list = JSON.parse(fs.readFileSync(FILE, "utf8")) as ProjectConfig[];
  if (CLOUD) {
    // Cloud madhe mool checkout nahi — `ensureRepo` lagel tevha clone karto; push fakt GitHub (`origin`) var.
    return list.filter((p) => p.github).map((p) => ({ ...p, remotes: ["origin"], root: path.join(CLOUD_HOME, "repos", p.id) }));
  }
  return list
    .map((p) => ({ ...p, root: path.resolve(MULTISARV, p.repo) }))
    .filter((p) => {
      const ok = fs.existsSync(path.join(p.root, ".git"));
      if (!ok) console.warn(`⚠ ${p.id}: ${p.root} git repo nahi — sodla`);
      return ok;
    });
}

/**
 * Cloud: repo clone (ekda). GitHub auth workflow madhla `git config url.insteadOf` (token) karto.
 * Mac var kahich nahi — mool checkout adhich ahe.
 */
export async function ensureRepo(p: Project, log: (l: string) => void) {
  if (!CLOUD || fs.existsSync(path.join(p.root, ".git"))) return;
  if (!p.github) throw new Error(`${p.id}: projects.json madhe "github" nahi — cloud madhe clone karta yet nahi`);
  log(`⤵ clone ${p.github}`);
  fs.mkdirSync(path.dirname(p.root), { recursive: true });
  await run(`git clone --no-tags --branch ${q(p.branch)} ${q(`https://github.com/${p.github}.git`)} ${q(p.root)}`, path.dirname(p.root));
}

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

/** Git baherchi file (`copy`) cha Secret Manager naav — `npm run upload-file` hech vaparto. */
export const fileSecret = (projectId: string, rel: string) => `ceo-file-${projectId}-${rel.replace(/[^A-Za-z0-9]+/g, "-")}`.slice(0, 255);

/** Cloud: `copy` files Secret Manager madhun worktree madhe. Nasel tar sodun deto (Mac sarkhe). */
export async function fetchCopyFiles(p: Project, dir: string, log: (l: string) => void) {
  if (!p.copy?.length) return;
  const client = await gauth.getClient();
  for (const rel of p.copy ?? []) {
    const url = `https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets/${fileSecret(p.id, rel)}/versions/latest:access`;
    const res = await client.request<{ payload: { data: string } }>({ url, validateStatus: () => true });
    if (res.status !== 200) {
      log(`⚠ ${rel} Secret Manager madhe nahi (${res.status}) — sodli`);
      continue;
    }
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), Buffer.from(res.data.payload.data, "base64"), { mode: 0o600 });
  }
}

/** README / CLAUDE.md chi survat — project olkhayla madat. */
export function docsOf(p: Project, max = 1500): string {
  for (const f of ["CLAUDE.md", "README.md"]) {
    const file = path.join(p.root, f);
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").slice(0, max);
  }
  return "";
}

export const hasWeb = (p: Project) => !!p.web;
export const hasMobile = (p: Project) => !!p.mobile;

/** Panel cha dropdown — runner suru zala ki taja; kadhlele projects kadhto. */
export async function publishProjects(projects: Project[]) {
  const col = db.collection("ceoProjects");
  const old = await col.get();
  const batch = db.batch();
  for (const d of old.docs) if (!projects.some((p) => p.id === d.id)) batch.delete(d.ref);
  for (const p of projects) {
    batch.set(col.doc(p.id), {
      name: p.name,
      type: p.type,
      context: p.context,
      keywords: p.keywords ?? [],
      branch: p.branch,
      web: hasWeb(p),
      mobile: hasMobile(p),
      updatedAt: now(),
    });
  }
  await batch.commit();
}
