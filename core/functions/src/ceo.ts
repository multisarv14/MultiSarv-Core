/**
 * CEO agent — super admin command deto, runner (`ceo-runner/`) GitHub Actions madhe kaam karto
 * (`.github/workflows/ceo-task.yml`, pratyek command / action la ek job). Claude fakt API key ne.
 *
 * `ceoTasks/{id}` = ek command (kinva "project joda" / "navin project"); `events` = sambhashan (tumhi / CEO / system).
 * Merge / push / deploy nehmi `approve` nantarch — runner swatahun karat nahi.
 * `ceoProjects/{id}/lessons` ani `ceoLessons` = agent ne feedback madhun shiklele niyam.
 */
import { logger } from "firebase-functions";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { getStorage } from "firebase-admin/storage";

import { moveInQueue } from "./deployQueue.js";
import { isPlainQuestion } from "./discuss.js";
import { githubHeaders } from "./githubToken.js";
import { sendDueReminders } from "./discussSchedule.js";
import { runCheckins } from "./sarviCheckins.js";
import { startDailyTest } from "./sarviDailyTest.js";
import { pushTo } from "./push.js";
import { brandName, callable, db, fail, FieldValue, isMaster, now, projectAllowed, requireMaster, requireSarvi, str } from "./shared.js";
import { questionOpen } from "./ticketHold.js";

export type CeoStatus =
  | "routing"
  | "needsProject"
  | "working"
  | "preview"
  /** CEO approved it after UAT — waits for the project's "Deploy approved" button. Nothing is merged yet. */
  | "approved"
  | "deploying"
  | "deployed"
  | "releasing"
  | "rejected"
  | "failed"
  /** Claude usage limit reached — the runner restarts the task by itself after `limitResetAt` (never deploys). */
  | "waitingLimit"
  /** DEV-000260: Sarvi asked a question mid-work (`askCeo`) and waits; the answer ("changes") resumes the same session + branch. */
  | "waitingYou"
  /** Project jodla (kaam nahi). */
  | "done";

export type Action = "pick" | "changes" | "approve" | "retryDeploy" | "deployApproved" | "reject" | "apk" | "live" | "cancel" | "retryNow" | "discardFile" | "stop";

/** Actions that approve Sarvi's work or release it (DEV-000231). */
const MASTER_ACTIONS: Action[] = ["approve", "deployApproved", "retryDeploy", "apk", "live"];

/** Model aliases and effort levels the panel may pick (same lists as `ceo-runner/src/claude.ts`; `claude --help` shows the aliases). */
export const CEO_MODELS = ["sonnet", "opus", "fable"] as const;
export const CEO_EFFORTS = ["low", "medium", "high"] as const;
/** Anything not on the list (or empty = "Default") is stored as null → the runner uses Claude Code's own default. */
const choice = <T extends string>(v: unknown, list: readonly T[]): T | null => (list.includes(v as T) ? (v as T) : null);

/** Konti action kontya status madhun chalte (runner pan hech tapasto). */
export const ALLOWED: Record<Action, CeoStatus[]> = {
  pick: ["needsProject"],
  /** `done` — Sarvi replied without code changes; a follow-up continues the same task (same branch / session). */
  changes: ["preview", "approved", "failed", "deployed", "done", "waitingYou"],
  /** Approve only marks the task "approved". The merge happens in the project batch (`deployApproved`). */
  approve: ["preview", "failed"],
  /** Hold after a failed "Deploy approved" → back to approved. No Claude, no merge (see `retryDeployTask`). */
  retryDeploy: ["failed"],
  /** Project batch: merge every approved task, check once, push once. Started by `ceoDeployApproved` only. */
  deployApproved: ["approved"],
  reject: ["needsProject", "preview", "approved", "failed", "waitingYou"],
  apk: ["deployed"],
  live: ["deployed"],
  cancel: ["waitingLimit"],
  /** "Try now": do not wait for the reset time — re-check the limit by resuming at once. */
  retryNow: ["waitingLimit"],
  /** Stop button — only while the agent is working on a normal command. */
  stop: ["routing", "working"],
  /** Review: put one changed file back to production's version. */
  discardFile: ["preview"],
};

/**
 * DEV-000223: the GitHub token is NOT a Firebase secret binding (that pins a version at deploy time). It is read at
 * runtime from Secret Manager `versions/latest` (`githubToken.ts`), saved in Settings > Integrations > GitHub.
 */
const WORKFLOW_REPO = process.env.CEO_WORKFLOW_REPO ?? "multisarv14/MultiSarv-Core";
const WORKFLOW_REF = process.env.CEO_WORKFLOW_REF ?? "main";

/** Claude API key nasel tar job suru karun upyog nahi. */
export async function requireKey() {
  if ((await db.collection("ceoSettings").doc("claude").get()).get("hasKey") !== true) fail("failed-precondition", "ceoKeyMissing");
}

const github = async (path: string) =>
  fetch(`https://api.github.com${path}`, { headers: await githubHeaders(), signal: AbortSignal.timeout(15_000) });

/** GitHub Actions job suru. Jamla nahi tar task "failed" + karan — command ranget atkun rahat nahi. */
export async function dispatchCloud(taskId: string, fresh: boolean) {
  const ref = db.collection("ceoTasks").doc(taskId);
  const res = await fetch(`https://api.github.com/repos/${WORKFLOW_REPO}/actions/workflows/ceo-task.yml/dispatches`, {
    method: "POST",
    headers: await githubHeaders(),
    body: JSON.stringify({ ref: WORKFLOW_REF, inputs: { task_id: taskId } }),
    signal: AbortSignal.timeout(15_000),
  }).catch((err) => {
    console.error("ceo dispatch", err);
    return null;
  });
  if (res?.ok) {
    await ref.update({ cloudAt: now() });
    return;
  }
  const detail = res ? `${res.status} ${(await res.text()).slice(0, 300)}` : "network";
  console.error("ceo dispatch", detail);
  // Navin command → failed; action (approve / apk…) → adhicha status tasach, punha prayatna karta yeto.
  await ref.update({ ...(fresh && { status: "failed" }), needsRunner: false, pending: null, progress: null, updatedAt: now() });
  await ref.collection("events").add({ role: "system", text: `✘ Cloud job suru zala nahi (GitHub: ${detail.slice(0, 200)})`, error: true, at: now() });
  fail("unavailable", "ceoCloudDispatch");
}

/**
 * DEV-000178 — Claude usage reading (`ceoSettings/usage`). Root cause of the stale 99%: it was written ONLY by the
 * runner while a task ran (`saveUsage` in ceo-runner/src/claude.ts). With no task running nothing wrote it, and after a
 * limit reset nothing replaced the old numbers. Now a probe job (`.github/workflows/ceo-usage.yml`) refreshes it:
 * by the scheduler below, and on demand from the Refresh button.
 */
const USAGE_STALE_MS = 25 * 60_000;
/**
 * DEV-000265 (GitHub minutes): each probe is a GitHub Actions job (at least one billed minute). A low reading is read
 * again only every 3 hours (running tasks refresh it too); a high one (70% or more) still every 25 minutes, so the
 * 95% start check always has a fresh number.
 */
const USAGE_LOW_STALE_MS = 3 * 60 * 60_000;
const USAGE_HIGH_PCT = 70;
const USAGE_PROBE_GRACE_MS = 5 * 60_000;

async function dispatchUsageProbe(limitProbe = false): Promise<boolean> {
  const res = await fetch(`https://api.github.com/repos/${WORKFLOW_REPO}/actions/workflows/ceo-usage.yml/dispatches`, {
    method: "POST",
    headers: await githubHeaders(),
    body: JSON.stringify({ ref: WORKFLOW_REF, inputs: { limit_probe: limitProbe ? "true" : "false" } }),
    signal: AbortSignal.timeout(15_000),
  }).catch((err) => {
    console.error("ceo usage dispatch", err);
    return null;
  });
  return !!res?.ok;
}

/** Start one probe unless one was started in the last 5 minutes. Returns false when the job could not be started. */
async function startUsageProbe(): Promise<boolean> {
  const ref = db.collection("ceoSettings").doc("usage");
  const busy = await db.runTransaction(async (tx) => {
    const d = await tx.get(ref);
    const at = (d.get("refreshRequestedAt")?.toMillis?.() as number | undefined) ?? 0;
    if (d.get("refreshing") === true && Date.now() - at < USAGE_PROBE_GRACE_MS) return true;
    tx.set(ref, { refreshing: true, refreshRequestedAt: now(), probeError: null }, { merge: true });
    return false;
  });
  if (busy) return true;
  const ok = await dispatchUsageProbe();
  if (!ok) await ref.set({ refreshing: false, probeAt: now(), probeError: "The usage job could not be started (GitHub dispatch failed)." }, { merge: true });
  return ok;
}

