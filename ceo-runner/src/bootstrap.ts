/**
 * Projects jodne / banvne (cloud job madhe):
 *  - `addExisting` — GitHub varcha juna repo: clone, agent repo vachun `config` (checks, preview, deploy) lihito.
 *  - `createNew`   — navin: GitHub repo + Google Cloud / Firebase project (Organization khali, billing, Firestore,
 *                    Hosting, web / Android app) + `ceo-templates` varun code + Android keystore (Secret Manager) → push.
 * GitHub: `CEO_GITHUB_TOKEN` (workflow deto). Google: service account (`GOOGLE_APPLICATION_CREDENTIALS`).
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { GoogleAuth } from "google-auth-library";

import { askJson } from "./claude.ts";
import { ensureRepo, fileSecret, putFileSecret, type Project, type ProjectConfig, type ProjectType } from "./projects.ts";
import { q, run } from "./sh.ts";

type Log = (line: string) => void;

const HOME = process.env.CEO_HOME || path.join(process.env.HOME ?? "/tmp", ".ceo-runner");
const TEMPLATES = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../ceo-templates");

// ── GitHub ────────────────────────────────────────────────────────────

async function gh<T>(api: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; data: T }> {
  const token = process.env.CEO_GITHUB_TOKEN;
  if (!token) throw new Error("CEO_GITHUB_TOKEN nahi (workflow secret)");
  const res = await fetch(`https://api.github.com${api}`, {
    method: init.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  return { status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

// ── Google Cloud / Firebase ──────────────────────────────────────────

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

async function gapi<T = Record<string, unknown>>(url: string, method = "GET", data?: unknown, ok: number[] = []): Promise<T> {
  const client = await gauth.getClient();
  const res = await client.request<T>({ url, method: method as "GET", data, validateStatus: () => true });
  if (res.status >= 300 && !ok.includes(res.status)) {
    throw new Error(`${method} ${url.replace(/^https:\/\//, "").split("?")[0]} → ${res.status}: ${JSON.stringify(res.data).slice(0, 400)}`);
  }
  return res.data;
}

/** Long-running operation sampeparyant (max ~5 min). */
async function waitOp(base: string, op: { name?: string; done?: boolean; error?: unknown; response?: unknown }) {
  for (let i = 0; op.name && !op.done && i < 100; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    op = await gapi(`${base}/${op.name}`);
  }
  if (op.error) throw new Error(`Operation fail: ${JSON.stringify(op.error).slice(0, 400)}`);
  if (op.name && !op.done) throw new Error(`Operation ${op.name} vel sampli`);
  return op.response as Record<string, unknown> | undefined;
}

async function organization(): Promise<string> {
  if (process.env.CEO_GCP_ORG) return `organizations/${process.env.CEO_GCP_ORG}`;
  const r = await gapi<{ organizations?: { name: string }[] }>("https://cloudresourcemanager.googleapis.com/v3/organizations:search");
  const org = r.organizations?.[0]?.name;
  if (!org) throw new Error("Google Cloud Organization disat nahi — service account la Organization var role dya");
  return org;
}

async function billingAccount(): Promise<string> {
  if (process.env.CEO_BILLING_ACCOUNT) return `billingAccounts/${process.env.CEO_BILLING_ACCOUNT}`;
  const r = await gapi<{ billingAccounts?: { name: string; open: boolean }[] }>("https://cloudbilling.googleapis.com/v1/billingAccounts");
  const acc = r.billingAccounts?.find((b) => b.open)?.name;
  if (!acc) throw new Error("Open billing account disat nahi — service account la Billing Account User dya");
  return acc;
}

/** Service account la distat te Firebase projects (juna repo jodtana `.firebaserc` julvayla). */
async function firebaseProjects(): Promise<string[]> {
  const r = await gapi<{ results?: { projectId: string }[] }>("https://firebase.googleapis.com/v1beta1/projects?pageSize=200");
  return (r.results ?? []).map((p) => p.projectId);
}

