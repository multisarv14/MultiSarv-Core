/**
 * CEO runner — ekach task chalavto ani band hoto. GitHub Actions (`.github/workflows/ceo-task.yml`) core function
 * kadun pratyek command / action la suru hoto: `CEO_TASK_ID=<id> npm start` (Mac var debug sathi pan hech).
 *
 *   command → project olkha → `ceo/<task>` branch → agent badal → checks → preview (link / APK)
 *   "Deploy" → production branch pull + merge → checks → push → backend deploy
 *   "Web live" / "APK" → production code varun hosting deploy / release APK
 *   "Project joda" → GitHub repo vachun setting · "Navin project" → repo + Firebase + code → pahila preview
 *
 * Pratyek kaamanantar agent tumchya feedback madhun niyam shikto (`lessons.ts`).
 */
import { randomUUID } from "node:crypto";

import type { DocumentReference } from "firebase-admin/firestore";

import { attachFiles, type CeoFile } from "./attachments.ts";
import { claudeLabel } from "./auth.ts";
import { addExisting, createNew, firstCommand, missingFiles, type NewSpec } from "./bootstrap.ts";
import { runAgent, type AgentResult } from "./claude.ts";
import { db, now, TASK_ID } from "./firebase.ts";
import { branchOf, commitAll, changedFiles, diffStat, dropTask, mergeBase, pushAll, releaseWorktree, saveTaskBranch, taskWorktree } from "./git.ts";
import { learn, lessonsFor, lessonsPrompt } from "./lessons.ts";
import { loadProject, loadProjects, saveProject, type Project } from "./projects.ts";
import { buildApk, deployBackend, runChecks, webLive, webPreview } from "./release.ts";
import { matchProject } from "./router.ts";
import { restoreSession, saveSession } from "./sessions.ts";
import { run, sh } from "./sh.ts";

type Action = "pick" | "changes" | "approve" | "reject" | "apk" | "live";

interface Task {
  command: string;
  /** `command` (default) · `addProject` (juna GitHub repo) · `newProject`. */
  kind?: "command" | "addProject" | "newProject";
  /** addProject: `{ github, branch }` · newProject: `NewSpec`. */
  spec?: Record<string, unknown>;
  projectId: string | null;
  status: string;
  pending: { action: Action; text: string | null; projectId: string | null; files?: CeoFile[] } | null;
  /** Pahilya command sobat jodleli files. */
  files?: CeoFile[];
  sessionId?: string;
  cost?: number;
  /** Merge zala pan web ajun live nahi / production APK ajun banla nahi. */
  webPending?: boolean;
  apkPending?: boolean;
}

if (!TASK_ID) {
  console.error("✘ CEO_TASK_ID nahi — runner ekach task chalavto: CEO_TASK_ID=<ceoTasks id> npm start");
  process.exit(1);
}
console.log(`🤖 Claude: ${await claudeLabel()} · task ${TASK_ID}`);
const projects = await loadProjects();
const byId = new Map(projects.map((p) => [p.id, p]));

class Ctx {
  private lines: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  readonly ref: DocumentReference;
  readonly task: Task;

  constructor(ref: DocumentReference, task: Task) {
    this.ref = ref;
    this.task = task;
  }

  get id() {
    return this.ref.id;
  }

  set(fields: Record<string, unknown>) {
    return this.ref.update({ ...fields, updatedAt: now() });
  }

  say(role: "ceo" | "system", text: string, extra: Record<string, unknown> = {}) {
    return this.ref.collection("events").add({ role, text, ...extra, at: now() });
  }

  /** Chalu kaam — shevatchya 6 oli, 3 second la ekda Firestore. */
  log = (line: string) => {
    console.log(`  [${this.id}] ${line}`);
    this.lines = [...this.lines, line].slice(-6);
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.ref.update({ progress: this.lines.join("\n") }).catch(() => {});
    }, 3000);
  };

  stopLog() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  project(): Project {
    const p = this.task.projectId ? byId.get(this.task.projectId) : undefined;
    if (!p) throw new Error(`Project "${this.task.projectId}" sapadla nahi (ceoProjects)`);
    return p;
  }
}