/** Refresh button (web + mobile): fetch the current Claude reading now. */
export const ceoUsageRefresh = callable(async (req) => {
  await requireSarvi(req);
  await requireKey();
  if (!(await startUsageProbe())) fail("unavailable", "ceoCloudDispatch");
  return { started: true };
});

/**
 * Regular refresh: checked every 15 minutes; a probe starts only when a window reset after it was read, or the reading
 * is older than 25 min while a window is at 70% or more, or older than 3 hours otherwise (DEV-000265: fewer minutes).
 */
export const ceoUsageTick = onSchedule({ schedule: "every 15 minutes", region: "asia-south1", timeoutSeconds: 60 }, async () => {
  if ((await db.collection("ceoSettings").doc("claude").get()).get("hasKey") !== true) return;
  const d = await db.collection("ceoSettings").doc("usage").get();
  const updated = (d.get("updatedAt")?.toMillis?.() as number | undefined) ?? 0;
  // A probe ran a moment ago (even if it got nothing) — do not start another one every tick.
  const probeAt = (d.get("probeAt")?.toMillis?.() as number | undefined) ?? 0;
  if (Date.now() - probeAt < 14 * 60_000) return;
  // Final run (2 Jan): the last probe got no number (the usage endpoint answers 403 for this key and the stream sends
  // numbers only near the limit). Probing again every 15 minutes gets the same answer and burns ~96 GitHub Actions
  // runs a day, so after such a probe wait the normal 3 hours (the Refresh button still reads at once).
  if (d.get("probeError") && Date.now() - probeAt < USAGE_LOW_STALE_MS) return;
  const passed = ["fiveHour", "sevenDay"].some((k) => {
    const r = (d.get(`${k}.resetsAt`)?.toMillis?.() as number | undefined) ?? 0;
    return r > 0 && r < Date.now(); // a finished window is still shown — read again
  });
  const high = ["fiveHour", "sevenDay"].some((k) => {
    const u = d.get(`${k}.utilization`);
    return typeof u === "number" && Math.round(u * 100) >= USAGE_HIGH_PCT;
  });
  if (Date.now() - updated > (high ? USAGE_STALE_MS : USAGE_LOW_STALE_MS) || passed) await startUsageProbe();
});

/**
 * DEV-000206 (6): a task stays "Deploying now" when its cloud job died without cleaning up (timeout, machine loss). The
 * runner writes to every task of the queue before each ticket, so one that has not been touched for 90 min belongs to
 * no running deploy: it returns to "approved" (keeps its place, press Deploy approved again) and the label goes away.
 */
export const ceoStaleDeploying = onSchedule({ schedule: "every 30 minutes", region: "asia-south1", timeoutSeconds: 120 }, async () => {
  const snap = await db.collection("ceoTasks").where("status", "==", "deploying").limit(100).get();
  for (const d of snap.docs) {
    const touched = (d.get("updatedAt")?.toMillis?.() as number | undefined) ?? 0;
    if (Date.now() - touched < 90 * 60_000) continue;
    await d.ref.update({ status: "approved", pending: null, needsRunner: false, progress: null, deployCurrent: FieldValue.delete(), updatedAt: now() });
    await d.ref.collection("events").add({ role: "system", text: "The deploy job stopped without finishing (no sign of life for 90 minutes), so this ticket is back in the deploy queue. Check the merge on production before pressing \"Deploy approved\" again: the job may have stopped after the push.", error: true, at: now() });
  }
});

const projectId = (v: unknown) =>
  typeof v === "string" && /^[a-z0-9-]{2,40}$/.test(v) ? v : fail("invalid-argument", "ceoBadProject");

/** Project Access key of a Sarvi project: the ticket / core project it maps to (`ticketProjectId`), else its own id. */
export async function ceoAccessKey(ceoProjectId: string): Promise<string> {
  const mapped = (await db.collection("ceoProjects").doc(ceoProjectId).get()).get("ticketProjectId");
  return typeof mapped === "string" && mapped ? mapped : ceoProjectId;
}

/** The signed-in super admin may work in this Sarvi project (Master: any; others: Project Access). */
async function requireCeoProject(by: Awaited<ReturnType<typeof requireSarvi>>, ceoProjectId: string) {
  if (!projectAllowed(by.me, await ceoAccessKey(ceoProjectId))) fail("permission-denied", "projectDenied");
}

/** Same for an existing task. A task without a project (new project / routing) belongs to Master and its creator. */
export async function requireCeoTask(by: Awaited<ReturnType<typeof requireSarvi>>, taskId: string) {
  const t = await db.collection("ceoTasks").doc(taskId).get();
  if (!t.exists) fail("not-found", "ceoBadTask");
  const pid = t.get("projectId");
  if (typeof pid === "string" && pid) return requireCeoProject(by, pid);
  if (by.me.role !== "master" && t.get("createdBy") !== by.uid) fail("permission-denied", "projectDenied");
}

/** Command sobat jodleli files (Storage `ceo/{uid}/{batch}/{naav}`) — runner agent la deto. */
export interface CeoFile {
  path: string;
  name: string;
  type: string;
  size: number;
}
const MAX_FILES = 10;
export function ceoFiles(v: unknown, uid: string): CeoFile[] {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > MAX_FILES) fail("invalid-argument", "ceoBadFiles");
  return (v as unknown[]).map((f) => {
    const x = (f ?? {}) as Record<string, unknown>;
    const path = String(x.path ?? "");
    if (!path.startsWith(`ceo/${uid}/`) || !/^ceo\/[A-Za-z0-9]+\/[A-Za-z0-9_-]{6,40}\/[^/]{1,200}$/.test(path)) fail("invalid-argument", "ceoBadFiles");
    return { path, name: String(x.name ?? path.split("/").pop()).slice(0, 200), type: String(x.type ?? "").slice(0, 100), size: Math.max(0, Number(x.size) || 0) };
  });
}

/**
 * "Start after reset": when the 5-hour limit is nearly used up the CEO can ask Sarvi to wait. Returns the 5-hour reset
 * time Claude reported (`ceoSettings/usage`) — must be in the future, never a guess (the same source as `reportedReset`
 * in the runner). The task then waits as "waitingLimit" and `ceoResumeWaiting` starts it.
 */
async function fiveHourResetOrFail(): Promise<Date> {
  const at = ((await db.collection("ceoSettings").doc("usage").get()).get("fiveHour.resetsAt") as { toDate?: () => Date } | undefined)?.toDate?.();
  if (!at || at.getTime() <= Date.now()) fail("failed-precondition", "ceoNoReset");
  return at!;
}

export interface CommandData {
  command?: string;
  projectId?: string | null;
  files?: unknown;
  model?: string;
  effort?: string;
  voice?: boolean;
  startAfterReset?: boolean;
}

/** Older app builds send the first message straight here; newer ones go through `ceoDiscuss` (DEV-000246). */
export const ceoCommand = callable<CommandData>(async (req) => {
  const start = await prepareCommand(await requireSarvi(req), req.data);
  return { id: await start() };
});

/** One message of a Sarvi chat held before its task existed: the user (`you`) or Sarvi, and when it was said. */
export interface ChatLine {
  you: boolean;
  text: string;
  at: Date;
  /** DEV-000264: files sent with this message (they also go with the work). */
  files?: CeoFile[];
}

/** Writes any number of new documents (a Firestore batch takes at most 500). */
async function addAll(col: FirebaseFirestore.CollectionReference, rows: object[]) {
  for (let i = 0; i < rows.length; i += 400) {
    const batch = db.batch();
    for (const row of rows.slice(i, i + 400)) batch.set(col.doc(), row);
    await batch.commit();
  }
}

/** Checks a new Sarvi command; the returned function creates the task and its Dev ticket and starts the job. */
export async function prepareCommand(by: Awaited<ReturnType<typeof requireSarvi>>, data: CommandData): Promise<(chat?: ChatLine[]) => Promise<string>> {
  const command = str(data.command, "ceoBadCommand", 3, 4000);
  const files = ceoFiles(data.files, by.uid);
  // Project nivadla nasel tar runner command cha context baghun olkhto.
  const pid = data.projectId ? projectId(data.projectId) : null;
  if (!pid) fail("failed-precondition", "ceoNeedProject");
  if (!(await db.collection("ceoProjects").doc(pid!).get()).exists) fail("not-found", "ceoBadProject");
  await requireCeoProject(by, pid!);
  await requireKey();
  const owner = who(by);
  const startAt = data.startAfterReset === true ? await fiveHourResetOrFail() : undefined;
  return async (chat) => {
    const id = await createTask(owner, command, { chat, projectId: pid, files, model: choice(data.model, CEO_MODELS), effort: choice(data.effort, CEO_EFFORTS), voice: data.voice === true, startAt });
    // Every Sarvi task gets a Dev ticket, except a plain question (DEV-000252): it stays a chat. A talk the user said yes
    // to always gets one — the ticket keeps that chat. A ticket failure never blocks the task.
    if (chat?.length || !isPlainQuestion(command)) {
      try {
        const { raiseTicketForCommand } = await import("./tickets.js");
        await raiseTicketForCommand(owner, command, pid!, id, !!chat?.length);
      } catch (err) {
        logger.warn("auto dev ticket failed", { id, err });
      }
    }
    if (!startAt) await dispatchCloud(id, true);
    return id;
  };
}

