/**
 * Projects — Firestore `ceoProjects/{id}` (panel madhun jodle / agent ne banvle). Pratyek doc madhe panel
 * sathi naav / prakar / context ani `config` (runner sathi purna setting: GitHub repo, branch, checks, deploy…).
 * `projects.json` fakt suruvaticha seed (`npm run seed-projects`). Repos nehmi GitHub varun clone hotat —
 * Mac var asla tari `~/.ceo-runner/repos/<id>` madhe, tumcha mool checkout kadhich nahi.
 */
import fs from "node:fs";
import path from "node:path";

import { GoogleAuth } from "google-auth-library";

import { db, now, PROJECT_ID } from "./firebase.ts";
import { q, run } from "./sh.ts";

export type ProjectType = "web" | "mobile" | "webMobile" | "backend";

export interface ProjectConfig {
  id: string;
  name: string;
  /** GitHub `owner/name` — ithun clone ani ithech push. */
  github: string;
  /** Production branch — `ceo/<task>` ithun nighto ani ithech merge hoto. */
  branch: string;
  type: ProjectType;
  /** Dev Tickets madhla project id vegla asel tar (udaharan garage-guru) — ticket CEO la dila ki ha project. */
  ticketProject?: string;
  /** Project kashasathi — command konta project ahe he olkhayla ani agent la samjayla. */
  context: string;
  keywords?: string[];
  /** Je `node_modules` folders lagtat — tyanchya parent madhe `npm ci`. */
  link?: string[];
  /** Git madhe nasleli files (.env, keystore) — Secret Manager madhun. Nasel tar sodun deto. */
  copy?: string[];
  /** Worktree banlyavar ekda. */
  setup?: string[];
  /** Agent nantar ani merge nantar — fail tar preview / deploy nahi. */
  checks?: string[];
  /**
   * Firebase Hosting — preview channel ani "Web live". `public` dila ani repo madhe `firebase.json`
   * nasel tar runner SPA cha tatpurta `firebase.json` banavto (commit hot nahi).
   */
  web?: {
    firebaseProject: string;
    only?: string;
    public?: string;
    /** Hosting site id when it is not the project's default site — used to list / delete preview channels. */
    site?: string;
  };
  mobile?: { dir: string };
  /** Addresses opened after every queue deploy (must answer 2xx, not blank). Not set = the live website, if any. */
  liveCheck?: string[];
  /** Approve nantar: badallelya files paiki konti `when` ne survat hote tar `run`. */
  deploy?: { when: string; run: string }[];
}

export type Project = ProjectConfig & { remotes: string[]; root: string };

const HOME = process.env.CEO_HOME || path.join(process.env.HOME ?? "/tmp", ".ceo-runner");
const SEED = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../projects.json");

const withRoot = (c: ProjectConfig): Project => ({ ...c, remotes: ["origin"], root: path.join(HOME, "repos", c.id) });

export const readSeed = () => JSON.parse(fs.readFileSync(SEED, "utf8")) as ProjectConfig[];

/** Firestore che projects; ekahi nasel (seed adhi) tar `projects.json`. */
export async function loadProjects(): Promise<Project[]> {
  const snap = await db.collection("ceoProjects").get();
  const list = snap.docs.map((d) => d.get("config") as ProjectConfig | undefined).filter((c): c is ProjectConfig => !!c?.github);
  return (list.length ? list : readSeed()).map(withRoot);
}

export async function loadProject(id: string): Promise<Project | null> {
  const c = (await db.collection("ceoProjects").doc(id).get()).get("config") as ProjectConfig | undefined;
  return c?.github ? withRoot(c) : (readSeed().map(withRoot).find((p) => p.id === id) ?? null);
}