async function handle(ref: DocumentReference) {
  const task = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists || s.data()?.needsRunner !== true) return null;
    tx.update(ref, { needsRunner: false });
    return s.data() as Task;
  });
  if (!task) return;
  const ctx = new Ctx(ref, task);
  console.log(`▶ ${ref.id} ${task.pending?.action ?? task.kind ?? "command"} (${task.projectId ?? "?"})`);
  try {
    await dispatch(ctx);
  } catch (err) {
    console.error(err);
    ctx.stopLog();
    const releasing = ctx.task.pending?.action === "apk" || ctx.task.pending?.action === "live";
    await ctx.set({ status: releasing ? "deployed" : "failed", progress: null, pending: null });
    await ctx.say("system", `✘ ${err instanceof Error ? err.message : String(err)}`.slice(0, 4000), { error: true });
  } finally {
    ctx.stopLog();
  }
}

async function dispatch(ctx: Ctx) {
  const { task } = ctx;
  const action = task.pending?.action;
  if (!action) {
    if (task.kind === "addProject") return addProject(ctx);
    if (task.kind === "newProject") return newProject(ctx);
    if (!task.projectId && !(await route(ctx))) return;
    return work(ctx, task.command, task.files);
  }
  switch (action) {
    case "pick":
      return work(ctx, task.command, task.files);
    case "changes":
      // Durusti = shiknyachi sandhi: niyam adhi save, mag tyach niyamansobat kaam.
      await study(ctx, "changes");
      return work(ctx, task.pending!.text ?? "", task.pending!.files);
    case "approve":
      return approve(ctx);
    case "reject":
      return reject(ctx);
    case "apk":
      return apk(ctx);
    case "live":
      return live(ctx);
  }
}

// ── Project olkha ─────────────────────────────────────────────────────

async function recent(excludeId?: string) {
  const snap = await db.collection("ceoTasks").orderBy("createdAt", "desc").limit(30).get();
  return snap.docs
    .filter((d) => d.id !== excludeId && d.data().projectId)
    .map((d) => ({ projectId: d.data().projectId as string, command: d.data().command as string, status: d.data().status as string }));
}

/** true = project milala (task.projectId set). */
async function route(ctx: Ctx): Promise<boolean> {
  ctx.log("🧭 project olkhat ahe…");
  const m = await matchProject(ctx.task.command, projects, await recent(ctx.id));
  if (!m.projectId) {
    await ctx.set({ status: "needsProject", match: m, progress: null });
    await ctx.say("ceo", `Ha command konta project cha he nakki nahi (${m.reason}). Project nivda.`);
    return false;
  }
  ctx.task.projectId = m.projectId;
  await ctx.set({ projectId: m.projectId, match: m });
  await ctx.say("system", `Project: ${byId.get(m.projectId)!.name} — ${m.reason}`);
  return true;
}

// ── Kaam (agent) → checks → commit → preview ─────────────────────────

/** Shikne kadhich kaam thambvat nahi. */
async function study(ctx: Ctx, outcome: "changes" | "approved" | "rejected") {
  ctx.log("🧠 feedback madhun shikat ahe");
  await learn(ctx.ref, ctx.task.projectId, outcome, process.cwd()).catch((e) => console.error("learn", e));
}