/** Task kona sathi (push) — super admin kinva ticket CEO la denara. */
export interface TaskBy {
  uid: string;
  name: string;
}
const who = (by: Awaited<ReturnType<typeof requireSarvi>>): TaskBy => ({ uid: by.uid, name: by.me.name });

/** Navin task + pahila event + cloud job. */
async function newTask(by: TaskBy, command: string, extra: Parameters<typeof createTask>[2]) {
  const id = await createTask(by, command, extra);
  await dispatchCloud(id, true);
  return id;
}

/**
 * Navin task + pahila event, job ajun nahi (`dispatchCloud` nantar) — ticket adhi task shi jodta yeto,
 * mag job suru zala nahi tari ticket la kalta.
 */
export async function createTask(
  by: TaskBy,
  command: string,
  extra: { projectId?: string | null; kind?: "command" | "addProject" | "newProject" | "learn"; spec?: object; ticketId?: string; files?: CeoFile[]; model?: string | null; effort?: string | null; voice?: boolean; startAt?: Date; chat?: ChatLine[]; masterChat?: boolean },
) {
  // A Sarvi chat, and later work on the ticket raised from it: its thread and attachments are Master only.
  const masterChat = !!extra.chat?.length || extra.masterChat === true;
  // Marked before anything is written: if this fails there is no task, never a readable attachment (storage.rules).
  // DEV-000264: also the files each message of the talk keeps.
  const marked = new Set([...(extra.files ?? []), ...(extra.chat ?? []).flatMap((m) => m.files ?? [])].map((f) => f.path));
  if (masterChat) await Promise.all([...marked].map((p) => getStorage().bucket().file(p).setMetadata({ metadata: { masterOnly: "true" } })));
  const task = db.collection("ceoTasks").doc();
  const batch = db.batch();
  // "Start after reset": created already waiting (so the runner cannot pick it up early); `ceoResumeWaiting` starts it.
  const wait = extra.startAt ? { status: "waitingLimit" satisfies CeoStatus, needsRunner: false, limitResetAt: extra.startAt, resumeAfterLimit: true, deferredStart: true } : null;
  batch.set(task, {
    command,
    kind: extra.kind ?? "command",
    spec: extra.spec ?? null,
    projectId: extra.projectId ?? null,
    ticketId: extra.ticketId ?? null,
    files: extra.files ?? [],
    model: extra.model ?? null,
    effort: extra.effort ?? null,
    ...(extra.voice && { voice: true }),
    ...(masterChat && { masterChat: true }),
    stopRequested: false,
    runner: "cloud",
    status: (extra.kind && extra.kind !== "command" ? "working" : "routing") satisfies CeoStatus,
    ...(extra.kind === "learn" && { costUsd: null }),
    pending: null,
    needsRunner: true,
    previewUrl: null,
    apkUrl: null,
    progress: null,
    createdBy: by.uid,
    byName: by.name,
    createdAt: now(),
    updatedAt: now(),
    ...wait,
  });
  const files = extra.files?.length ? { files: extra.files } : {};
  if (extra.chat?.length) {
    // The talk before the task is its history. DEV-000264: each message keeps the files sent with it; files of the
    // work that no message shows (an older app sends them with the yes) go with the last message.
    // `discuss`: talk only, never read as a work report (tickets.ts).
    const last = extra.chat.length - 1;
    const shown = new Set(extra.chat.flatMap((m) => (m.files ?? []).map((f) => f.path)));
    const rest = (extra.files ?? []).filter((f) => !shown.has(f.path));
    await addAll(
      task.collection("events"),
      extra.chat.map((m, i) => {
        const own = [...(m.files ?? []), ...(i === last ? rest : [])];
        return { role: m.you ? "you" : "ceo", text: m.text, ...(m.you && { byName: by.name }), ...(own.length && { files: own }), discuss: true, at: m.at };
      }),
    );
    // `command`: a task started from a ticket repeats the ticket's own text here (not part of its chat).
  } else batch.set(task.collection("events").doc(), { role: "you", text: command, ...files, ...(extra.ticketId && { command: true }), at: now() });
  if (extra.startAt) batch.set(task.collection("events").doc(), { role: "system", text: `⏳ The 5-hour Claude limit is almost used up. Sarvi will start this task after the reset at ${extra.startAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" })} IST. Nothing is deployed without your approval.`, at: now() });
  await batch.commit();
  return task.id;
}

/** Juna GitHub repo CEO madhe — agent repo vachun setting (checks, preview, deploy) lihito. */
export const ceoAddProject = callable<{ github?: string; branch?: string }>(async (req) => {
  // Adding a project is Master only: a new project is invisible to everyone else until Master assigns it.
  const by = await requireMaster(req);
  const repo = str(req.data.github, "ceoBadRepo", 3, 140);
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo)) fail("invalid-argument", "ceoBadRepo");
  const branch = req.data.branch ? str(req.data.branch, "ceoBadRepo", 1, 100) : null;
  await requireKey();
  return { id: await newTask(who(by), `Project joda: ${repo}${branch ? ` (${branch})` : ""}`, { kind: "addProject", spec: { github: repo, branch } }) };
});

const KINDS = ["website", "webapp", "mobile", "webMobile"] as const;

/** Navin project — GitHub repo + Firebase project + code; mag pahila version preview la. */
export const ceoNewProject = callable<{ name?: string; kind?: string; idea?: string }>(async (req) => {
  const by = await requireMaster(req);
  const name = str(req.data.name, "ceoBadName", 3, 40);
  if (!/^[\p{L}\p{N} ._-]+$/u.test(name) || name.replace(/[^A-Za-z0-9]/g, "").length < 3) fail("invalid-argument", "ceoBadName");
  const kind = req.data.kind as (typeof KINDS)[number];
  if (!KINDS.includes(kind)) fail("invalid-argument", "ceoBadAction");
  const idea = str(req.data.idea, "ceoBadCommand", 10, 4000);
  await requireKey();
  return { id: await newTask(who(by), `Navin project: ${name} (${kind})\n\n${idea}`, { kind: "newProject", spec: { name, kind, idea } }) };
});

/**
 * Sarvi projects this super admin may see (Project Access). Master reads the collection directly; everyone else
 * gets this server-filtered list because Firestore rules cannot filter a collection query by project.
 */
export const ceoProjectList = callable(async (req) => {
  const by = await requireSarvi(req);
  const snap = await db.collection("ceoProjects").get();
  return snap.docs
    .filter((d) => projectAllowed(by.me, String(d.get("ticketProjectId") || d.id)))
    .map((d) => ({
      id: d.id,
      name: brandName(String(d.get("name") ?? d.id)),
      type: d.get("type") ?? null,
      context: String(d.get("context") ?? ""),
      branch: String(d.get("branch") ?? "main"),
      github: (d.get("github") as string | undefined) ?? null,
      web: d.get("web") === true,
      mobile: d.get("mobile") === true,
    }));
});

/** Token la distat te repos, je ajun CEO madhe nahit — "Project joda" chi yadi. */
export const ceoRepos = callable(async (req) => {
  await requireMaster(req);
  const res = await github("/user/repos?per_page=100&sort=pushed&affiliation=owner").catch(() => null);
  if (!res?.ok) fail("unavailable", "ceoCloudDispatch");
  const repos = (await res!.json()) as { full_name: string; default_branch: string; size: number; private: boolean; pushed_at: string; description: string | null }[];
  const have = new Set((await db.collection("ceoProjects").get()).docs.map((d) => String(d.get("github") ?? "").toLowerCase()));
  return {
    repos: repos
      .filter((r) => !have.has(r.full_name.toLowerCase()))
      .map((r) => ({ github: r.full_name, branch: r.default_branch, empty: r.size === 0, private: r.private, pushedAt: r.pushed_at, description: r.description })),
  };
});

