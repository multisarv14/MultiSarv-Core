/**
 * Cloud cost control (Projects → project → "Cloud cost control"): Pause / Resume the costly resources of a project's
 * Google Cloud project, and unlink / link its billing account. Super admin only, confirmed by typing the project name,
 * never for MultiSarv Core's own project.
 *
 * `cloudCost/{gcpProjectId}` — the state saved before a Pause, the billing account saved before Disable billing, and a
 * lock. `cloudCostLog` — who did what and when. Both are server-only (no client rule).
 *
 * The calls run as the Core functions' own service account; its roles on each project are granted by hand.
 */
import { GoogleAuth } from "google-auth-library";
import { onCall, type CallableRequest } from "firebase-functions/v2/https";

import { billingAccount, label, pauseAll, resumeAll, scanProject, setBillingAccount, type Gcp, type Saved } from "./cloudResources.js";
import { getProject, listProjects, MULTISARV_ID, PROJECT_SECRETS, type CoreProject } from "./projects.js";
import { db, fail, FieldValue, now, projectAllowed, requireSuper, requireSuperForProject, str } from "./shared.js";

/** MultiSarv Core's own Google Cloud project: none of these actions may ever touch it. */
export const CORE_GCP_PROJECT = "multisarv-core";
/** MultiSarv Core's web app is hosted in this project (`ceo-runner/projects.json`), so the page warns about it. */
const CORE_WEB_HOST = "noai-17bdc";
const PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
/** A lock older than the function timeout belongs to a run that died. */
const LOCK_MS = 10 * 60_000;
const TIMEOUT_S = 540;

const gauth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