/** Agent la project cha context — kontya project madhe, kashasathi, alikade kay kela, shiklele niyam. */
function systemPrompt(p: Project, history: { projectId: string; command: string; status: string }[], lessons: string) {
  const mine = history.filter((h) => h.projectId === p.id).slice(0, 8);
  return [
    `You are Sarvi, the Multisarv "CEO" coding agent (the CEO's AI assistant; when asked who you are, introduce yourself as Sarvi). This task belongs ONLY to this project:`,
    `Project: ${p.name} (id ${p.id}, ${p.type}); working tree is a fresh branch off ${p.branch}.`,
    `Context: ${p.context}`,
    mine.length ? `Recent CEO work on this project (newest first):\n${mine.map((h) => `- [${h.status}] ${h.command.slice(0, 200)}`).join("\n")}` : "",
    "Rules:",
    "- Work only inside this repository. Do not touch other projects or folders outside it.",
    "- Follow the repo's conventions (CLAUDE.md / README / surrounding code: naming, comments, i18n, file layout).",
    "- Never run git commit / push / merge or any deploy — the runner does that after the CEO approves.",
    p.checks?.length ? `- When done, run these checks and fix failures: ${p.checks.join(" ; ")}` : "",
    "- If the command is ambiguous, choose the safest reasonable interpretation and say so.",
    "- Finish with a short summary in the same language as the command: what changed, which files, and how to test it.",
    lessons,
  ]
    .filter(Boolean)
    .join("\n");
}

async function agent(ctx: Ctx, p: Project, dir: string, prompt: string): Promise<AgentResult> {
  const system = systemPrompt(p, await recent(ctx.id), lessonsPrompt(await lessonsFor(p.id)));
  ctx.log(`🤖 ${await claudeLabel()}`);
  const had = ctx.task.sessionId;
  // Cloud: session adhichya job ne Storage var thevla — parat ghya. Nasel tar navin session, mool command sobat.
  const resume = !!had && (await restoreSession(ctx.id, had));
  const sessionId = resume ? had! : randomUUID();
  const input = had && !resume ? `Original command: ${ctx.task.command}\n\n(The branch already contains earlier work for it.)\n\nNow: ${prompt}` : prompt;
  if (!resume) {
    ctx.task.sessionId = sessionId;
    await ctx.set({ sessionId });
  }
  let res = await runAgent({ cwd: dir, prompt: input, system, sessionId, resume, onProgress: ctx.log });
  if (!res.ok && resume && !res.text) {
    // Juna session ya Mac var nahi — navin session, mool command sobat.
    const fresh = randomUUID();
    ctx.task.sessionId = fresh;
    await ctx.set({ sessionId: fresh });
    res = await runAgent({
      cwd: dir,
      prompt: `Original command: ${ctx.task.command}\n\n(The branch already contains earlier work for it.)\n\nNow: ${prompt}`,
      system,
      sessionId: fresh,
      resume: false,
      onProgress: ctx.log,
    });
  }
  await saveSession(ctx.id, ctx.task.sessionId!).catch((e) => ctx.log(`⚠ session save: ${e.message}`));
  await ctx.set({ cost: (ctx.task.cost = (ctx.task.cost ?? 0) + res.cost) });
  if (!res.ok) throw new Error(`Agent atakla: ${res.text || "uttar nahi"}`);
  return res;
}