/** Checklist topics per project (same ids as `src/api/ceoLearned.ts`). */
export const TOPICS = ["purpose", "users", "features", "code", "database", "deploy", "rules", "pending"] as const;
const LESSON_KINDS = ["lesson", "fact", "rule"] as const;
const STATUSES = ["known", "partial", "unknown"] as const;

/** Passwords, keys, tokens — Sarvi never stores these (every super admin can read this page). */
const SECRET = [
  /\b(pass(word|wd)?|pwd|secret|api[_ -]?key|token|private[_ -]?key|credential)s?\b\s*(is|=|:)/i,
  /\bAIza[\w-]{20,}/,
  /\bsk-[\w-]{16,}/,
  /\b(ghp|gho|ghs|github_pat)_\w{16,}/,
  /-----BEGIN [A-Z ]*KEY/,
  /\b[A-Za-z0-9+/_=-]{40,}\b/,
];
export const looksSecret = (text: string) => SECRET.some((r) => r.test(text));
const safeText = (v: unknown, min: number, max: number) => {
  const text = str(v, "ceoBadCommand", min, max);
  if (looksSecret(text)) fail("invalid-argument", "ceoSecret");
  return text;
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T | null = null): T | null => (list.includes(v as T) ? (v as T) : fallback);

/**
 * "Learn now" on the What Sarvi learned page — a read-only run: Sarvi reads the project's repo and records facts
 * for the gap topics. No code change, no preview, no deploy. Uses the Claude plan like any other Sarvi run.
 */
export const ceoLearnNow = callable<{ projectId?: string; topics?: unknown }>(async (req) => {
  const by = await requireSarvi(req);
  const pid = projectId(req.data.projectId);
  const proj = await db.collection("ceoProjects").doc(pid).get();
  if (!proj.exists) fail("not-found", "ceoBadProject");
  await requireCeoProject(by, pid);
  const topics = Array.isArray(req.data.topics) ? [...new Set(req.data.topics.filter((x): x is (typeof TOPICS)[number] => TOPICS.includes(x as (typeof TOPICS)[number]) && x !== "pending" && x !== "rules"))] : [];
  if (!topics.length) fail("invalid-argument", "ceoBadAction");
  await requireKey();
  const name = String(proj.get("name") ?? pid);
  return { id: await newTask(who(by), `Learn: ${name} — ${topics.join(", ")}`, { kind: "learn", projectId: pid, spec: { topics } }) };
});

/** Agent ne shiklela niyam kadha / badla / swatah lihaa (`projectId` nasel tar sagalya projects sathi). */
/**
 * DEV-000171: the CEO corrects the 2-line summary Sarvi saved on a finished task. `summaryEdited` makes the runner
 * keep it; the next job on the project reads it. Same SECRET filter as lessons.
 */
export const ceoTaskSummary = callable<{ taskId?: string; text?: string }>(async (req) => {
  const by = await requireMaster(req);
  const id = str(req.data.taskId, "ceoBadAction", 1, 64);
  await requireCeoTask(by, id);
  const summary = safeText(req.data.text, 3, 500);
  await db.collection("ceoTasks").doc(id).update({ summary, summaryAt: now(), summaryBy: by.me.name, summaryEdited: true });
  return { ok: true };
});

export const ceoLesson = callable<{ action?: string; projectId?: string | null; id?: string; text?: string; kind?: string; topic?: string; pinned?: boolean; batch?: string }>(async (req) => {
  // Sarvi's rules shape every later run, also Master's: Master only (not part of giving work).
  const by = await requireMaster(req);
  const pid = req.data.projectId ? projectId(req.data.projectId) : null;
  if (pid) await requireCeoProject(by, pid);
  const col = pid ? db.collection("ceoProjects").doc(pid).collection("lessons") : db.collection("ceoLessons");
  // Pinned lessons are always in Sarvi's prompt and the tidy step never merges or removes them.
  if (req.data.action === "pin") {
    const ref = col.doc(str(req.data.id, "ceoBadAction", 1, 64));
    const snap = await ref.get();
    if (!snap.exists || snap.get("removed") === true) fail("not-found", "ceoBadAction");
    await ref.update({ pinned: req.data.pinned === true, updatedAt: now() });
    return { ok: true };
  }
  // Undo one tidy pass: bring back the lessons it removed and delete the merged lessons it created.
  if (req.data.action === "undoTidy") {
    const snap = await col.where("tidyBatch", "==", str(req.data.batch, "ceoBadAction", 1, 64)).get();
    if (snap.empty) fail("not-found", "ceoBadAction");
    const wb = db.batch();
    for (const d of snap.docs) {
      if (d.get("source") === "tidy") wb.delete(d.ref);
      else wb.update(d.ref, { removed: FieldValue.delete(), removedAt: FieldValue.delete(), removedReason: FieldValue.delete(), mergedInto: FieldValue.delete(), replacedBy: FieldValue.delete(), tidyBatch: FieldValue.delete(), updatedAt: now() });
    }
    await wb.commit();
    return { ok: true, restored: snap.docs.filter((d) => d.get("source") !== "tidy").length };
  }
  if (req.data.action === "delete") {
    await col.doc(str(req.data.id, "ceoBadAction", 1, 64)).delete();
    return { ok: true };
  }
  const kind = oneOf(req.data.kind, LESSON_KINDS, "lesson");
  const topic = oneOf(req.data.topic, TOPICS);
  if (req.data.action === "edit") {
    const ref = col.doc(str(req.data.id, "ceoBadAction", 1, 64));
    if (!(await ref.get()).exists) fail("not-found", "ceoBadAction");
    await ref.update({ text: safeText(req.data.text, 3, 300), kind, topic, editedBy: by.me.name, updatedAt: now() });
    return { ok: true };
  }
  if (req.data.action !== "add") fail("invalid-argument", "ceoBadAction");
  const ref = await col.add({ text: safeText(req.data.text, 3, 300), kind, topic, source: "manual", byName: by.me.name, createdAt: now() });
  return { id: ref.id };
});

/**
 * "About you" / "About MultiSarv" notes (`ceoMemory`) and per-project checklist overrides
 * (`ceoProjects/{id}/knowledge/{topic}`). Reads are direct (super admin rules); writes only here.
 */
export const ceoKnow = callable<{
  action?: string;
  about?: string;
  id?: string;
  text?: string;
  projectId?: string;
  topic?: string;
  status?: string;
  note?: string;
  nextStep?: string;
  needs?: string;
}>(async (req) => {
  const by = await requireMaster(req);
  const action = req.data.action;
  if (action === "setTopic" || action === "clearTopic") {
    const topic = oneOf(req.data.topic, TOPICS);
    if (!topic) fail("invalid-argument", "ceoBadAction");
    const kpid = projectId(req.data.projectId);
    await requireCeoProject(by, kpid);
    const ref = db.collection("ceoProjects").doc(kpid).collection("knowledge").doc(topic!);
    if (action === "clearTopic") {
      await ref.delete();
      return { ok: true };
    }
    const status = oneOf(req.data.status, STATUSES);
    if (!status) fail("invalid-argument", "ceoBadAction");
    const opt = (v: unknown) => (typeof v === "string" && v.trim() ? safeText(v, 1, 300) : null);
    await ref.set({ status, note: opt(req.data.note), nextStep: opt(req.data.nextStep), needs: opt(req.data.needs), source: "manual", byName: by.me.name, updatedAt: now() });
    return { ok: true };
  }
  // DEV-000261: rules Master taught Sarvi in Core Chat or on the Sarvi page ("remember this"), `sarviChatRules`.
  if (action === "addRule" || action === "editRule" || action === "deleteRule") {
    const rules = db.collection("sarviChatRules");
    if (action === "addRule") {
      if ((await rules.where("uid", "==", by.uid).limit(30).get()).size >= 30) fail("resource-exhausted", "ceoRulesFull");
      const ref = await rules.add({ uid: by.uid, text: safeText(req.data.text, 3, 400), at: now() });
      return { id: ref.id };
    }
    const ref = rules.doc(str(req.data.id, "ceoBadAction", 1, 64));
    // Only the caller's own rules.
    if ((await ref.get()).get("uid") !== by.uid) fail("not-found", "ceoBadAction");
    if (action === "deleteRule") await ref.delete();
    else await ref.update({ text: safeText(req.data.text, 3, 400), editedBy: by.me.name, updatedAt: now() });
    return { ok: true };
  }
  const about = oneOf(req.data.about, ["you", "company"] as const);
  if (!about) fail("invalid-argument", "ceoBadAction");
  const col = db.collection("ceoMemory");
  if (action === "delete") {
    await col.doc(str(req.data.id, "ceoBadAction", 1, 64)).delete();
    return { ok: true };
  }
  if (action === "edit") {
    const ref = col.doc(str(req.data.id, "ceoBadAction", 1, 64));
    if (!(await ref.get()).exists) fail("not-found", "ceoBadAction");
    await ref.update({ text: safeText(req.data.text, 3, 300), editedBy: by.me.name, updatedAt: now() });
    return { ok: true };
  }
  if (action !== "add") fail("invalid-argument", "ceoBadAction");
  const ref = await col.add({ about, text: safeText(req.data.text, 3, 300), source: "manual", byName: by.me.name, createdAt: now() });
  return { id: ref.id };
});