/** Repo clone (ekda). GitHub auth `git config url.insteadOf` (token) workflow karto. */
export async function ensureRepo(p: Project, log: (l: string) => void) {
  if (fs.existsSync(path.join(p.root, ".git"))) return;
  log(`⤵ clone ${p.github}`);
  fs.mkdirSync(path.dirname(p.root), { recursive: true });
  await run(`git clone --no-tags --branch ${q(p.branch)} ${q(`https://github.com/${p.github}.git`)} ${q(p.root)}`, path.dirname(p.root));
}

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const SM = `https://secretmanager.googleapis.com/v1/projects/${PROJECT_ID}/secrets`;

/** Git baherchi file (`copy`) cha Secret Manager naav — `npm run upload-file` hech vaparto. */
export const fileSecret = (projectId: string, rel: string) => `ceo-file-${projectId}-${rel.replace(/[^A-Za-z0-9]+/g, "-")}`.slice(0, 255);

/** File Secret Manager madhe (navin version). Navin project chi keystore / upload-file. */
export async function putFileSecret(projectId: string, rel: string, data: Buffer) {
  const client = await gauth.getClient();
  const id = fileSecret(projectId, rel);
  await client.request({ url: `${SM}?secretId=${id}`, method: "POST", data: { replication: { automatic: {} }, labels: { owner: "ceo-agent" } }, validateStatus: (s) => s < 300 || s === 409 });
  await client.request({ url: `${SM}/${id}:addVersion`, method: "POST", data: { payload: { data: data.toString("base64") } } });
  return id;
}

/** `copy` files Secret Manager madhun worktree madhe. Nasel tar sodun deto. */
export async function fetchCopyFiles(p: Project, dir: string, log: (l: string) => void) {
  if (!p.copy?.length) return;
  const client = await gauth.getClient();
  for (const rel of p.copy) {
    const res = await client.request<{ payload: { data: string } }>({ url: `${SM}/${fileSecret(p.id, rel)}/versions/latest:access`, validateStatus: () => true });
    if (res.status !== 200) {
      log(`⚠ ${rel} Secret Manager madhe nahi (${res.status}) — sodli`);
      continue;
    }
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), Buffer.from(res.data.payload.data, "base64"), { mode: 0o600 });
  }
}

/**
 * DEV-000174: preview / Web live / backend deploy nehmi ya function ne survat karto. `copy` madhli kuthli file
 * (.env.local, keystore) worktree madhe nasel tar deploy thambto — nahitar app config shivay live jato (blank page).
 * Adhi Secret Manager madhun parat ghenyacha prayatna (secret nantar takla asel).
 */
export async function requireEnvFiles(p: Project, dir: string, log: (l: string) => void, scope: ReleaseScope = "web") {
  const files = filesFor(p, scope);
  if (!files.length) return;
  await fetchCopyFiles({ ...p, copy: files }, dir, log);
  const missing = files.filter((rel) => !fs.existsSync(path.join(dir, rel)));
  if (!missing.length) return;
  throw new Error(
    `Deploy stopped: required file${missing.length > 1 ? "s" : ""} missing for ${p.name}: ${missing.join(", ")}. ` +
      `Without ${missing.length > 1 ? "them" : "it"} the app would go live with no config (blank page). ` +
      `Add ${missing.length > 1 ? "each" : "it"} to Secret Manager: ${missing.map((m) => `npm run upload-file -- ${p.id} ${m}`).join(" ; ")} (secret ${missing.map((m) => fileSecret(p.id, m)).join(", ")}), then try again.`,
  );
}

/** What is being released: web live / preview / backend deploy ("web") or a production APK ("apk"). */
export type ReleaseScope = "web" | "apk";

/** Android signing files (keystore, key.properties, anything under android/) — only an APK build needs these. */
export const isAndroidFile = (rel: string) => /(^|\/)android\//.test(rel) || /\.(jks|keystore)$/i.test(rel) || /(^|\/)(key|keystore)\.properties$/i.test(rel);

/** The required-file check covers only what is released: web / backend never ask for Android signing files. */
export const filesFor = (p: { copy?: string[] }, scope: ReleaseScope) => (p.copy ?? []).filter((rel) => scope === "apk" || !isAndroidFile(rel));

/** README / CLAUDE.md chi survat — project olkhayla madat (clone nasel tar rikama). */
export function docsOf(p: Project, max = 1500): string {
  for (const f of ["CLAUDE.md", "README.md"]) {
    const file = path.join(p.root, f);
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").slice(0, max);
  }
  return "";
}

export const hasWeb = (p: Pick<ProjectConfig, "web">) => !!p.web;
export const hasMobile = (p: Pick<ProjectConfig, "mobile">) => !!p.mobile;

/** Panel la disnare fields + runner cha `config`. */
export async function saveProject(c: ProjectConfig) {
  await db.collection("ceoProjects").doc(c.id).set(
    {
      name: c.name,
      type: c.type,
      context: c.context,
      keywords: c.keywords ?? [],
      branch: c.branch,
      github: c.github,
      web: hasWeb(c),
      mobile: hasMobile(c),
      ticketProjectId: c.ticketProject ?? c.id,
      config: c,
      updatedAt: now(),
    },
    { merge: false },
  );
}