async function work(ctx: Ctx, instruction: string, attachments?: CeoFile[]) {
  const p = ctx.project();
  await ctx.set({ status: "working", pending: null, progress: null, previewUrl: null, apkUrl: null });
  const dir = await taskWorktree(p, ctx.id, ctx.log);
  const attached = await attachFiles(dir, attachments, ctx.log);
  let res = await agent(ctx, p, dir, instruction + attached);

  let failed = await runChecks(p, dir, ctx.log);
  for (let i = 0; failed && i < 2; i++) {
    ctx.log("🔁 checks fail — agent sodvat ahe");
    res = await agent(ctx, p, dir, `The checks failed. Fix the cause (do not disable checks):\n\n${failed}`);
    failed = await runChecks(p, dir, ctx.log);
  }
  if (failed) throw new Error(`Checks pass zale nahit:\n${failed}`);

  await commitAll(dir, `ceo: ${instruction.replace(/\s+/g, " ").slice(0, 72)}`);
  await saveTaskBranch(p, dir, ctx.id);
  const stat = (await diffStat(p, dir)).trim();
  if (!stat) {
    await ctx.set({ status: "failed", progress: null });
    await ctx.say("ceo", `${res.text}\n\n(Code madhe kahich badal nahit.)`);
    return;
  }

  const files = await changedFiles(p, dir);
  const inMobile = (f: string) => !!p.mobile && (p.mobile.dir === "." || f.startsWith(`${p.mobile.dir}/`));
  let previewUrl: string | null = null;
  let apkUrl: string | null = null;
  const notes: string[] = [];
  if (p.web && files.some((f) => !inMobile(f))) {
    previewUrl = await webPreview(p, dir, ctx.id, ctx.log).catch((e) => (notes.push(`Web preview fail: ${e.message}`), null));
  }
  if (p.mobile && files.some(inMobile)) {
    apkUrl = await buildApk(p, dir, ctx.id, "preview", ctx.log).catch((e) => (notes.push(`Preview APK fail: ${e.message}`), null));
  }

  ctx.stopLog();
  await ctx.set({ status: "preview", progress: null, previewUrl, apkUrl, branch: branchOf(ctx.id) });
  await ctx.say("ceo", [res.text, "```\n" + stat + "\n```", ...notes.map((n) => `⚠ ${n.slice(0, 1500)}`)].join("\n\n"));
}

// ── Approve → merge → checks → push → deploy ─────────────────────────