export const ceoAction = callable<{ taskId?: string; action?: string; text?: string; projectId?: string; files?: unknown; model?: string; effort?: string; voice?: boolean; startAfterReset?: boolean }>(async (req) => {
  const by = await requireSarvi(req);
  const taskId = str(req.data.taskId, "ceoBadTask", 1, 64);
  const action = req.data.action as Action;
  if (!(action in ALLOWED)) fail("invalid-argument", "ceoBadAction");
  // discardFile: `text` is the repo path (the runner only acts on paths the task really changed).
  const text = action === "changes" ? str(req.data.text, "ceoBadCommand", 3, 4000) : action === "discardFile" ? str(req.data.text, "ceoBadAction", 1, 500) : null;
  const pid = action === "pick" ? projectId(req.data.projectId) : null;
  // DEV-000231: approving Sarvi's work (and answering its "may I?" question) is Master only, never granted.
  if (MASTER_ACTIONS.includes(action) && !isMaster(by.me)) fail("permission-denied", "sarviMasterApproves");
  await requireCeoTask(by, taskId);
  if (pid) await requireCeoProject(by, pid);
  if (action === "changes" && !isMaster(by.me)) {
    const cur = (await db.collection("ceoTasks").doc(taskId).get()).data();
    if (cur?.masterChat === true) fail("permission-denied", "sarviChatMaster");
    if (questionOpen(cur as never)) fail("permission-denied", "sarviMasterApproves");
  }
  const files = action === "changes" ? ceoFiles(req.data.files, by.uid) : [];
  if (action === "cancel") {
    await cancelWait(taskId, by.me.name);
    return { ok: true };
  }
  if (action === "retryNow") {
    await resumeNow(taskId, by.me.name);
    return { ok: true };
  }
  // During a limit wait the message box stays usable: "Check limit" gets a status answer, anything else is queued.
  if (action === "changes" && text && !files.length && (await isWaitingLimit(taskId))) {
    return handleWaitMessage(taskId, text, { uid: by.uid, name: by.me.name });
  }
  if (action === "retryDeploy") {
    await retryDeployTask(taskId, by.me.name);
    return { ok: true };
  }
  if (action === "stop") {
    await requestStop(taskId, by.me.name);
    return { ok: true };
  }
  // A plain "ok / done / theek ahe" is an answer, not work: record it, never start a run (it would only fail).
  // DEV-000260: while Sarvi's own question is open, "yes" / "ok" IS the answer and must reach the runner.
  if (action === "changes" && text && !files.length) {
    const { isAck, mirrorToTicket } = await import("./tickets.js");
    if (isAck(text) && !questionOpen((await db.collection("ceoTasks").doc(taskId).get()).data() as never)) {
      await db.collection("ceoTasks").doc(taskId).collection("events").add({ role: "you", text, byName: by.me.name, at: now() });
      await mirrorToTicket(taskId, { uid: by.uid, name: by.me.name, email: "" }, text).catch((err) => logger.warn("ticket mirror failed", { taskId, err }));
      return { ok: true, ack: true };
    }
  }
  // A reply in the chat of a discarded task whose ticket is still open (not Closed / Live): start new work on that ticket.
  if (action === "changes" && text && !files.length) {
    const cur = (await db.collection("ceoTasks").doc(taskId).get()).data();
    if (cur?.status === "rejected" && !cur.pending && !cur.needsRunner) {
      const { reopenFromChat } = await import("./tickets.js");
      if (await reopenFromChat(taskId, by.me, { uid: by.uid, name: by.me.name, email: "" }, text)) return { ok: true, reopened: true };
    }
  }
  // Only a "changes" message can wait for the reset; release steps (approve / Web live / APK) never do.
  const startAt = action === "changes" && req.data.startAfterReset === true ? await fiveHourResetOrFail() : undefined;
  await taskAction(taskId, action, text, pid, undefined, files, action === "changes" ? { model: choice(req.data.model, CEO_MODELS), effort: choice(req.data.effort, CEO_EFFORTS), voice: req.data.voice === true } : undefined, startAt);
  // Show what was typed in Sarvi on the ticket too. A ticket failure never blocks the task.
  if (action === "changes" && text) {
    try {
      const { mirrorToTicket, replyStartedWork } = await import("./tickets.js");
      await mirrorToTicket(taskId, { uid: by.uid, name: by.me.name, email: "" }, text);
      // Sarvi works again: a ticket waiting at Open / UAT / Ready for Approval / Hold shows In Process.
      if (!startAt) await replyStartedWork(taskId, { uid: by.uid, name: by.me.name, email: "" });
    } catch (err) {
      logger.warn("ticket mirror failed", { taskId, err });
    }
  }
  return { ok: true };
});

/**
 * Stop button: ask the runner to kill the running Claude process. The runner watches `stopRequested`, keeps the work
 * so far on the task branch, and ends the run as "failed" (so a new message can continue). Nothing is deployed.
 */
export async function requestStop(taskId: string, byName: string) {
  const ref = db.collection("ceoTasks").doc(taskId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("not-found", "ceoBadTask");
    const t = snap.data()!;
    // Only a normal command that is running; learn / project-setup runs are not stoppable.
    if (!ALLOWED.stop.includes(t.status) || (t.kind && t.kind !== "command") || t.pending?.action === "approve") fail("failed-precondition", "ceoBadAction");
    if (t.stopRequested === true) return;
    tx.update(ref, { stopRequested: true, progress: "■ Stopping…", updatedAt: now() });
    tx.set(ref.collection("events").doc(), { role: "system", text: `Stop requested by ${byName}.`, at: now() });
  });
}

/** Cancel "Waiting for limit reset" — no automatic restart; the chat stays open for "changes". */
async function cancelWait(taskId: string, byName: string) {
  const ref = db.collection("ceoTasks").doc(taskId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("not-found", "ceoBadTask");
    if (snap.get("status") !== "waitingLimit") fail("failed-precondition", "ceoBadAction");
    tx.update(ref, { status: "failed", cancelled: true, resumeAfterLimit: false, limitResetAt: null, pending: null, needsRunner: false, progress: null, updatedAt: now() });
    tx.set(ref.collection("events").doc(), {
      role: "system",
      text: `Waiting for the limit reset was cancelled by ${byName}. Nothing was restarted or deployed. Send a change request to continue this chat.`,
      at: now(),
    });
  });
}

/**
 * DEV-000178 — tasks stopped by the Claude usage limit. The usage reading and the reset time are NOT trusted any more
 * (they were stale). While any task is in "Waiting for limit reset", one real small Claude job (the "CEO usage"
 * workflow in limit mode, `ceo-runner/src/usage.ts`) runs every 30 minutes and writes its result to
 * `ceoSettings/limitProbe`. Worked → every waiting task resumes, in queue order (oldest first), except tasks marked
 * DO NOT EXECUTE. Limit still reached (or any failure) → they keep waiting for the next try.
 * DEV-000204: a task whose reported reset time has passed is also started (one per tick, one after another), and
 * "Start after reset" tasks wait for that time — a working test call does not start them early.
 * The runner only continues the coding step up to the preview — approve / deploy always need the CEO.
 */
const LIMIT_PROBE_EVERY_MS = 30 * 60_000;
const LIMIT_PROBE_MAX_RUN_MS = 12 * 60_000;
const DO_NOT_EXECUTE = /do[\s_-]*not[\s_-]*execute/i;

/** The task (or its Dev ticket title / description) says DO NOT EXECUTE → never started by itself. */
async function doNotExecute(d: FirebaseFirestore.QueryDocumentSnapshot): Promise<boolean> {
  if (DO_NOT_EXECUTE.test(String(d.get("command") ?? ""))) return true;
  const tid = d.get("ticketId");
  if (typeof tid !== "string" || !tid) return false;
  const t = await db.collection("tickets").doc(tid).get();
  return DO_NOT_EXECUTE.test(`${t.get("title") ?? ""}\n${t.get("description") ?? ""}`);
}

