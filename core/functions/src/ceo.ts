/**
 * CEO agent — super admin command deto, runner (`ceo-runner/`) kaam karto: Mac var kinva cloud madhe
 * (GitHub Actions `.github/workflows/ceo-task.yml`, panel → Claude account → "Cloud").
 *
 * `ceoTasks/{id}` = ek command; `events` subcollection = sambhashan (tumhi / CEO / system).
 * Panel fakt he callables vaparto; runner Admin SDK ne `needsRunner == true` tasks uchalto.
 * Merge / push / deploy nehmi `approve` nantarch — runner swatahun karat nahi.
 */
import { defineSecret } from "firebase-functions/params";
import { onDocumentUpdated } from "firebase-functions/v2/firestore";

import { pushTo } from "./push.js";
import { callable, db, fail, now, requireSuper, str } from "./shared.js";

export type CeoStatus =
  | "routing"
  | "needsProject"
  | "working"
  | "preview"
  | "deploying"
  | "deployed"
  | "releasing"
  | "rejected"
  | "failed";

type Action = "pick" | "changes" | "approve" | "reject" | "apk" | "live";

/** Konti action kontya status madhun chalte (runner pan hech tapasto). */
const ALLOWED: Record<Action, CeoStatus[]> = {
  pick: ["needsProject"],
  changes: ["preview", "failed", "deployed"],
  approve: ["preview"],
  reject: ["needsProject", "preview", "failed"],
  apk: ["deployed"],
  live: ["deployed"],
};

/** Cloud job suru karayla — fine-grained token (Actions: read/write ya repo var). */
const GITHUB_TOKEN = defineSecret("CEO_GITHUB_TOKEN");
const WORKFLOW_REPO = process.env.CEO_WORKFLOW_REPO ?? "MultiSarv-Main/MultiSarv-Core";
const WORKFLOW_REF = process.env.CEO_WORKFLOW_REF ?? "main";

type Runner = "mac" | "cloud";

/** Panel cha nivad (`ceoSettings/claude.runner`). Cloud la API key lagte — nasel tar Mac. */
async function currentRunner(): Promise<Runner> {
  const d = (await db.collection("ceoSettings").doc("claude").get()).data();
  return d?.runner === "cloud" && d?.hasKey === true ? "cloud" : "mac";
}

/**
 * GitHub Actions job suru. Jamla nahi tar task "failed" + karan — command ranget atkun rahat nahi.
 * Job swatah task `needsRunner` tapasun uchalto (Mac runner `runner: "cloud"` tasks sodto).
 */
async function dispatchCloud(taskId: string, fresh: boolean) {
  const ref = db.collection("ceoTasks").doc(taskId);
  const res = await fetch(`https://api.github.com/repos/${WORKFLOW_REPO}/actions/workflows/ceo-task.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN.value()}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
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

const projectId = (v: unknown) =>
  typeof v === "string" && /^[a-z0-9-]{2,40}$/.test(v) ? v : fail("invalid-argument", "ceoBadProject");

export const ceoCommand = callable<{ command?: string; projectId?: string | null }>(async (req) => {
  const by = await requireSuper(req);
  const command = str(req.data.command, "ceoBadCommand", 3, 4000);
  // Project nivadla nasel tar runner command cha context baghun olkhto.
  const pid = req.data.projectId ? projectId(req.data.projectId) : null;
  if (pid && !(await db.collection("ceoProjects").doc(pid).get()).exists) fail("not-found", "ceoBadProject");

  const runner = await currentRunner();
  const task = db.collection("ceoTasks").doc();
  const batch = db.batch();
  batch.set(task, {
    command,
    projectId: pid,
    runner,
    status: "routing" satisfies CeoStatus,
    pending: null,
    needsRunner: true,
    previewUrl: null,
    apkUrl: null,
    progress: null,
    createdBy: by.uid,
    byName: by.me.name,
    createdAt: now(),
    updatedAt: now(),
  });
  batch.set(task.collection("events").doc(), { role: "you", text: command, at: now() });
  await batch.commit();
  if (runner === "cloud") await dispatchCloud(task.id, true);
  return { id: task.id };
}, [GITHUB_TOKEN]);

export const ceoAction = callable<{ taskId?: string; action?: string; text?: string; projectId?: string }>(async (req) => {
  await requireSuper(req);
  const taskId = str(req.data.taskId, "ceoBadTask", 1, 64);
  const action = req.data.action as Action;
  if (!(action in ALLOWED)) fail("invalid-argument", "ceoBadAction");
  const text = action === "changes" ? str(req.data.text, "ceoBadCommand", 3, 4000) : null;
  const pid = action === "pick" ? projectId(req.data.projectId) : null;

  const ref = db.collection("ceoTasks").doc(taskId);
  const runner = await currentRunner();
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) fail("not-found", "ceoBadTask");
    const t = snap.data()!;
    // Runner adhichi action karat asel tar navin nako — double deploy talto.
    if (t.pending || t.needsRunner) fail("failed-precondition", "ceoBusy");
    if (!ALLOWED[action].includes(t.status)) fail("failed-precondition", "ceoBadAction");
    tx.update(ref, {
      pending: { action, text, projectId: pid },
      needsRunner: true,
      runner,
      ...(pid && { projectId: pid }),
      updatedAt: now(),
    });
    tx.set(ref.collection("events").doc(), { role: "you", action, text: text ?? null, projectId: pid, at: now() });
  });
  if (runner === "cloud") await dispatchCloud(taskId, false);
  return { ok: true };
}, [GITHUB_TOKEN]);

/** Tumchi vaat pahanare status — phone var push (preview tayar, project vicharla, deploy zala, fail). */
const NOTIFY: Partial<Record<CeoStatus, string>> = {
  needsProject: "Konta project? Nivda",
  preview: "Changes tayar — preview bagha",
  deployed: "Deploy purna",
  failed: "Kaam atakla",
};

export const onCeoTaskUpdated = onDocumentUpdated("ceoTasks/{id}", async (event) => {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  if (!before || !after) return;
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
      ? NOTIFY[after.status as CeoStatus]
      : undefined;
  if (!title) return;
  await pushTo(after.createdBy, {
    title: `CEO · ${title}`,
    body: String(after.command).slice(0, 120),
    link: `/ceo?task=${event.params.id}`,
    tag: `ceo-${event.params.id}`,
  });
});