const gcp: Gcp = async (method, url, body) => {
  try {
    const client = await gauth.getClient();
    const res = await client.request({ url, method, data: body, validateStatus: () => true, timeout: 30_000 });
    if (res.status >= 300) console.error("cloud cost", method, url, res.status, JSON.stringify(res.data).slice(0, 500));
    return { status: res.status, data: res.data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "network";
    console.error("cloud cost", method, url, message);
    return { status: 0, data: { error: { message } } };
  }
};

const stateRef = (gcpId: string) => db.collection("cloudCost").doc(gcpId);
const logs = () => db.collection("cloudCostLog");

const isProtected = (gcpId: string) => gcpId === CORE_GCP_PROJECT || gcpId === process.env.GCLOUD_PROJECT;

/** The Google Cloud project behind a Core project, or null when it is not connected. */
async function gcpProjectOf(p: CoreProject): Promise<string | null> {
  let id: unknown;
  if (p.builtIn) id = JSON.parse(p.key!.value()).project_id;
  else {
    const d = (await db.collection("projects").doc(p.id).get()).data();
    id = d?.connected === true ? d.firebase?.projectId : null;
  }
  return typeof id === "string" && PROJECT_ID.test(id) ? id : null;
}

/**
 * Every check for reading or acting: super admin, project access, not MultiSarv Core, connected, and access to every
 * other project that lives in the same Google Cloud project (they are stopped too).
 */
async function target(req: CallableRequest<{ id?: string }>) {
  await requireSuper(req);
  const id = str(req.data.id, "unknownProject", 2, 30);
  if (id === MULTISARV_ID) fail("permission-denied", "cloudCoreProtected");
  const by = await requireSuperForProject(req, id);
  const project = await getProject(id);
  if (!project) fail("not-found", "unknownProject");
  const gcpId = await gcpProjectOf(project!);
  if (!gcpId) fail("failed-precondition", "cloudNotConnected");
  if (isProtected(gcpId!)) fail("permission-denied", "cloudCoreProtected");

  const others = (await listProjects()).filter((p) => p.id !== id);
  const ids = await Promise.all(others.map((p) => gcpProjectOf(p).catch(() => null)));
  const shared = others.filter((_, i) => ids[i] === gcpId);
  if (shared.some((p) => !projectAllowed(by.me, p.id))) fail("permission-denied", "cloudSharedDenied");
  return { by, project: project!, gcpId: gcpId!, shared: shared.map((p) => p.name) };
}

type Target = Awaited<ReturnType<typeof target>>;
type Action = "pause" | "resume" | "billingDisable" | "billingEnable";
interface Outcome {
  result: "success" | "partial" | "failed";
  detail: string[];
}

/** Confirmation, lock and log around one action. The log entry is written before anything is touched. */
async function act(req: CallableRequest<{ id?: string; confirm?: string }>, action: Action, run: (t: Target) => Promise<Outcome>) {
  const t = await target(req);
  if (typeof req.data.confirm !== "string" || req.data.confirm.trim() !== t.project.name.trim()) fail("invalid-argument", "cloudConfirmName");

  const ref = stateRef(t.gcpId);
  await db.runTransaction(async (tx) => {
    const busy = (await tx.get(ref)).get("busyAt") as number | undefined;
    if (busy && Date.now() - busy < LOCK_MS) fail("failed-precondition", "cloudBusy");
    tx.set(ref, { busyAt: Date.now() }, { merge: true });
  });
  try {
    const entry = await logs().add({
      uid: t.by.uid,
      email: t.by.me.email,
      name: t.by.me.name,
      projectId: t.project.id,
      projectName: t.project.name,
      gcpProjectId: t.gcpId,
      action,
      at: now(),
      result: "started",
      detail: [],
    });
    let out: Outcome;
    try {
      out = await run(t);
    } catch (err) {
      console.error("cloud cost", action, t.gcpId, (err as Error).message);
      out = { result: "failed", detail: [(err as Error).message] };
    }
    await entry.update({ result: out.result, detail: out.detail.slice(0, 100), finishedAt: now() });
    return out;
  } finally {
    await ref.set({ busyAt: FieldValue.delete() }, { merge: true });
  }
}

const outcome = (failures: string[], total: number, notes: string[] = []): Outcome => ({
  result: !failures.length ? "success" : failures.length < total ? "partial" : "failed",
  detail: [...failures, ...notes],
});

const options = { invoker: "public" as const, secrets: PROJECT_SECRETS, timeoutSeconds: TIMEOUT_S };
const deadline = () => ({ deadline: Date.now() + (TIMEOUT_S - 60) * 1000 });

/** What the card shows. `scan: true` also lists what Pause would stop (nothing is changed). */
export const cloudCostStatus = onCall<{ id?: string; scan?: boolean }>(options, async (req) => {
  const t = await target(req);
  if (req.data.scan === true) {
    try {
      const { resources, skipped } = await scanProject(gcp, t.gcpId);
      return { scan: { resources: resources.map(label), skipped } };
    } catch (err) {
      return { scan: { resources: [], skipped: [], error: (err as Error).message } };
    }
  }
  const [state, history, billing] = await Promise.all([
    stateRef(t.gcpId).get(),
    logs().where("gcpProjectId", "==", t.gcpId).get(),
    billingAccount(gcp, t.gcpId).then(
      (account) => ({ enabled: !!account, error: null as string | null }),
      (err: Error) => ({ enabled: null, error: err.message }),
    ),
  ]);
  const paused = ((state.get("resources") as Saved[] | undefined) ?? []).map(label);
  return {
    gcpProjectId: t.gcpId,
    shared: t.shared,
    hostsCoreWeb: t.gcpId === CORE_WEB_HOST,
    paused,
    billing,
    canEnableBilling: !!state.get("billingAccount"),
    busy: Date.now() - Number(state.get("busyAt") ?? 0) < LOCK_MS,
    log: history.docs
      .map((d) => ({
        id: d.id,
        who: String(d.get("name") || d.get("email")),
        project: String(d.get("projectName")),
        action: d.get("action") as Action,
        result: String(d.get("result")),
        detail: (d.get("detail") as string[]) ?? [],
        at: (d.get("at")?.toMillis?.() as number) ?? null,
      }))
      .sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
      .slice(0, 30),
  };
});

export const cloudPause = onCall<{ id?: string; confirm?: string }>(options, (req) =>
  act(req, "pause", async (t) => {
    const ref = stateRef(t.gcpId);
    // A second Pause would save the stopped state over the real one.
    if (((await ref.get()).get("resources") as Saved[] | undefined)?.length) return { result: "failed", detail: ["Already paused. Resume it first."] };
    const { resources, skipped } = await scanProject(gcp, t.gcpId);
    if (!resources.length) return { result: "success", detail: ["Nothing was running that Pause can stop.", ...skipped] };
    // Saved before the first stop, so a run that dies half way can still be resumed.
    await ref.set({ resources, pausedAt: now(), pausedBy: t.by.uid }, { merge: true });
    const failures = await pauseAll(gcp, resources, deadline());
    return outcome(failures, resources.length, skipped);
  }),
);

export const cloudResume = onCall<{ id?: string; confirm?: string }>(options, (req) =>
  act(req, "resume", async (t) => {
    const ref = stateRef(t.gcpId);
    const saved = ((await ref.get()).get("resources") as Saved[] | undefined) ?? [];
    if (!saved.length) return { result: "failed", detail: ["Nothing is saved to resume."] };
    const { failures, gone, left } = await resumeAll(gcp, saved, deadline());
    await ref.set({ resources: left, resumedAt: now(), resumedBy: t.by.uid }, { merge: true });
    return outcome(failures, saved.length, gone);
  }),
);

export const cloudBillingDisable = onCall<{ id?: string; confirm?: string }>(options, (req) =>
  act(req, "billingDisable", async (t) => {
    const account = await billingAccount(gcp, t.gcpId);
    if (!account) return { result: "failed", detail: ["Billing is already disabled."] };
    // Saved first: without it Core could not link the same account again.
    await stateRef(t.gcpId).set({ billingAccount: account, billingDisabledAt: now(), billingDisabledBy: t.by.uid }, { merge: true });
    await setBillingAccount(gcp, t.gcpId, "");
    return { result: "success", detail: [`Unlinked ${account}`] };
  }),
);

export const cloudBillingEnable = onCall<{ id?: string; confirm?: string }>(options, (req) =>
  act(req, "billingEnable", async (t) => {
    const account = (await stateRef(t.gcpId).get()).get("billingAccount") as string | undefined;
    if (!account) return { result: "failed", detail: ["Core has no saved billing account for this project. Link it in the Google Cloud console."] };
    if (await billingAccount(gcp, t.gcpId)) return { result: "failed", detail: ["Billing is already enabled."] };
    await setBillingAccount(gcp, t.gcpId, account);
    return { result: "success", detail: [`Linked ${account}`] };
  }),
);