/** `doNotExecute` + a one-time note on the task. */
async function heldByDoNotExecute(d: FirebaseFirestore.QueryDocumentSnapshot): Promise<boolean> {
  if (!(await doNotExecute(d))) return false;
  if (d.get("doNotExecuteNoted") !== true) {
    await d.ref.update({ doNotExecuteNoted: true, updatedAt: now() });
    await d.ref.collection("events").add({ role: "system", text: "This task is marked DO NOT EXECUTE — Sarvi will not start it by itself.", at: now() });
  }
  return true;
}

export const ceoResumeWaiting = onSchedule({ schedule: "every 5 minutes", region: "asia-south1", timeoutSeconds: 120 }, async () => {
  // Single-field query (no composite index); the rest is checked here. Queue order = oldest task first.
  // DEV-000265: Sarvi's reminders ride on this job (no new scheduled function, no new cost). Never throws.
  await sendDueReminders();
  // DEV-000265: the morning brief and check-ins ride on it too. Never throws.
  await runCheckins();
  // DEV-000265: Sarvi's daily self-test starts from here too (one question at a time, by trigger). Never throws.
  await startDailyTest();
  const waiting = (await db.collection("ceoTasks").where("status", "==", "waitingLimit").limit(50).get()).docs
    .filter((d) => d.get("resumeAfterLimit") === true && d.get("needsRunner") !== true)
    .sort((a, b) => ((a.get("createdAt")?.toMillis?.() as number | undefined) ?? 0) - ((b.get("createdAt")?.toMillis?.() as number | undefined) ?? 0));
  if (!waiting.length) return;
  const probe = db.collection("ceoSettings").doc("limitProbe");
  const p = await probe.get();
  const nowMs = Date.now();
  const resetAt = (d: FirebaseFirestore.QueryDocumentSnapshot) => (d.get("limitResetAt")?.toMillis?.() as number | undefined) ?? 0;
  // Tasks the limit stopped. "Start after reset" tasks whose time has not come yet are not among them.
  const stopped = waiting.filter((d) => !(d.get("deferredStart") === true && resetAt(d) > nowMs));
  // 1. A finished probe that worked: claim it once (a second tick must not resume twice), then resume.
  if (p.get("resumePending") === true) {
    const claimed = await db.runTransaction(async (tx) => {
      if ((await tx.get(probe)).get("resumePending") !== true) return false;
      tx.set(probe, { resumePending: false }, { merge: true });
      return true;
    });
    if (claimed) await resumeWaiting(stopped);
    return;
  }
  // 2. A reported reset time has passed: start the oldest such task (at most ONE per tick, none while one is resuming).
  if (!(await anotherResumeRunning())) {
    const due = waiting.filter((d) => resetAt(d) > 0 && resetAt(d) <= nowMs).sort((a, b) => resetAt(a) - resetAt(b));
    for (const d of due) {
      if (await heldByDoNotExecute(d)) continue;
      await resumeWaitingTask(d.ref, "Claude limit has reset");
      return;
    }
  }
  if (!stopped.length) return;
  // 3. Start a probe when 30 minutes passed since the last start (a run stuck for 12 minutes counts as finished).
  const startedAt = (p.get("startedAt")?.toMillis?.() as number | undefined) ?? 0;
  if (p.get("running") === true && nowMs - startedAt < LIMIT_PROBE_MAX_RUN_MS) return;
  if (nowMs - startedAt < LIMIT_PROBE_EVERY_MS) return;
  await probe.set({ running: true, startedAt: now(), resumePending: false }, { merge: true });
  if (!(await dispatchUsageProbe(true))) await probe.set({ running: false, lastTryAt: now(), lastResult: "error", lastMessage: "The limit check could not be started (GitHub dispatch failed) — trying again in 30 minutes.", resumePending: false }, { merge: true });
});

/** Start every waiting task, oldest first. Tasks marked DO NOT EXECUTE stay waiting (noted once on the task). */
async function resumeWaiting(waiting: FirebaseFirestore.QueryDocumentSnapshot[]) {
  for (const d of waiting) {
    if (await heldByDoNotExecute(d)) continue;
    await resumeWaitingTask(d.ref, "A test run of Claude worked");
  }
}

/** One after another: while a task resumed from a limit wait is still running, the others keep waiting. A marker older than 90 min is stale. */
async function anotherResumeRunning(): Promise<boolean> {
  const running = await db.collection("ceoTasks").where("status", "==", "working").limit(50).get();
  return running.docs.some((r) => r.get("limitResuming") === true && Date.now() - ((r.get("limitResumedAt")?.toMillis?.() as number | undefined) ?? 0) < 90 * 60_000);
}

/**
 * Start a task that waits for the limit. Used by the scheduler (reset time passed) and by "Try now" / "Check limit".
 * Messages queued during the wait go to Claude with the continuation. If the limit is still on, the runner moves the
 * task back to "waitingLimit" with the NEW reset time Claude reports.
 */
async function resumeWaitingTask(ref: FirebaseFirestore.DocumentReference, why: string, manual = false): Promise<boolean> {
  // Claim first, so a second scheduler tick cannot start the same task twice.
  const claimed = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (s.get("status") !== "waitingLimit" || s.get("resumeAfterLimit") !== true || s.get("needsRunner") === true) return null;
    // "Start after reset" tasks never ran yet: start them normally (not as a resume), so routing / ticket tidy / study still run.
    const fresh = s.get("deferredStart") === true;
    const queued = ((s.get("queuedMessages") as unknown[] | undefined) ?? []).filter((m): m is string => typeof m === "string" && !!m);
    const note = queued.length ? `\n\nMessages the owner sent while Sarvi was waiting for the limit reset:\n${queued.map((m) => `- ${m}`).join("\n")}` : "";
    const pending = (s.get("pending") as { action?: string; text?: string | null } | null) ?? null;
    // Resumed task: the queued messages are added to its prompt. A task that never started gets them added to its command.
    const withNote = note && !fresh ? { files: [], projectId: s.get("projectId") ?? null, ...pending, action: pending?.action ?? "changes", text: `${pending?.text ?? s.get("command") ?? ""}${note}` } : null;
    tx.update(ref, {
      status: fresh && !pending ? "routing" : "working",
      resumeAfterLimit: false,
      resumeFromLimit: !fresh,
      limitResuming: !fresh,
      limitResumedAt: now(),
      deferredStart: false,
      limitResetAt: null,
      queuedMessages: [],
      ...(withNote && { pending: withNote }),
      ...(note && fresh && { command: `${s.get("command") ?? ""}${note}` }),
      // A manual "Try now" that finds the limit still on must not use up one of the 3 automatic retries.
      ...(manual && { limitWaits: Math.max(0, ((s.get("limitWaits") as number | undefined) ?? 1) - 1) }),
      needsRunner: true,
      runner: "cloud",
      updatedAt: now(),
    });
    return { fresh, pending, queued };
  });
  if (!claimed) return false;
  await ref.collection("events").add({ role: "system", text: `${why} — ${claimed.fresh ? "Sarvi is starting this task now." : "Sarvi is continuing from where it stopped."}${claimed.queued.length ? ` Your ${claimed.queued.length} saved message(s) go with it.` : ""}`, at: now() });
  try {
    await dispatchCloud(ref.id, false);
  } catch (err) {
    // Job did not start — wait 10 more minutes and try again (dispatchCloud already logged why).
    console.error("ceoResumeWaiting", ref.id, err);
    await ref.update({
      status: "waitingLimit",
      resumeAfterLimit: true,
      resumeFromLimit: false,
      ...(claimed.fresh && { deferredStart: true }),
      limitResuming: false,
      needsRunner: false,
      pending: claimed.pending, // dispatchCloud clears it on failure
      queuedMessages: claimed.queued,
      limitResetAt: new Date(Date.now() + 10 * 60_000),
      updatedAt: now(),
    });
    return false;
  }
  return true;
}

async function isWaitingLimit(taskId: string): Promise<boolean> {
  return (await db.collection("ceoTasks").doc(taskId).get()).get("status") === "waitingLimit";
}

/** "Try now": resume at once instead of waiting for the reset time. */
async function resumeNow(taskId: string, byName: string) {
  await requireKey();
  if (!(await isWaitingLimit(taskId))) fail("failed-precondition", "ceoBadAction");
  if (await anotherResumeRunning()) fail("failed-precondition", "ceoBusy");
  if (!(await resumeWaitingTask(db.collection("ceoTasks").doc(taskId), `${byName} pressed Try now`, true))) fail("failed-precondition", "ceoBusy");
}

export const CHECK_LIMIT = /^\s*(please\s+)?(check|status|recheck)\s*(the\s*)?(claude\s*)?(usage\s*)?limit\s*[.!?]*\s*$/i;