const SERVICES = ["firebase.googleapis.com", "firestore.googleapis.com", "firebasehosting.googleapis.com", "identitytoolkit.googleapis.com", "firebaserules.googleapis.com", "cloudresourcemanager.googleapis.com"];

interface Firebase {
  projectId: string;
  webConfig: Record<string, string> | null;
  googleServices: Buffer | null;
}

async function createFirebase(name: string, slug: string, opts: { web: boolean; androidId: string | null }, log: Log): Promise<Firebase> {
  const projectId = `${slug.slice(0, 24)}-${randomBytes(2).toString("hex")}`;
  log(`☁️ Google Cloud project ${projectId}`);
  const op = await gapi("https://cloudresourcemanager.googleapis.com/v3/projects", "POST", { projectId, displayName: name.slice(0, 30), parent: await organization() });
  await waitOp("https://cloudresourcemanager.googleapis.com/v3", op);

  log("💳 billing jodla");
  await gapi(`https://cloudbilling.googleapis.com/v1/projects/${projectId}/billingInfo`, "PUT", { billingAccountName: await billingAccount() });

  log("🔌 APIs chalu");
  const en = await gapi(`https://serviceusage.googleapis.com/v1/projects/${projectId}/services:batchEnable`, "POST", { serviceIds: SERVICES });
  await waitOp("https://serviceusage.googleapis.com/v1", en);

  log("🔥 Firebase");
  const fb = await gapi(`https://firebase.googleapis.com/v1beta1/projects/${projectId}:addFirebase`, "POST", {});
  await waitOp("https://firebase.googleapis.com/v1beta1", fb);

  log("🗄 Firestore (asia-south1)");
  const db = await gapi<{ name?: string; error?: unknown }>(`https://firestore.googleapis.com/v1/projects/${projectId}/databases?databaseId=(default)`, "POST", { locationId: "asia-south1", type: "FIRESTORE_NATIVE" }, [409]);
  if (!db.error) await waitOp("https://firestore.googleapis.com/v1", db); // 409 = adhich ahe

  let webConfig: Firebase["webConfig"] = null;
  if (opts.web) {
    log("🌐 Hosting site + web app");
    await gapi(`https://firebasehosting.googleapis.com/v1beta1/projects/${projectId}/sites?siteId=${projectId}`, "POST", {}, [409]);
    const app = await waitOp("https://firebase.googleapis.com/v1beta1", await gapi(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps`, "POST", { displayName: name }));
    const cfg = await gapi<Record<string, string>>(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/webApps/${app?.appId}/config`);
    delete cfg.projectNumber;
    webConfig = cfg;
  }
  let googleServices: Buffer | null = null;
  if (opts.androidId) {
    log(`🤖 Android app ${opts.androidId}`);
    const app = await waitOp(
      "https://firebase.googleapis.com/v1beta1",
      await gapi(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/androidApps`, "POST", { packageName: opts.androidId, displayName: name }),
    );
    const cfg = await gapi<{ configFileContents: string }>(`https://firebase.googleapis.com/v1beta1/projects/${projectId}/androidApps/${app?.appId}/config`);
    googleServices = Buffer.from(cfg.configFileContents, "base64");
  }
  return { projectId, webConfig, googleServices };
}

// ── Navin project ────────────────────────────────────────────────────

export type NewKind = "website" | "webapp" | "mobile" | "webMobile";

export interface NewSpec {
  name: string;
  kind: NewKind;
  idea: string;
}

const KIND_TEXT: Record<NewKind, string> = {
  website: "a website (public pages, fast and SEO friendly; a contact form may save to Firestore)",
  webapp: "a web app (login with Firebase Auth, data in Firestore)",
  mobile: "an Android/iOS Flutter app (Firebase Auth + Firestore)",
  webMobile: "a web app plus a Flutter mobile app sharing the same Firebase project (Auth + Firestore)",
};

export const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/, "");

/** Repo, Firebase, code, keystore — tayar zala ki `config` (pudhe agent pahila kaam karto). */
export async function createNew(spec: NewSpec, log: Log): Promise<ProjectConfig> {
  const slug = slugOf(spec.name);
  if (slug.length < 3) throw new Error("Project che naav kamit kami 3 akshar (a-z, 0-9)");
  const web = spec.kind !== "mobile";
  const mobile = spec.kind === "mobile" || spec.kind === "webMobile";
  const androidId = mobile ? `com.multisarv.${slug.replace(/-/g, "")}` : null;

  // 1. GitHub repo (rikama asel tar toch vaparto).
  const me = (await gh<{ login: string }>("/user")).data.login;
  const github = `${me}/${slug}`;
  const existing = await gh<{ size?: number }>(`/repos/${github}`);
  if (existing.status === 200 && (existing.data.size ?? 0) > 0) throw new Error(`GitHub var ${github} adhich ahe ani rikama nahi — dusre naav dya`);
  if (existing.status === 404) {
    log(`🐙 GitHub repo ${github}`);
    const r = await gh(`/user/repos`, { method: "POST", body: { name: slug, private: true, description: spec.idea.slice(0, 200) } });
    if (r.status >= 300) throw new Error(`GitHub repo banla nahi (${r.status}): ${JSON.stringify(r.data).slice(0, 300)}`);
  }

  // 2. Firebase.
  const fb = await createFirebase(spec.name, slug, { web, androidId }, log);

  // 3. Template varun code.
  const dir = path.join(HOME, "new", slug);
  fs.rmSync(dir, { recursive: true, force: true });
  const parts = [web && "web", mobile && "mobile"].filter(Boolean).join(",");
  log(`🧱 template (${parts})`);
  await run(
    `node ${q(path.join(TEMPLATES, "init.mjs"))} --out ${q(dir)} --name ${q(spec.name.slice(0, 40))} --firebase ${q(fb.projectId)} --parts ${q(parts)}${androidId ? ` --android-id ${q(androidId)}` : ""}`,
    TEMPLATES,
  );
  if (fb.webConfig) {
    fs.writeFileSync(
      path.join(dir, "web/src/lib/firebase-config.ts"),
      `/** Firebase web config (${fb.projectId}) — public values, secret nahi. */\nexport const firebaseConfig = ${JSON.stringify(fb.webConfig, null, 2)} as const;\n`,
    );
  }
  if (fb.googleServices) fs.writeFileSync(path.join(dir, "mobile/android/app/google-services.json"), fb.googleServices);
  fs.appendFileSync(
    path.join(dir, "CLAUDE.md"),
    [
      "",
      "## Ha project",
      "",
      `- Kay: ${spec.name} — ${KIND_TEXT[spec.kind]}.`,
      `- Backend: Firebase project \`${fb.projectId}\` — Auth + Firestore (asia-south1). \`api/\` folder nahi: data Firebase SDK ne`,
      "  (web: `firebase` npm package, config `web/src/lib/firebase-config.ts`; mobile: FlutterFire, `android/app/google-services.json`).",
      "  Firestore rules `firestore.rules` madhe lihaa — fakt login kelele user aplya data la.",
      `- Template madhla \`notes\` udaharan ani \`src/lib/api.ts\` (Express sathi) gharaj nasel tar kadha.`,
      "",
    ].join("\n"),
  );
  fs.appendFileSync(path.join(dir, ".gitignore"), "\n# CEO — Secret Manager madhe\n*.jks\nkey.properties\n.env\n.env.local\n");

  // 4. Android keystore (Play Store upload key) — ekdach banto, Secret Manager madhe.
  const copy: string[] = [];
  if (mobile) {
    log("🔐 Android keystore");
    const pass = randomBytes(18).toString("base64url");
    const jks = "mobile/android/upload-keystore.jks";
    await run(
      `keytool -genkeypair -v -keystore ${q(path.join(dir, jks))} -storetype JKS -keyalg RSA -keysize 2048 -validity 10000 -alias upload -storepass ${q(pass)} -keypass ${q(pass)} -dname ${q(`CN=${spec.name.replace(/[,=]/g, " ")}, O=MultiSarv, C=IN`)}`,
      dir,
    );
    const props = `storePassword=${pass}\nkeyPassword=${pass}\nkeyAlias=upload\nstoreFile=upload-keystore.jks\n`;
    fs.writeFileSync(path.join(dir, "mobile/android/key.properties"), props, { mode: 0o600 });
    await putFileSecret(slug, jks, fs.readFileSync(path.join(dir, jks)));
    await putFileSecret(slug, "mobile/android/key.properties", Buffer.from(props));
    copy.push(jks, "mobile/android/key.properties");
  }

  // 5. Pahila commit → main.
  log(`⬆ ${github} main`);
  await run(
    `git init -q -b main && git add -A && git -c user.name='Sarvi' -c user.email='293047400+multisarv14@users.noreply.github.com' commit -qm ${q(`ceo: ${spec.name} — suruvat (template)`)} && git remote add origin ${q(`https://github.com/${github}.git`)} && git push -u origin main`,
    dir,
  );

  return {
    id: slug,
    name: spec.name,
    github,
    branch: "main",
    type: web && mobile ? "webMobile" : web ? "web" : "mobile",
    context: `${spec.name} — ${spec.idea}`.slice(0, 1200),
    keywords: [...new Set([spec.name.toLowerCase(), slug])],
    link: web ? ["web/node_modules"] : [],
    copy,
    setup: mobile ? ["cd mobile && flutter pub get"] : [],
    checks: [
      ...(web ? ["cd web && npm run typecheck", "cd web && npm test", "cd web && npm run build"] : []),
      ...(mobile ? ["cd mobile && flutter analyze --no-fatal-infos --no-fatal-warnings"] : []),
    ],
    ...(web && { web: { firebaseProject: fb.projectId } }),
    ...(mobile && { mobile: { dir: "mobile" } }),
    deploy: [{ when: "firestore.", run: `firebase deploy --only firestore --project ${fb.projectId}` }],
  };
}

/** Pahilya kaamasathi agent la command. */
export const firstCommand = (spec: NewSpec) =>
  [
    `Build the first version of "${spec.name}": ${KIND_TEXT[spec.kind]}.`,
    `What it should do (from the CEO): ${spec.idea}`,
    "The repo was just created from the CEO template — read CLAUDE.md first. Replace the template example with the real product,",
    "keep it small but working end to end, and make every check pass.",
  ].join("\n");

// ── Juna repo jodne ──────────────────────────────────────────────────

const CONFIG_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Product name for humans" },
    type: { type: "string", enum: ["web", "mobile", "webMobile", "backend"] },
    context: { type: "string", description: "3-5 sentences: what the product does, stack, folders, Firebase project, anything risky (e.g. main auto-deploys)" },
    keywords: { type: "array", items: { type: "string" }, maxItems: 8 },
    link: { type: "array", items: { type: "string" }, description: "node_modules folders needed, e.g. node_modules, server/node_modules" },
    copy: { type: "array", items: { type: "string" }, description: "git-ignored files the build needs (.env, .env.local, key.properties, *.jks) — repo-relative paths" },
    setup: { type: "array", items: { type: "string" }, description: "one-time commands after install, e.g. flutter pub get, npx prisma generate" },
    checks: { type: "array", items: { type: "string" }, description: "fast commands that must pass: typecheck / lint / analyze, and the web build (it produces the hosting folder)" },
    firebaseProject: { type: ["string", "null"], description: "Firebase project for web hosting preview, from the list given; null if no web hosting" },
    hostingOnly: { type: ["string", "null"], description: "firebase.json hosting target if hosting is an array with targets, else null" },
    hostingPublic: { type: ["string", "null"], description: "build output folder (e.g. dist) ONLY when the repo has no firebase.json, else null" },
    mobileDir: { type: ["string", "null"], description: "folder with pubspec.yaml, '.' for repo root; null if no Flutter app" },
    deploy: {
      type: "array",
      items: { type: "object", properties: { when: { type: "string" }, run: { type: "string" } }, required: ["when", "run"] },
      description: "backend deploys after merge: when = path prefix (e.g. functions/), run = firebase deploy command with --project",
    },
  },
  required: ["name", "type", "context", "keywords", "link", "copy", "setup", "checks", "firebaseProject", "hostingOnly", "hostingPublic", "mobileDir", "deploy"],
};