async function approve(ctx: Ctx) {
  const p = ctx.project();
  await ctx.set({ status: "deploying", pending: null, progress: null });
  const dir = await taskWorktree(p, ctx.id, ctx.log);

  ctx.log(`⤵ ${p.remotes[0]}/${p.branch} pull + merge`);
  const conflicts = await mergeBase(p, dir);
  if (conflicts.length) {
    ctx.log(`⚠ conflict: ${conflicts.join(", ")}`);
    await agent(ctx, p, dir, `Merging the latest ${p.branch} produced conflicts in: ${conflicts.join(", ")}. Resolve them keeping both sides' intent, remove all conflict markers. Do not commit.`);
    const left = await sh(`git grep -l -e '^<<<<<<< ' -e '^>>>>>>> ' -- ${conflicts.map((f) => `'${f}'`).join(" ")}`, dir);
    if (left.code === 0) throw new Error(`Conflict sutle nahit: ${left.out.trim()}`);
    await commitAll(dir, `ceo: merge ${p.branch}`);
    await saveTaskBranch(p, dir, ctx.id);
  }

  const failed = await runChecks(p, dir, ctx.log);
  if (failed) throw new Error(`Merge nantar checks fail — deploy kela nahi:\n${failed}`);

  const files = await changedFiles(p, dir);
  ctx.log(`⬆ push ${p.remotes.join(", ")} → ${p.branch}`);
  await pushAll(p, dir);
  const ran = await deployBackend(p, dir, files, ctx.log);
  // Fakt web / mobile files badallya tar "Web live" / "APK" dakhvaycha — backend-only badal (deploy[].when) nahi.
  const inMobile = (f: string) => !!p.mobile && (p.mobile.dir === "." || f.startsWith(`${p.mobile.dir}/`));
  const isBackend = (f: string) => (p.deploy ?? []).some((d) => f.startsWith(d.when));
  const webPending = ctx.task.webPending === true || (!!p.web && files.some((f) => !inMobile(f) && !isBackend(f)));
  const apkPending = ctx.task.apkPending === true || (!!p.mobile && files.some(inMobile));
  const head = (await run("git rev-parse --short HEAD", dir)).trim();

  ctx.stopLog();
  await ctx.set({ status: "deployed", progress: null, deployedCommit: head, deployedAt: now(), webPending, apkPending });
  await ctx.say(
    "ceo",
    [
      `✔ ${p.branch} var merge + push (${head}).`,
      ran.length ? `Deploy:\n${ran.map((r) => `• ${r}`).join("\n")}` : "Backend madhe deploy karaycha badal navhta.",
      [p.web && "Web live karaycha asel tar \"Web live\"", p.mobile && "production APK sathi \"APK\""].filter(Boolean).join(", ") || "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
  await study(ctx, "approved");
}

async function reject(ctx: Ctx) {
  const p = ctx.task.projectId ? byId.get(ctx.task.projectId) : undefined;
  if (p) await dropTask(p, ctx.id);
  await ctx.set({ status: "rejected", pending: null, progress: null });
  await ctx.say("system", "Radd kela — branch ani badal kadhle.");
  await study(ctx, "rejected");
}

// ── Projects jodne / banvne ──────────────────────────────────────────

async function addProject(ctx: Ctx) {
  const spec = ctx.task.spec ?? {};
  await ctx.set({ status: "working", progress: null });
  const c = await addExisting(String(spec.github ?? ""), typeof spec.branch === "string" && spec.branch ? spec.branch : null, new Set(byId.keys()), ctx.log);
  await saveProject(c);
  const missing = await missingFiles(c);
  ctx.stopLog();
  await ctx.set({ status: "done", progress: null, projectId: c.id });
  await ctx.say(
    "ceo",
    [
      `✔ ${c.name} jodla (${c.github}, branch ${c.branch}).`,
      c.context,
      "```\n" +
        [
          `prakar: ${c.type}`,
          c.web && `web preview: Firebase ${c.web.firebaseProject}${c.web.only ? ` (${c.web.only})` : ""}`,
          c.mobile && `mobile: ${c.mobile.dir} (APK)`,
          c.checks?.length && `checks: ${c.checks.join(" ; ")}`,
          c.deploy?.length && `deploy: ${c.deploy.map((d) => `${d.when} → ${d.run}`).join(" ; ")}`,
        ]
          .filter(Boolean)
          .join("\n") +
        "\n```",
      missing.length ? `⚠ Ya files Secret Manager madhe nahit (build la lagtil): ${missing.join(", ")} — \`npm run upload-file\` ne taka.` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
}

async function newProject(ctx: Ctx) {
  const spec = ctx.task.spec as unknown as NewSpec;
  await ctx.set({ status: "working", progress: null });
  const c = await createNew(spec, ctx.log);
  await saveProject(c);
  byId.set(c.id, (await loadProject(c.id))!);
  ctx.task.projectId = c.id;
  await ctx.set({ projectId: c.id });
  await ctx.say("system", `✔ Tayar: GitHub ${c.github} · Firebase ${c.web?.firebaseProject ?? c.deploy?.[0]?.run.split("--project ")[1] ?? ""}${c.mobile ? " · Android keystore Secret Manager madhe" : ""}. Aata pahila version banvtoy…`);
  await work(ctx, firstCommand(spec));
}

// ── Release (production branch varun) ────────────────────────────────

async function apk(ctx: Ctx) {
  const p = ctx.project();
  if (!p.mobile) throw new Error(`${p.name} mobile app nahi`);
  await ctx.set({ status: "releasing", pending: null, progress: null });
  const dir = await releaseWorktree(p, ctx.log);
  const url = await buildApk(p, dir, ctx.id, "release", ctx.log);
  ctx.stopLog();
  await ctx.set({ status: "deployed", progress: null, apkUrl: url, apkAt: now(), apkPending: false });
  await ctx.say("ceo", `📦 Production APK tayar (${p.branch}).`, { link: url });
}

async function live(ctx: Ctx) {
  const p = ctx.project();
  if (!p.web) throw new Error(`${p.name} sathi web hosting configure nahi`);
  await ctx.set({ status: "releasing", pending: null, progress: null });
  const dir = await releaseWorktree(p, ctx.log);
  await webLive(p, dir, ctx.log);
  ctx.stopLog();
  await ctx.set({ status: "deployed", progress: null, liveAt: now(), webPending: false });
  await ctx.say("ceo", `🌍 ${p.name} live zala (${p.branch}).`);
}

// ── Cloud job — ekach task, mag band ──────────────────────────────────

await handle(db.collection("ceoTasks").doc(TASK_ID));
process.exit(0);