/** A message sent while the task waits for the limit: "Check limit" is answered with the status, anything else is queued. */
async function handleWaitMessage(taskId: string, text: string, by: { uid: string; name: string }) {
  const ref = db.collection("ceoTasks").doc(taskId);
  const ev = ref.collection("events");
  await ev.add({ role: "you", text, byName: by.name, at: now() });
  const mirror = import("./tickets.js").then((m) => m.mirrorToTicket(taskId, { uid: by.uid, name: by.name, email: "" }, text)).catch((err) => logger.warn("ticket mirror failed", { taskId, err }));
  const at = ((await ref.get()).get("limitResetAt") as { toDate?: () => Date } | null | undefined)?.toDate?.() ?? null;
  const fmt = (d: Date) => `${d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })} IST`;
  const check = CHECK_LIMIT.test(text);
  if (check) {
    const u = (await db.collection("ceoSettings").doc("usage").get()).data() ?? {};
    // Same reading as the panel (utilization is a 0–1 fraction). A window whose reset time passed is an old reading.
    const pct = (k: string) => {
      if (typeof u[k]?.utilization !== "number") return "not reported";
      const reset = (u[k].resetsAt?.toMillis?.() as number | undefined) ?? 0;
      return reset && reset < Date.now() ? `${Math.round(u[k].utilization * 100)}% (old reading, window already reset)` : `${Math.round(u[k].utilization * 100)}%`;
    };
    const lines = [`Limit check: Claude 5-hour ${pct("fiveHour")}, weekly ${pct("sevenDay")}.`, at ? `Saved reset time: ${fmt(at)}.` : "Claude did not report a reset time."];
    if (at && at.getTime() <= Date.now()) {
      if (await anotherResumeRunning()) lines.push("The reset time has passed; another task is resuming first, so Sarvi continues right after it.");
      else if (await resumeWaitingTask(ref, "Limit check: the reset time has passed", true)) lines.push("Sarvi is resuming now.");
      else lines.push("Sarvi could not resume yet; it retries within a minute.");
    } else {
      lines.push("Sarvi has not resumed yet. It continues by itself at the reset time, or press Try now.");
    }
    await ev.add({ role: "system", text: lines.join(" "), at: new Date(Date.now() + 1) });
  } else {
    await ref.update({ queuedMessages: FieldValue.arrayUnion(text), updatedAt: now() });
    await ev.add({ role: "system", text: `Message saved. Sarvi is waiting for the Claude limit${at ? ` (reset ${fmt(at)})` : ""} and will handle it when it resumes.`, at: new Date(Date.now() + 1) });
  }
  await mirror;
  return { ok: true, queued: !check };
}

/**
 * A learn step that failed (Claude limit / no answer) is retried here. The runner saved `learnRetry: { outcome, at, tries }`
 * on the task and told the task chat. This starts a runner job for it (action `learnRetry`) once `at` has passed.
 * It never changes the task's status and waits while the task is busy with something else.
 */
export const ceoRetryLearn = onSchedule({ schedule: "every 10 minutes", region: "asia-south1", timeoutSeconds: 120 }, async () => {
  const due = await db.collection("ceoTasks").where("learnRetry.at", "<=", new Date()).limit(20).get();
  // One per tick, so retries do not use up the limit again at once.
  for (const d of due.docs) {
    const claimed = await db.runTransaction(async (tx) => {
      const s = await tx.get(d.ref);
      const r = s.get("learnRetry") as { outcome?: string; at?: unknown } | null | undefined;
      if (!r?.at || s.get("pending") || s.get("needsRunner") === true || s.get("status") === "working") return null;
      tx.update(d.ref, { pending: { action: "learnRetry", text: r.outcome ?? "changes", projectId: s.get("projectId") ?? null }, needsRunner: true, runner: "cloud", "learnRetry.at": null, updatedAt: now() });
      return r.outcome ?? "changes";
    });
    if (!claimed) continue;
    try {
      await dispatchCloud(d.id, false);
    } catch (err) {
      console.error("ceoRetryLearn", d.id, err);
      // Job did not start — try again in 10 minutes. (dispatchCloud cleared pending / needsRunner.)
      await d.ref.update({ "learnRetry.at": new Date(Date.now() + 10 * 60_000) });
    }
    return;
  }
});

/**
 * Task la action (CEO page kinva ticket varun). Runner kaam karat asel tar `ceoBusy`, status la chalat
 * nasel tar `ceoBadAction`. `byName` — ticket varun ali tar sambhashanat kon.
 */
export async function taskAction(
  taskId: string,
  action: Action,
  text: string | null,
  pid: string | null = null,
  byName?: string,
  files: CeoFile[] = [],
  pick?: { model: string | null; effort: string | null; voice?: boolean },
  startAt?: Date,
  /** The text is already a ticket comment: ticketChat.ts must not copy the event back. */
  onTicket = false,
) {
  const ref = db.collection("ceoTasks").doc(taskId);
  if (action === "approve") return approveTask(taskId, byName);
  if (action === "deployApproved") fail("invalid-argument", "ceoBadAction");
  await requireKey();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("not-found", "ceoBadTask");
    const t = snap.data()!;
    // Runner adhichi action karat asel tar navin nako — double deploy talto.
    if (t.pending || t.needsRunner) fail("failed-precondition", "ceoBusy");
    // DEV-000225: a failed APK build leaves the task "failed"; only that case may build the APK again.
    const retryApk = action === "apk" && t.status === "failed" && t.apkBuild?.state === "failed";
    if (!ALLOWED[action].includes(t.status) && !retryApk) fail("failed-precondition", "ceoBadAction");
    tx.update(ref, {
      pending: { action, text, projectId: pid, files, ...(pick && { model: pick.model, effort: pick.effort, ...(pick.voice && { voice: true }) }) },
      stopRequested: false,
      stopped: false,
      needsRunner: !startAt,
      runner: "cloud",
      ...(pid && { projectId: pid }),
      // DEV-000225: the APK build is visible from the moment it is asked for (the runner moves it on: building → ready / failed).
      ...(action === "apk" && { apkBuild: { state: "queued", at: now(), reason: null } }),
      // "Start after reset": wait as "waitingLimit"; `ceoResumeWaiting` starts the saved action after the reset.
      ...(startAt && { status: "waitingLimit", limitResetAt: startAt, resumeAfterLimit: true, deferredStart: true }),
      updatedAt: now(),
    });
    tx.set(ref.collection("events").doc(), { role: "you", action, text: text ?? null, projectId: pid, ...(files.length && { files }), ...(byName && { byName }), ...(onTicket && { mirrored: true }), at: now() });
  });
  if (!startAt) await dispatchCloud(taskId, false);
}

/** The real reason an Approve is refused (DEV-000206 7): the screen shows it instead of "This status change isn't allowed". */
export const approveBlock = (status: string) => (status === "failed" ? "ceoApproveFailed" : status === "deployed" || status === "rejected" ? "ceoApproveEnded" : "ceoApproveNotReady");

/**
 * Approve = the CEO is happy after UAT. Only marks the task "approved" (no runner, no merge, no deploy).
 * The merge, checks, push and backend deploy run once per project when the CEO presses "Deploy approved".
 */
export async function approveTask(taskId: string, byName?: string) {
  const ref = db.collection("ceoTasks").doc(taskId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("not-found", "ceoBadTask");
    const t = snap.data()!;
    if (t.pending || t.needsRunner) fail("failed-precondition", "ceoBusy");
    if (!ALLOWED.approve.includes(t.status)) fail("failed-precondition", approveBlock(t.status));
    // DEV-000206 (7): a failed task may be approved only after an automatic rollback — its branch and preview are intact then.
    if (t.status === "failed" && t.rolledBack !== true) fail("failed-precondition", "ceoApproveFailed");
    tx.update(ref, { status: "approved", approvedAt: now(), progress: null, rolledBack: null, updatedAt: now() });
    tx.set(ref.collection("events").doc(), { role: "you", action: "approve", text: null, projectId: null, ...(byName && { byName }), at: now() });
  });
}

/**
 * Retry deploy: a task on Hold because "Deploy approved" hit a conflict or a failing check goes back to "approved"
 * (Ready to deploy). Only a status change — no Claude run, no git, no deploy; the CEO presses "Deploy approved" again.
 * The last error in the thread must be the batch's "Not deployed — Hold" line, so other Hold reasons are not touched.
 */