type Found = Omit<ProjectConfig, "id" | "github" | "branch" | "web" | "mobile"> & {
  firebaseProject: string | null;
  hostingOnly: string | null;
  hostingPublic: string | null;
  mobileDir: string | null;
};

export async function addExisting(github: string, branch: string | null, taken: Set<string>, log: Log): Promise<ProjectConfig> {
  const repo = await gh<{ default_branch: string; size: number; full_name: string }>(`/repos/${github}`);
  if (repo.status !== 200) throw new Error(`GitHub repo ${github} sapadla nahi / access nahi (${repo.status})`);
  if (!repo.data.size) throw new Error(`${github} rikama ahe — "Navin project" vapra`);
  const br = branch || repo.data.default_branch;
  let id = slugOf(github.split("/")[1]);
  for (let i = 2; taken.has(id); i++) id = `${slugOf(github.split("/")[1]).slice(0, 20)}-${i}`;

  const tmp: Project = { id, name: id, github: repo.data.full_name, branch: br, type: "web", context: "", remotes: ["origin"], root: path.join(HOME, "repos", id) };
  await ensureRepo(tmp, log);
  log("🔎 agent repo vachat ahe");
  const prompt = [
    `You are registering the git repository in the current directory (GitHub ${repo.data.full_name}, branch ${br}) with a CEO coding agent.`,
    "Read README / CLAUDE.md, package.json files, pubspec.yaml, firebase.json, .firebaserc, .gitignore, .env.example and build files.",
    "Then describe how the agent should install, check, preview and deploy it. Only use commands that exist in the repo's scripts.",
    "Checks must not need secrets or a running database. For web apps include the build so the hosting folder exists.",
    `Firebase projects the agent can access: ${(await firebaseProjects()).join(", ")}. Pick from these only (match .firebaserc / docs); null if none fits.`,
    "Answer in the JSON schema.",
  ].join("\n");
  const f = await askJson<Found>(prompt, CONFIG_SCHEMA, tmp.root, { read: true });
  if (!f) throw new Error("Agent la repo chi setting kadhta ali nahi");
  const clean = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 12) : []);
  return {
    id,
    name: f.name?.slice(0, 60) || repo.data.full_name.split("/")[1],
    github: repo.data.full_name,
    branch: br,
    type: (["web", "mobile", "webMobile", "backend"] as ProjectType[]).includes(f.type) ? f.type : "web",
    context: String(f.context ?? "").slice(0, 1500),
    keywords: clean(f.keywords),
    link: clean(f.link),
    copy: clean(f.copy),
    setup: clean(f.setup),
    checks: clean(f.checks),
    ...(f.firebaseProject && { web: { firebaseProject: f.firebaseProject, ...(f.hostingOnly && { only: f.hostingOnly }), ...(f.hostingPublic && { public: f.hostingPublic }) } }),
    ...(f.mobileDir && { mobile: { dir: f.mobileDir } }),
    deploy: Array.isArray(f.deploy) ? f.deploy.filter((d) => d?.when && d?.run).slice(0, 8) : [],
  };
}

/** Panel la sangayla — konti files Secret Manager madhe nahit. */
export async function missingFiles(c: ProjectConfig): Promise<string[]> {
  const out: string[] = [];
  for (const rel of c.copy ?? []) {
    const r = await gapi(`https://secretmanager.googleapis.com/v1/projects/${process.env.CORE_PROJECT_ID || "multisarv-core"}/secrets/${fileSecret(c.id, rel)}`, "GET", undefined, [404]).catch(() => null);
    if (!r || (r as { error?: unknown }).error) out.push(rel);
  }
  return out;
}