async function retryDeployTask(taskId: string, byName?: string) {
  const ref = db.collection("ceoTasks").doc(taskId);
  const last = await ref.collection("events").orderBy("at", "desc").limit(20).get();
  const err = last.docs.find((e) => e.get("error") === true);
  if (!err || !String(err.get("text") ?? "").includes("Not deployed — Hold")) fail("failed-precondition", "ceoBadAction");
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("not-found", "ceoBadTask");
    const t = snap.data()!;
    if (t.pending || t.needsRunner) fail("failed-precondition", "ceoBusy");
    if (!ALLOWED.retryDeploy.includes(t.status)) fail("failed-precondition", "ceoBadAction");
    tx.update(ref, { status: "approved", approvedAt: now(), progress: null, updatedAt: now() });
    tx.set(ref.collection("events").doc(), { role: "you", action: "retryDeploy", text: "Retry deploy", projectId: null, ...(byName && { byName }), at: now() });
    tx.set(ref.collection("events").doc(), { role: "system", text: "Back in Ready to deploy. Press \"Deploy approved\" to try again.", at: new Date(Date.now() + 1) });
  });
}

/**
 * "Deploy approved (N)" — one batch per project. All approved tasks go to "deploying" together and ONE runner job
 * (hosted on the first approved task) merges them in approval order, checks once, pushes once and deploys the
 * backend if needed. Nothing here runs unless the CEO calls this.
 */
export const ceoDeployApproved = callable<{ projectId?: string; confirmSteps?: boolean }>(async (req) => {
  const by = await requireMaster(req);
  const pid = projectId(req.data.projectId);
  await requireCeoProject(by, pid);
  return startDeployBatch(pid, by.me.name, req.data.confirmSteps === true);
});

/**
 * The deploy batch itself (the body of "Deploy approved"), unchanged. Make Live (`makeLive.ts`) calls it too — the
 * runner is only started, never changed.
 */
export async function startDeployBatch(pid: string, byName: string, confirmSteps: boolean) {
  await requireKey();
  // One deploy at a time per project: while any ticket of the queue is deploying, the next one waits.
  const running = await db.collection("ceoTasks").where("status", "==", "deploying").get();
  if (running.docs.some((d) => d.get("projectId") === pid)) fail("failed-precondition", "ceoDeployBusy");
  const snap = await db.collection("ceoTasks").where("status", "==", "approved").get();
  // Queue order = the number shown to the owner (`queueRank`); tickets without one yet go by approval time.
  const candidates = snap.docs.filter((d) => d.get("projectId") === pid && !d.get("pending") && d.get("needsRunner") !== true);
  // DEV-000192: a ticket on Hold is never deployed (Hold also takes its task out of the queue; this covers older approved tasks).
  const held = new Set(
    (
      await Promise.all(
        candidates.map(async (d) => {
          const tid = d.get("ticketId");
          return typeof tid === "string" && tid && (await db.collection("tickets").doc(tid).get()).get("status") === "hold" ? d.id : null;
        }),
      )
    ).filter((x): x is string => !!x),
  );
  const mine = candidates
    .filter((d) => !held.has(d.id))
    .sort(
      (a, b) =>
        (typeof a.get("queueRank") === "number" ? a.get("queueRank") : Infinity) - (typeof b.get("queueRank") === "number" ? b.get("queueRank") : Infinity) ||
        (a.get("approvedAt")?.toMillis?.() ?? 0) - (b.get("approvedAt")?.toMillis?.() ?? 0),
    );
  if (!mine.length) fail("failed-precondition", "ceoBadAction");
  // DEV-000168: Sarvi lists manual steps at preview (one-time setup, migrations, rules + website order…). The batch
  // starts only after the CEO saw that list and confirmed it — a missed step (DEV-000167's Master setup) broke access.
  const steps = mine.flatMap((d) => ((d.get("manualSteps") as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === "string" && !!x.trim()));
  if (steps.length && !confirmSteps) fail("failed-precondition", "ceoConfirmSteps");
  const ids = mine.map((d) => d.id);
  const lead = mine[0].ref;
  // DEV-000159: readable text for the chat bubble, e.g. "Deploy approved (2 tickets: DEV-000112, DEV-000158)".
  const ticketNos = mine.map((d) => d.get("ticketId")).filter((x): x is string => typeof x === "string" && !!x);
  const deployLabel = `Deploy approved (${ids.length} ticket${ids.length === 1 ? "" : "s"}${ticketNos.length ? `: ${ticketNos.join(", ")}` : ""})`;
  const claimed = await db.runTransaction(async (tx) => {
    const fresh = await Promise.all(mine.map((d) => tx.get(d.ref)));
    // Someone pressed it a moment ago — those tasks are no longer "approved".
    if (fresh.some((s) => s.get("status") !== "approved" || s.get("pending") || s.get("needsRunner") === true)) return false;
    for (const d of mine) {
      const isLead = d.id === lead.id;
      tx.update(d.ref, {
        status: "deploying",
        // Only the first ticket deploys now; the rest wait their turn (the runner moves this flag on).
        deployCurrent: isLead,
        progress: null,
        stopRequested: false,
        updatedAt: now(),
        ...(isLead && { pending: { action: "deployApproved", text: null, projectId: pid, batch: ids, files: [] }, needsRunner: true, runner: "cloud" }),
      });
      const own = ((d.get("manualSteps") as unknown[] | undefined) ?? []).filter((x): x is string => typeof x === "string" && !!x.trim());
      tx.set(d.ref.collection("events").doc(), {
        role: "you",
        action: "deployApproved",
        text: `${deployLabel}${own.length ? ` — confirmed the manual steps:\n${own.map((m) => `• ${m}`).join("\n")}` : ""}`,
        projectId: pid,
        byName,
        at: now(),
      });
      if (own.length) tx.update(d.ref, { manualStepsConfirmedAt: now(), manualStepsConfirmedBy: byName });
    }
    return true;
  });
  if (!claimed) fail("failed-precondition", "ceoBusy");
  try {
    await dispatchCloud(lead.id, false);
  } catch (err) {
    // The job did not start: put every task back to "approved" so the button can be pressed again.
    await Promise.all(mine.map((d) => d.ref.update({ status: "approved", pending: null, needsRunner: false, progress: null, updatedAt: now() })));
    throw err;
  }
  return { ok: true, count: ids.length };
}

/** The owner moves a waiting ticket in the deploy queue (position `to`, 1-based). Sarvi's own order stays the default. */
export const ceoQueueMove = callable<{ taskId?: string; to?: number }>(async (req) => {
  const by = await requireMaster(req);
  const id = typeof req.data.taskId === "string" ? req.data.taskId : "";
  await requireCeoTask(by, id);
  await moveInQueue(id, Number(req.data.to), by.me.name);
  return { ok: true };
});

/**
 * Ticket cha project → CEO project. Adhi `ticketProjectId` (id vegla asel tar, udaharan garage-guru →
 * garageguru), nahitar tyach id cha CEO project.
 */
export async function ceoProjectFor(ticketProjectId: string): Promise<string | null> {
  if (!ticketProjectId) return null;
  const mapped = await db.collection("ceoProjects").where("ticketProjectId", "==", ticketProjectId).limit(1).get();
  if (!mapped.empty) return mapped.docs[0].id;
  const same = await db.collection("ceoProjects").doc(ticketProjectId).get();
  const other = same.get("ticketProjectId");
  return same.exists && (!other || other === ticketProjectId) ? same.id : null;
}

/** Tumchi vaat pahanare status — phone var push (preview tayar, project vicharla, deploy zala, fail). */
const NOTIFY: Partial<Record<CeoStatus, string>> = {
  needsProject: "Konta project? Nivda",
  preview: "Changes tayar — preview bagha",
  deployed: "Deploy purna",
  failed: "Kaam atakla",
  waitingLimit: "Waiting for Claude limit reset",
  waitingYou: "Sarvi needs your answer",
  done: "Purna",
};

export const onCeoTaskUpdated = onDocumentUpdated("ceoTasks/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
  // "Cancel" on a waiting task also lands on `failed` — the CEO did it, no alert needed.
  if (after.cancelled === true && after.status === "failed" && before.status === "waitingLimit") return;
  // Stop button — also done by the CEO, no alert.
  if (after.stopped === true && after.status === "failed" && before.status !== "failed") return;
  // APK / Web live nantar status parat "deployed" — fail zala tar apkUrl / liveAt badalat nahit.
  const released = before.status === "releasing" && after.status === "deployed";
  const wentLive = !!after.liveAt && !(before.liveAt && after.liveAt.isEqual(before.liveAt));
  const title = released
    ? after.apkUrl !== before.apkUrl
      ? "APK tayar"
      : wentLive
        ? "Web live zala"
        : "Release atakla"
    : before.status !== after.status
      ? after.kind === "learn" && after.status === "done"
        ? "Learning finished"
        : NOTIFY[after.status as CeoStatus]
      : undefined;
  if (!title) return;
  await pushTo(after.createdBy, {
    title: `Sarvi · ${title}`,
    body: String(after.command).slice(0, 120),
    link: `/ceo?task=${event.params.id}`,
    tag: `ceo-${event.params.id}`,
  });
});
