import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { toDate, useSession } from "@/context/session";
import { callCore, core, errorMessage, storageFor } from "@/lib/firebase";

import { tabOfTicket, type Ticket, type TicketStatus, type TicketTab } from "./tickets";
import { brandName } from "@/lib/brandName";

/** Core `ceoTasks` — CEO agent la dilele commands. Writes `ceoCommand` / `ceoAction` ani cloud job (GitHub Actions). */
export type CeoStatus =
  | "routing"
  | "needsProject"
  | "working"
  | "preview"
  /** Approved after UAT — waits for the project's "Deploy approved" button (nothing merged yet). */
  | "approved"
  | "deploying"
  | "deployed"
  | "releasing"
  | "rejected"
  | "failed"
  /** Claude usage limit reached — Sarvi restarts by itself after `limitResetAt` (never deploys). */
  | "waitingLimit"
  /** DEV-000260: Sarvi asked a question mid-work (`askCeo`) and waits; the answer continues the same work. */
  | "waitingYou"
  | "done";

export type CeoAction = "pick" | "changes" | "approve" | "retryDeploy" | "deployApproved" | "reject" | "apk" | "live" | "cancel" | "retryNow" | "discardFile" | "stop";

/** Models / effort levels Sarvi accepts (server + runner use the same lists). `null` = Claude Code's own default. */
export const CEO_MODELS = [
  // Labels are the family only. The version is added from what Sarvi really ran: `useModelVersions` below.
  { id: "sonnet", label: "Sonnet" },
  { id: "opus", label: "Opus" },
  { id: "fable", label: "Fable" },
] as const;

/** "claude-sonnet-5-6" → "Sonnet 5.6" (display only; a date suffix is ignored). */
export const prettyModel = (id: string) => {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : id;
};
export const CEO_EFFORTS = [
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
] as const;
export interface CeoPick {
  model: string | null;
  effort: string | null;
}

/**
 * Sarvi task status → the ticket status shown for it. Dev / Client tickets and Sarvi tasks share one
 * status vocabulary (Open, In Process, UAT - Testing, Ready for Approval, Approved, Live, Closed, Hold). Display only — the stored `status` is unchanged.
 * Keep in sync with `ceoTicketStatus` in mobile/lib/data/ceo_repository.dart.
 */
export const CEO_TICKET_STATUS: Record<CeoStatus, TicketStatus> = {
  routing: "open",
  needsProject: "open",
  working: "inProcess",
  deploying: "inProcess",
  releasing: "inProcess",
  // Preview = Sarvi tested it and posted the report (DEV-000179) → waiting for the owner's approval.
  preview: "readyForApproval",
  approved: "approved",
  deployed: "live",
  // Sarvi only answered (no code): the owner reads it in UAT - Testing. A discarded task is closed (cancelled).
  done: "uat",
  rejected: "closed",
  failed: "hold",
  // Own label in the Sarvi views ("Waiting for limit reset · time"); the ticket stays In Process, never Hold.
  waitingLimit: "inProcess",
  // DEV-000260: Sarvi's question mid-work — the ticket is Hold - Waiting for you (own label "Waiting for your answer" here).
  waitingYou: "hold",
};

/**
 * DEV-000192: the tab (and status label) a Sarvi task shows — ONE source with the ticket lists. A task that has a ticket
 * follows that ticket's status (a Closed ticket is Closed here too, a ticket on Hold is Hold even if the task still
 * says approved); a task without a ticket falls back to its own status.
 * Keep in sync with `ceoTaskTab` in mobile/lib/data/ceo_repository.dart.
 */
export function taskTab(task: CeoTask, ticket?: Ticket | null): TicketTab {
  if (ticket) return tabOfTicket(ticket);
  if (task.status === "rejected") return "discarded";
  // Chats that are not commands (add / new project, learn) have no ticket: finished = Live, running = In Process, the rest Open.
  if (task.kind !== "command") return task.status === "done" || task.status === "deployed" ? "live" : CEO_TICKET_STATUS[task.status] === "inProcess" ? "inProcess" : "open";
  return CEO_TICKET_STATUS[task.status];
}

/** Runner kaam karat aahe — buttons band. */
export const CEO_BUSY: CeoStatus[] = ["routing", "working", "deploying", "releasing"];

export interface CeoProject {
  id: string;
  name: string;
  type: "web" | "mobile" | "webMobile" | "backend";
  context: string;
  branch: string;
  github: string | null;
  web: boolean;
  mobile: boolean;
}

export interface CeoTask {
  id: string;
  command: string;
  projectId: string | null;
  /** Dev ticket raised for this command (e.g. DEV-000045). `null` = none. */
  ticketId: string | null;
  /** The thread holds a Sarvi chat kept for Master: nobody else may read it (firestore.rules) or write in it. */
  masterChat: boolean;
  /** Name of the admin who started the task (author of the first message). */
  byName: string | null;
  /** DEV-000265: uid of the admin who started it (to open the newest chat of this user). */
  createdBy: string | null;
  /** `command` · `addProject` (juna repo) · `newProject`. */
  kind: "command" | "addProject" | "newProject" | "learn";
  /** Cost (USD) Claude reported for a `learn` run. `null` = not reported — never estimated. */
  costUsd: number | null;
  /** DEV-000172: total Claude time (ms) and number of agent runs of this task, summed over its rounds. `null` = not recorded. */
  agentMs: number | null;
  agentRuns: number | null;
  /** Panel choices for the run (`null` = default). */
  model: string | null;
  effort: string | null;
  /** Model name Claude reported for the last run (display only; may be null). */
  modelUsed: string | null;
  /** Stop button pressed, the runner has not ended the run yet. */
  stopRequested: boolean;
  /** DEV-000231: Sarvi asked a yes / no question and waits — only Master may answer it (server `questionOpen`). */
  asking: boolean;
  /** DEV-000260: Sarvi's open question (risky step / decision), shown plainly with Yes / No. `null` = none. */
  askCeo: string | null;
  status: CeoStatus;
  /** Cloud job ne ajun uchalli nahi. */
  waiting: boolean;
  match: { confidence: number; reason: string; candidates: string[] } | null;
  previewUrl: string | null;
  apkUrl: string | null;
  /** Production web / APK release time (set by the runner). */
  liveAt: Date | null;
  apkAt: Date | null;
  /** Merged but not released yet. `null` = old task, unknown. */
  webPending: boolean | null;
  apkPending: boolean | null;
  /** When the runner merged it (used to tell old tasks that a later release already shipped). */
  deployedAt: Date | null;
  /** Manual steps Sarvi listed at preview; "Deploy approved" asks the CEO to confirm them (DEV-000168). */
  manualSteps: string[];
  /** Rules deploy commands held back at "Deploy" — "Web live" publishes them with the website (DEV-000168). */
  heldDeploy: string[];
  /** DEV-000171: 2-line summary of a finished task (what was done, files, outcome). The CEO can correct it. */
  summary: string | null;
  summaryEdited: boolean;
  /** DEV-000252: plain-language "What changed" of the preview. `null` = not written. */
  changeSummary?: string | null;
  /** Deploy queue (approved / deploying): number in the project's current queue (1..N), Sarvi's one-line reason, and the ticket being deployed now. */
  queuePos: number | null;
  queueReason: string | null;
  /** `deploying` and its turn has come (the others of the batch wait). */
  deployCurrent: boolean;
  progress: string | null;
  /** DEV-000259: Sarvi's work as a plain checklist ("Reading the code" · done). Kept after the run. */
  steps: CeoStep[];
  /** `waitingLimit`: when Claude said the limit resets (shown in IST). `null` = not reported. */
  limitResetAt: Date | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type CeoStepState = "done" | "doing" | "todo" | "failed";
export interface CeoStep {
  text: string;
  state: CeoStepState;
}

/** Command sobat jodleli file (Storage `ceo/{uid}/{batch}/{naav}`). */
export interface CeoFile {
  path: string;
  name: string;
  type: string;
  size: number;
}

export interface CeoEvent {
  id: string;
  role: "you" | "ceo" | "system";
  files: CeoFile[];
  text: string | null;
  action: CeoAction | null;
  projectId: string | null;
  link: string | null;
  error: boolean;
  /** Who sent it (set on messages from a ticket comment or an action); older messages fall back to the task owner. */
  byName: string | null;
  at: Date | null;
  /** DEV-000246: Sarvi asks "shall I start this?" — Yes / No show while it is the last message. */
  ask?: boolean;
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);

/** DEV-000258: a message that waits for Sarvi (saved on the server). */
export interface CeoQueued {
  id: string;
  text: string;
  byName: string | null;
}
const STEP_STATES: CeoStepState[] = ["done", "doing", "todo", "failed"];
const toSteps = (v: unknown): CeoStep[] =>
  Array.isArray(v)
    ? v.flatMap((x) => {
        const o = (x ?? {}) as Record<string, unknown>;
        const state = STEP_STATES.includes(o.state as CeoStepState) ? (o.state as CeoStepState) : "todo";
        return typeof o.text === "string" && o.text.trim() ? [{ text: o.text.trim(), state }] : [];
      })
    : [];

const toTask = (id: string, d: Record<string, unknown>): CeoTask => ({
  id,
  command: String(d.command ?? ""),
  masterChat: d.masterChat === true,
  projectId: str(d.projectId),
  ticketId: str(d.ticketId),
  byName: str(d.byName),
  createdBy: str(d.createdBy),
  status: (d.status as CeoStatus) ?? "routing",
  kind: d.kind === "addProject" || d.kind === "newProject" || d.kind === "learn" ? d.kind : "command",
  costUsd: typeof d.costUsd === "number" ? d.costUsd : null,
  agentMs: typeof d.agentMs === "number" ? d.agentMs : null,
  agentRuns: typeof d.agentRuns === "number" ? d.agentRuns : null,
  model: str(d.model),
  effort: str(d.effort),
  modelUsed: str(d.modelUsed),
  stopRequested: d.stopRequested === true,
  asking: ((d.status === "waitingYou" || d.status === "failed") && !!d.askCeo) || (d.status === "done" && !!d.blockedCommand),
  askCeo: d.status === "waitingYou" || d.status === "failed" ? str(d.askCeo) : null,
  waiting: d.needsRunner === true,
  match: (d.match as CeoTask["match"]) ?? null,
  previewUrl: str(d.previewUrl),
  apkUrl: str(d.apkUrl),
  liveAt: toDate(d.liveAt),
  apkAt: toDate(d.apkAt),
  webPending: typeof d.webPending === "boolean" ? d.webPending : null,
  apkPending: typeof d.apkPending === "boolean" ? d.apkPending : null,
  deployedAt: toDate(d.deployedAt),
  manualSteps: strList(d.manualSteps),
  heldDeploy: strList(d.heldDeploy),
  summary: str(d.summary),
  summaryEdited: d.summaryEdited === true,
  changeSummary: str(d.changeSummary),
  queuePos: typeof d.queuePos === "number" ? d.queuePos : null,
  queueReason: str(d.queueReason),
  // Only a batch ticket waiting for its turn has `false`; a single deploy has no flag and is "deploying now".
  deployCurrent: d.deployCurrent !== false,
  progress: str(d.progress),
  steps: toSteps(d.steps),
  limitResetAt: toDate(d.limitResetAt),
  createdAt: toDate(d.createdAt),
  updatedAt: toDate(d.updatedAt),
});

/**
 * Old deployed tasks have no webPending / apkPending flag and were never stamped liveAt / apkAt, so they looked
 * "not released" forever (stuck in Pending deploy). A release ships everything merged before it, so such a task is
 * released once any task of the same project went live / got an APK after this one was merged.
 * Keep in sync with `resolveLegacyRelease` in mobile/lib/data/ceo_repository.dart.
 */
function resolveLegacyRelease(tasks: CeoTask[]): CeoTask[] {
  const at = (t: CeoTask) => (t.deployedAt ?? t.updatedAt ?? t.createdAt)?.getTime() ?? 0;
  const lastLive = new Map<string, number>();
  const lastApk = new Map<string, number>();
  for (const t of tasks) {
    if (!t.projectId) continue;
    if (t.liveAt) lastLive.set(t.projectId, Math.max(lastLive.get(t.projectId) ?? 0, t.liveAt.getTime()));
    if (t.apkAt) lastApk.set(t.projectId, Math.max(lastApk.get(t.projectId) ?? 0, t.apkAt.getTime()));
  }
  return tasks.map((t) => {
    if (t.status !== "deployed" || !t.projectId) return t;
    const web = t.webPending === null && !t.liveAt && (lastLive.get(t.projectId) ?? 0) >= at(t);
    const apk = t.apkPending === null && !t.apkAt && (lastApk.get(t.projectId) ?? 0) >= at(t);
    return web || apk ? { ...t, webPending: web ? false : t.webPending, apkPending: apk ? false : t.apkPending } : t;
  });
}

/** Rules deploy nastil tar permission-denied — chupchap rikama nako, toast dakhva. */
const showError = (err: unknown) => toast.error(errorMessage(err), { id: "ceo-live" });

function useLive<T>(subscribe: (set: (v: T) => void) => () => void, deps: unknown[]): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    setValue(null);
    return subscribe(setValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** Only Master reads the Sarvi collections directly; everyone else is limited to their Project Access (rules + server). */
const useIsMaster = () => {
  const s = useSession();
  return s.status === "ready" && s.profile.role === "master";
};

const toCeoProject = (id: string, x: Record<string, unknown>): CeoProject => ({
  id,
  name: brandName(String(x.name ?? id)),
  type: x.type as CeoProject["type"],
  context: String(x.context ?? ""),
  branch: String(x.branch ?? "main"),
  github: str(x.github),
  web: x.web === true,
  mobile: x.mobile === true,
});

export const useCeoProjects = () => {
  const master = useIsMaster();
  return useLive<CeoProject[]>(
    (set) => {
      if (master)
        return onSnapshot(collection(core().db, "ceoProjects"), (snap) =>
          set(snap.docs.map((d) => toCeoProject(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name))),
          showError,
        );
      // Not Master: the server returns only the Sarvi projects in this user's Project Access.
      let alive = true;
      const load = () =>
        callCore<Record<string, unknown>[]>("ceoProjectList", {})
          .then((rows) => alive && set(rows.map((r) => toCeoProject(String(r.id), r)).sort((a, b) => a.name.localeCompare(b.name))))
          .catch(showError);
      load();
      window.addEventListener("focus", load);
      return () => {
        alive = false;
        window.removeEventListener("focus", load);
      };
    },
    [master],
  );
};

/**
 * DEV-000265: Sarvi's reply while it is being written (word by word, as in Claude). `key` = the chat id of a new chat,
 * or `task-<id>` for a task's chat; null = not listening (Sarvi is not replying).
 */
export function useSarviDraft(key: string | null): string {
  const s = useSession();
  const uid = s.status === "ready" ? s.profile.uid : null;
  const [text, setText] = useState("");
  useEffect(() => {
    setText("");
    if (!key || !uid) return;
    return onSnapshot(
      doc(core().db, "sarviDrafts", `${uid}_${key}`),
      (snap) => setText(snap.exists() ? String(snap.get("text") ?? "") : ""),
      () => setText(""),
    );
  }, [key, uid]);
  return text;
}

/** One chat by id — for a chat opened from a link or a row that is older than the newest `max` of the list. */
export const useCeoTask = (id: string | null) =>
  useLive<CeoTask | null>(
    (set) => {
      if (!id) return () => {};
      return onSnapshot(
        doc(core().db, "ceoTasks", id),
        (snap) => set(snap.exists() ? resolveLegacyRelease([toTask(snap.id, snap.data())])[0] : null),
        () => set(null),
      );
    },
    [id],
  );

/**
 * Model picker labels with the version Sarvi REALLY ran: the runner passes only the alias (sonnet / opus / fable) and
 * stores the model id Claude reported (`modelUsed`) on the task. For each alias the newest task that used it gives the
 * version. An alias that has not run yet shows the family name only (no guessed version).
 */
export function useModelVersions(): Record<string, string> {
  const tasks = useCeoTasks(60);
  const out: Record<string, string> = {};
  for (const task of tasks ?? []) {
    if (task.model && task.modelUsed && !out[task.model]) out[task.model] = prettyModel(task.modelUsed);
  }
  return out;
}

/** Newest `max` chats; the chat list raises `max` to load older ones. */
export const useCeoTasks = (max = 200) => {
  const master = useIsMaster();
  return useLive<CeoTask[]>(
    (set) => {
      if (master)
        return onSnapshot(query(collection(core().db, "ceoTasks"), orderBy("createdAt", "desc"), limit(max)), (snap) =>
          set(resolveLegacyRelease(snap.docs.map((d) => toTask(d.id, d.data())))),
          showError,
        );
      // Not Master: one query per allowed project (rules only allow a query that names its project), merged newest first.
      let alive = true;
      const offs: (() => void)[] = [];
      const rows = new Map<string, CeoTask[]>();
      callCore<{ id: string }[]>("ceoProjectList", {})
        .then((projects) => {
          if (!alive) return;
          if (!projects.length) return set([]);
          for (const p of projects)
            offs.push(
              onSnapshot(
                query(collection(core().db, "ceoTasks"), where("projectId", "==", p.id), orderBy("createdAt", "desc"), limit(max)),
                (snap) => {
                  rows.set(p.id, snap.docs.map((d) => toTask(d.id, d.data())));
                  const all = [...rows.values()].flat().sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
                  set(resolveLegacyRelease(all.slice(0, max)));
                },
                showError,
              ),
            );
        })
        .catch(showError);
      return () => {
        alive = false;
        offs.forEach((f) => f());
      };
    },
    [master, max],
  );
};

/** `hidden`: a Master-only thread and the reader is not Master — nothing is asked for (the rules would refuse). */
/**
 * DEV-000258: messages sent while Sarvi works or replies — saved on the server (`ceoTasks/{id}/pending`) and talked
 * over together when Sarvi is free. Oldest first.
 */
export const useCeoPending = (taskId: string, hidden = false) =>
  useLive<CeoQueued[]>(
    (set) => {
      if (hidden) {
        set([]);
        return () => {};
      }
      return onSnapshot(query(collection(core().db, "ceoTasks", taskId, "pending"), orderBy("at", "asc")), (snap) =>
        set(snap.docs.map((d) => ({ id: d.id, text: str(d.get("text")) ?? "", byName: str(d.get("byName")) }))), showError);
    },
    [taskId, hidden],
  );

export const useCeoEvents = (taskId: string, hidden = false) =>
  useLive<CeoEvent[]>(
    (set) => {
      if (hidden) {
        set([]);
        return () => {};
      }
      return onSnapshot(query(collection(core().db, "ceoTasks", taskId, "events"), orderBy("at", "asc")), (snap) =>
        set(
          snap.docs.map((d) => {
            const e = d.data();
            return {
              id: d.id,
              role: e.role,
              text: str(e.text),
              action: (e.action as CeoAction) ?? null,
              projectId: str(e.projectId),
              link: str(e.link),
              files: Array.isArray(e.files) ? (e.files as CeoFile[]) : [],
              error: e.error === true,
              ask: e.ask === true,
              byName: str(e.byName),
              at: toDate(e.at),
            };
          }),
        ),
        showError,
      );
    },
    [taskId, hidden],
  );

/** The newest error line in a task's thread (what Sarvi wrote when it failed). `""` = none recorded, `null` = still loading. */
export const useCeoLastError = (taskId: string, hidden = false) =>
  useLive<string>(
    (set) => {
      if (hidden) return () => {};
      return onSnapshot(
        query(collection(core().db, "ceoTasks", taskId, "events"), orderBy("at", "desc"), limit(10)),
        (snap) => set(str(snap.docs.find((d) => d.get("error") === true)?.get("text")) ?? ""),
        showError,
      );
    },
    [taskId, hidden],
  );

/** One changed file of a task. `live` = from the agent's edits while it works; `final` = real git diff (review). */
export interface CeoChange {
  path: string;
  state: "live" | "final";
  status: "added" | "modified" | "deleted";
  add: number;
  del: number;
  edits: number;
  binary: boolean;
  /** Unified diff (`final`) or the last `- old / + new` snippet (`live`). */
  patch: string;
}

export const useCeoChanges = (taskId: string) =>
  useLive<CeoChange[]>(
    (set) =>
      onSnapshot(collection(core().db, "ceoTasks", taskId, "changes"), (snap) =>
        set(
          snap.docs
            .map((d) => {
              const c = d.data();
              return {
                path: String(c.path ?? ""),
                state: c.state === "final" ? ("final" as const) : ("live" as const),
                status: c.status === "added" || c.status === "deleted" ? (c.status as CeoChange["status"]) : ("modified" as const),
                add: Number(c.add) || 0,
                del: Number(c.del) || 0,
                edits: Number(c.edits) || 0,
                binary: c.binary === true,
                patch: typeof c.patch === "string" ? c.patch : "",
              };
            })
            .sort((a, b) => a.path.localeCompare(b.path)),
        ),
        showError,
      ),
    [taskId],
  );

/**
 * DEV-000246: one message to Sarvi — new chat (`chatId`; `taskId` in the answer = a yes created the ticket) or the chat
 * of an existing task (`taskId` in; `started` = a yes sent the work to Sarvi).
 * DEV-000264: `files` = what was attached to this message (uploaded first with `uploadCeoFiles`); Sarvi reads pictures,
 * PDFs and text files while it talks, and every file of the talk goes with the work its yes starts.
 */
export const discussCeo = (
  data: { chatId?: string; taskId?: string; text?: string; flush?: boolean; removeQueued?: string; projectId?: string | null; files?: CeoFile[]; fileNames?: string[]; voice?: boolean; startAfterReset?: boolean },
  pick?: CeoPick,
) =>
  callCore<{ reply: string; asked: boolean; ready: boolean; taskId?: string; started?: boolean; queued?: boolean; empty?: boolean }>(
    "ceoDiscuss",
    {
      ...data,
      ...(pick?.model && { model: pick.model }),
      ...(pick?.effort && { effort: pick.effort }),
    },
    // DEV-000265: Master's Sarvi looks in code, data and logs before answering, which can take a few minutes.
    { timeout: 300_000 },
  );

/** DEV-000258: a saved talk of the Sarvi page (new chat), newest first. */
export interface CeoSavedChat {
  chatId: string;
  title: string;
  projectId: string | null;
  updatedAt: number;
  startedTaskId: string | null;
  /** DEV-000265: the Dev ticket the talk raised (it stays in the list with this chip; a tap opens the task chat). */
  ticketId?: string | null;
  waiting: number;
  /** DEV-000265: pinned as a topic (top of the list, its own notes). */
  topic?: boolean;
}

/** DEV-000258: the signed-in user's own saved talks. */
export const listCeoChats = () => callCore<{ chats: CeoSavedChat[] }>("ceoDiscussChats", {}).then((r) => r.chats);

/** DEV-000265: an open item from chat (Sarvi's task list): not a ticket, not finished in one reply. */
export interface SarviTodo {
  id: string;
  title: string;
  state: "waitingYou" | "waitingOther" | "working" | "blocked" | "done";
  note: string;
  chat: string | null;
  updatedAt: number;
}
export const listSarviTodos = () => callCore<{ items: SarviTodo[] }>("ceoTodos", {}).then((r) => r.items);
export const setSarviTodo = (id: string, state: SarviTodo["state"]) => callCore<{ ok: boolean }>("ceoTodoSet", { id, state });

/** DEV-000265: pin a talk as a topic (top of the list, Sarvi keeps notes for it) or unpin it. */
export const setCeoChatTopic = (chatId: string, topic: boolean) => callCore<{ ok: boolean }>("ceoDiscussTopic", { chatId, topic });

/** DEV-000265 (gap 6): a document or page Sarvi made in a chat. */
export type SarviDoc = { id: string; kind: "doc" | "page"; title: string; body: string; updatedAt: number; versions: number };
export const getSarviDoc = (id: string) => callCore<SarviDoc>("ceoDoc", { id });

/** DEV-000265: "Delete chat": the talk leaves the owner's list (kept hidden on the server, never lost). */
export const deleteCeoChat = (chatId: string) => callCore<{ ok: boolean }>("ceoDiscussDelete", { chatId });

/** DEV-000258: one saved talk, to open it again. DEV-000265: with its title, ticket and each message's time (millis). */
export const loadCeoChat = (chatId: string) =>
  callCore<{
    messages: { id: string; you: boolean; text: string; at?: number | null; files?: CeoFile[] }[];
    title?: string;
    ticketId?: string | null;
    asked: { ready: boolean } | null;
    projectId: string | null;
    startedTaskId: string | null;
    waiting: number;
    replying: boolean;
  }>("ceoDiscussLoad", { chatId });

/** DEV-000265: the Sarvi chat this user had open last — `admins/{uid}/prefs/sarviLast` (firestore.rules), same as the app. */
export type SarviLast = { kind: "task" | "talk"; id: string };
const lastRef = () => {
  const uid = core().auth.currentUser?.uid;
  return uid ? doc(core().db, "admins", uid, "prefs", "sarviLast") : null;
};
export async function readSarviLast(): Promise<SarviLast | null> {
  const ref = lastRef();
  if (!ref) return null;
  const d = (await getDoc(ref)).data();
  return (d?.kind === "task" || d?.kind === "talk") && typeof d.id === "string" && d.id ? { kind: d.kind, id: d.id } : null;
}
let lastSaved = "";
/** Remembers the open chat (best effort: a failed write only means the next open falls back to the newest chat). */
export function saveSarviLast(kind: SarviLast["kind"], id: string) {
  const ref = lastRef();
  const key = `${ref?.path}|${kind}|${id}`;
  if (!ref || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || key === lastSaved) return;
  lastSaved = key;
  setDoc(ref, { kind, id, at: serverTimestamp() }).catch(() => {
    lastSaved = "";
  });
}

/** Storage rules sobat same. */
export const CEO_MAX_FILE = 25 * 1024 * 1024;
export const CEO_MAX_FILES = 10;

/** Files Storage var (`ceo/{uid}/{batch}/…`) — command / reply sobat path pathavto. */
export async function uploadCeoFiles(files: File[]): Promise<CeoFile[]> {
  const uid = core().auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const { storage, ref, uploadBytes } = await storageFor();
  return Promise.all(
    files.map(async (f, i) => {
      const safe = `${i}-${f.name.replace(/[^\w.\-() ]+/g, "_").slice(-120) || "file"}`;
      const path = `ceo/${uid}/${batch}/${safe}`;
      const type = f.type || "application/octet-stream";
      await uploadBytes(ref(storage, path), f, { contentType: type });
      return { path, name: f.name, type, size: f.size };
    }),
  );
}

/** Jodleli file ughadnyasathi link. */
export async function ceoFileUrl(path: string) {
  const { storage, ref, getDownloadURL } = await storageFor();
  return getDownloadURL(ref(storage, path));
}

/** DEV-000171: the CEO corrects the summary Sarvi saved on a finished task. */
export const saveCeoSummary = (taskId: string, text: string) => callCore("ceoTaskSummary", { taskId, text });

export const ceoAction = (taskId: string, action: CeoAction, extra: { text?: string; projectId?: string; files?: CeoFile[]; model?: string; effort?: string; voice?: boolean; startAfterReset?: boolean } = {}) =>
  callCore("ceoAction", { taskId, action, ...extra, ...(extra.files && !extra.files.length && { files: undefined }) });

/**
 * Position of every task in its project's deploy queue: 1..N, no gaps. The running ticket is first, then the stored
 * order (`queuePos`, written by the server from Sarvi's / the owner's order); a task without a number yet (approved
 * before the queue existed) goes by its last update, oldest first. Same rule as the server (`deployQueue.ts`).
 */
export function queuePositions(tasks: CeoTask[]): Map<string, { pos: number; total: number }> {
  const out = new Map<string, { pos: number; total: number }>();
  const byProject = new Map<string, CeoTask[]>();
  for (const t of tasks) {
    if (t.kind !== "command" || !t.projectId || (t.status !== "approved" && t.status !== "deploying")) continue;
    byProject.set(t.projectId, [...(byProject.get(t.projectId) ?? []), t]);
  }
  for (const list of byProject.values()) {
    list
      .sort(
        (a, b) =>
          Number(b.status === "deploying" && b.deployCurrent) - Number(a.status === "deploying" && a.deployCurrent) ||
          Number(b.status === "deploying") - Number(a.status === "deploying") ||
          (a.queuePos ?? Infinity) - (b.queuePos ?? Infinity) ||
          (a.updatedAt?.getTime() ?? 0) - (b.updatedAt?.getTime() ?? 0),
      )
      .forEach((t, i) => out.set(t.id, { pos: i + 1, total: list.length }));
  }
  return out;
}

/** The owner moves a waiting ticket to position `to` (1-based) in the project's deploy queue. */
export const ceoQueueMove = (taskId: string, to: number) => callCore<{ ok: boolean }>("ceoQueueMove", { taskId, to });

/** "Deploy approved (N)" — deploys the project's approved tasks one at a time, in queue order (rebase on latest main, check, push, backend deploy). */
/** `confirmSteps`: the CEO saw and confirmed the batch's manual steps (required when any task has them). */
export const ceoDeployApproved = (projectId: string, confirmSteps = false) =>
  callCore<{ ok: boolean; count: number }>("ceoDeployApproved", { projectId, ...(confirmSteps && { confirmSteps: true }) });

/** CEO agent cha Claude API key (`ceoSettings/claude`). Key swatah Secret Manager madhe — ithe fakt shevatche 4 akshar. */
export interface CeoClaude {
  hasKey: boolean;
  /** `apiKey` — per-token kharch; `subscription` — Claude plan chya limit madhe (`claude setup-token`). */
  kind: "apiKey" | "subscription";
  last4: string | null;
  setByName: string | null;
  setAt: Date | null;
}

export const useCeoClaude = () =>
  useLive<CeoClaude>(
    (set) =>
      onSnapshot(doc(core().db, "ceoSettings", "claude"), (snap) => {
        const d = snap.data() ?? {};
        set({ hasKey: d.hasKey === true, kind: d.mode === "subscription" ? "subscription" : "apiKey", last4: str(d.last4), setByName: str(d.setByName), setAt: toDate(d.setAt) });
      }, showError),
    [],
  );

/** Claude plan chi 5-hour / weekly limit — runner ne Claude kadun milavleli (`ceoSettings/usage`). Nasleli value `null`. */
export interface CeoUsageWindow {
  /** 0–1, Claude ne dilyas. */
  utilization: number | null;
  resetsAt: Date | null;
  status: string | null;
  /** Runner ne ha value Claude kadun keva ghetla. */
  seenAt: Date | null;
  /** Claude ne pathavleli field nave (values nahit). */
  fields: string[];
}
export interface CeoUsage {
  fiveHour: CeoUsageWindow | null;
  sevenDay: CeoUsageWindow | null;
  updatedAt: Date | null;
  /** A probe job was started (`ceoUsageRefresh` / scheduler) and has not finished. */
  refreshing: boolean;
  /** Why the last probe got no reading (null = fine). */
  probeError: string | null;
}

/** Refresh button: ask the backend to read the current Claude limits now. */
export const refreshCeoUsage = () => callCore("ceoUsageRefresh", {});

const usageWindow = (v: unknown): CeoUsageWindow | null => {
  if (!v || typeof v !== "object") return null;
  const d = v as Record<string, unknown>;
  return { utilization: typeof d.utilization === "number" ? d.utilization : null, resetsAt: toDate(d.resetsAt), status: str(d.status), seenAt: toDate(d.seenAt), fields: Array.isArray(d.fields) ? d.fields.filter((x): x is string => typeof x === "string") : [] };
};

/** Whole-number percent shown to the CEO (the colour and the warning use this same number). */
export const usagePct = (w: CeoUsageWindow | null | undefined) => (w?.utilization != null ? Math.round(w.utilization * 100) : null);
/** Normal under 70%, amber from 70%, red from 90%. */
export const usageTone = (pct: number): "ok" | "amber" | "red" => (pct >= 90 ? "red" : pct >= 70 ? "amber" : "ok");
/**
 * A reading is read again every 3 hours when low, every 25 minutes at 70% or more (DEV-000265: fewer GitHub minutes).
 * Older than that by a margin (or never saved) = stale.
 */
const USAGE_LOW_STALE_MS = 3.5 * 60 * 60_000;
export const USAGE_STALE_MS = 30 * 60_000;
const highReading = (u: CeoUsage) => [u.fiveHour, u.sevenDay].some((w) => (usagePct(w) ?? 0) >= 70);
export const usageStale = (u: CeoUsage | null | undefined) =>
  !u?.updatedAt || Date.now() - u.updatedAt.getTime() > (highReading(u) ? USAGE_STALE_MS : USAGE_LOW_STALE_MS);
/**
 * A window reading is old when its reset time already passed (finished window) or Claude itself did not report this
 * window for 30 minutes (DEV-000186: the doc-level "last updated" can be fresh while this window's number is not).
 */
export const usageOld = (w: CeoUsageWindow | null | undefined) =>
  !!w && ((!!w.resetsAt && w.resetsAt.getTime() < Date.now()) || (!!w.seenAt && Date.now() - w.seenAt.getTime() > USAGE_LOW_STALE_MS));
/** 5-hour window at 95% or more and not reset yet → the reset time (a new task must not start silently). Otherwise null. */
export const FIVE_HOUR_WARN_PCT = 95;
export function fiveHourBlock(u: CeoUsage | null | undefined): Date | null {
  const w = u?.fiveHour;
  const pct = usagePct(w);
  // A reading older than 30 min never blocks or delays a task: Sarvi must not wait on an old number.
  const fresh = !!u?.updatedAt && Date.now() - u.updatedAt.getTime() <= USAGE_STALE_MS && (!w?.seenAt || Date.now() - w.seenAt.getTime() <= USAGE_STALE_MS);
  return w?.resetsAt && w.resetsAt.getTime() > Date.now() && fresh && pct != null && pct >= FIVE_HOUR_WARN_PCT ? w.resetsAt : null;
}

/** Limit-wait probe (`ceoSettings/limitProbe`): the last real small Claude job tried while tickets wait for the limit. */
export interface CeoLimitProbe {
  lastTryAt: Date | null;
  result: "ok" | "limit" | "error" | null;
  message: string | null;
  running: boolean;
}

export const useCeoLimitProbe = () =>
  useLive<CeoLimitProbe>(
    (set) =>
      onSnapshot(doc(core().db, "ceoSettings", "limitProbe"), (snap) => {
        const d = snap.data() ?? {};
        const started = toDate(d.startedAt);
        set({
          lastTryAt: toDate(d.lastTryAt),
          result: d.lastResult === "ok" || d.lastResult === "limit" || d.lastResult === "error" ? d.lastResult : null,
          message: str(d.lastMessage) || null,
          // A job that never reported back counts as finished after 12 minutes.
          running: d.running === true && !!started && Date.now() - started.getTime() < 12 * 60_000,
        });
      }, showError),
    [],
  );

export const useCeoUsage = () =>
  useLive<CeoUsage>(
    (set) =>
      onSnapshot(doc(core().db, "ceoSettings", "usage"), (snap) => {
        const d = snap.data() ?? {};
        const asked = toDate(d.refreshRequestedAt);
        set({
          fiveHour: usageWindow(d.fiveHour),
          sevenDay: usageWindow(d.sevenDay),
          updatedAt: toDate(d.updatedAt),
          // A job that never reported back (crash) stops counting as "refreshing" after 10 minutes.
          refreshing: d.refreshing === true && !!asked && Date.now() - asked.getTime() < 10 * 60_000,
          probeError: str(d.probeError) || null,
        });
      }, showError),
    [],
  );

export const setCeoClaudeKey = (key: string) => callCore<{ last4: string; kind: "apiKey" | "subscription" }>("ceoSetClaudeKey", { key });
export const removeCeoClaudeKey = () => callCore("ceoRemoveClaudeKey", {});

// ── Projects jodne / banvne ──────────────────────────────────────────

export interface CeoRepo {
  github: string;
  branch: string;
  empty: boolean;
  private: boolean;
  pushedAt: string;
  description: string | null;
}

/** GitHub var asle pan CEO madhe nasleli repos. */
export const listCeoRepos = () => callCore<{ repos: CeoRepo[] }>("ceoRepos", {}).then((r) => r.repos);

export const addCeoProject = (github: string, branch: string | null) => callCore<{ id: string }>("ceoAddProject", { github, branch });

export type CeoNewKind = "website" | "webapp" | "mobile" | "webMobile";

export const newCeoProject = (name: string, kind: CeoNewKind, idea: string) => callCore<{ id: string }>("ceoNewProject", { name, kind, idea });

// ── Shiklele niyam ───────────────────────────────────────────────────

export type CeoKind = "lesson" | "fact" | "rule";

export interface CeoLesson {
  id: string;
  text: string;
  kind: CeoKind;
  /** Checklist topic (`ceoLearned.ts`), when the lesson is a fact about one. */
  topic: string | null;
  /** `manual` = tumhi lihilela; nahitar konta task. */
  source: string | null;
  createdAt: Date | null;
  /** Always in Sarvi's prompt; the tidy step never merges or removes it. */
  pinned: boolean;
  /** Set by the tidy step: not in the prompt any more, kept here so it can be shown and undone. */
  removed: boolean;
  removedReason: string | null;
  /** The tidy pass (merge / remove) this lesson belongs to — used by "Undo". */
  tidyBatch: string | null;
}

const toLesson = (d: { id: string; get: (f: string) => unknown }): CeoLesson => ({
  pinned: d.get("pinned") === true,
  removed: d.get("removed") === true,
  removedReason: str(d.get("removedReason")),
  tidyBatch: str(d.get("tidyBatch")),
  id: d.id,
  text: String(d.get("text") ?? ""),
  kind: d.get("kind") === "fact" || d.get("kind") === "rule" ? (d.get("kind") as CeoKind) : "lesson",
  topic: str(d.get("topic")),
  source: str(d.get("source")),
  createdAt: toDate(d.get("createdAt")),
});

/** `projectId` null = sagalya projects che (`ceoLessons`). */
export const useCeoLessons = (projectId: string | null) =>
  useLive<CeoLesson[]>(
    (set) =>
      onSnapshot(
        query(projectId ? collection(core().db, "ceoProjects", projectId, "lessons") : collection(core().db, "ceoLessons"), orderBy("createdAt", "desc"), limit(200)),
        (snap) => set(snap.docs.map(toLesson)),
        showError,
      ),
    [projectId],
  );

/** "Learn now" — Sarvi reads the project's repo (read-only) and records facts for these gap topics. Returns the chat id. */
export const learnCeoNow = (projectId: string, topics: string[]) => callCore<{ id: string }>("ceoLearnNow", { projectId, topics });

export const addCeoLesson =(projectId: string | null, text: string, kind: CeoKind = "lesson", topic: string | null = null) =>
  callCore("ceoLesson", { action: "add", projectId, text, kind, topic });
export const editCeoLesson = (projectId: string | null, id: string, text: string, kind: CeoKind, topic: string | null) =>
  callCore("ceoLesson", { action: "edit", projectId, id, text, kind, topic });
export const pinCeoLesson = (projectId: string | null, id: string, pinned: boolean) => callCore("ceoLesson", { action: "pin", projectId, id, pinned });
/** Undo one tidy pass: restores the removed lessons, deletes the merged ones it made. */
export const undoCeoTidy = (projectId: string | null, batch: string) => callCore("ceoLesson", { action: "undoTidy", projectId, batch });
export const deleteCeoLesson =(projectId: string | null, id: string) => callCore("ceoLesson", { action: "delete", projectId, id });

// ── Checklist overrides + About you / About MultiSarv ─────────────────

export type TopicStatus = "known" | "partial" | "unknown";

/** `ceoProjects/{id}/knowledge/{topic}` — what the CEO set by hand. */
export interface CeoTopicNote {
  topic: string;
  status: TopicStatus;
  note: string | null;
  nextStep: string | null;
  needs: string | null;
}

export interface CeoMemory {
  id: string;
  about: "you" | "company";
  text: string;
  source: string | null;
  createdAt: Date | null;
}

/** All projects' lessons + checklist overrides in one place (the Learned page). */
export function useCeoLearning(projectIds: string[]) {
  const key = projectIds.join("|");
  const [lessons, setLessons] = useState<Record<string, CeoLesson[]>>({});
  const [notes, setNotes] = useState<Record<string, CeoTopicNote[]>>({});
  useEffect(() => {
    setLessons({});
    setNotes({});
    const off = projectIds.flatMap((id) => [
      onSnapshot(
        query(collection(core().db, "ceoProjects", id, "lessons"), orderBy("createdAt", "desc"), limit(200)),
        (snap) => setLessons((m) => ({ ...m, [id]: snap.docs.map(toLesson) })),
        showError,
      ),
      onSnapshot(
        collection(core().db, "ceoProjects", id, "knowledge"),
        (snap) =>
          setNotes((m) => ({
            ...m,
            [id]: snap.docs.map((d) => ({
              topic: d.id,
              status: d.get("status") === "known" || d.get("status") === "partial" ? (d.get("status") as TopicStatus) : "unknown",
              note: str(d.get("note")),
              nextStep: str(d.get("nextStep")),
              needs: str(d.get("needs")),
            })),
          })),
        showError,
      ),
    ]);
    return () => off.forEach((f) => f());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { lessons, notes, ready: projectIds.every((id) => lessons[id] && notes[id]) };
}

export const useCeoMemory = () =>
  useLive<CeoMemory[]>(
    (set) =>
      onSnapshot(
        query(collection(core().db, "ceoMemory"), orderBy("createdAt", "desc"), limit(200)),
        (snap) =>
          set(
            snap.docs.map((d) => ({
              id: d.id,
              about: d.get("about") === "company" ? "company" : "you",
              text: String(d.get("text") ?? ""),
              source: str(d.get("source")),
              createdAt: toDate(d.get("createdAt")),
            })),
          ),
        showError,
      ),
    [],
  );

/** DEV-000261: standing rules Master taught Sarvi in chat ("remember this"), Core Chat and the Sarvi page. */
export interface SarviChatRule {
  id: string;
  text: string;
  at: Date | null;
}

/** Master's own rules, newest first (sorted here: no composite index needed). Others get an empty list. */
export const useSarviChatRules = () => {
  const master = useIsMaster();
  const uid = core().auth.currentUser?.uid ?? null;
  return useLive<SarviChatRule[]>(
    (set) => {
      if (!master || !uid) {
        set([]);
        return () => {};
      }
      return onSnapshot(
        query(collection(core().db, "sarviChatRules"), where("uid", "==", uid), limit(50)),
        (snap) =>
          set(
            snap.docs
              .map((d) => ({ id: d.id, text: String(d.get("text") ?? ""), at: toDate(d.get("at")) }))
              .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0)),
          ),
        showError,
      );
    },
    [master, uid],
  );
};

export const addSarviChatRule = (text: string) => callCore("ceoKnow", { action: "addRule", text });
export const editSarviChatRule = (id: string, text: string) => callCore("ceoKnow", { action: "editRule", id, text });
export const deleteSarviChatRule = (id: string) => callCore("ceoKnow", { action: "deleteRule", id });

export const addCeoMemory = (about: "you" | "company", text: string) => callCore("ceoKnow", { action: "add", about, text });
export const editCeoMemory = (about: "you" | "company", id: string, text: string) => callCore("ceoKnow", { action: "edit", about, id, text });
export const deleteCeoMemory = (about: "you" | "company", id: string) => callCore("ceoKnow", { action: "delete", about, id });
export const setCeoTopic = (projectId: string, topic: string, v: { status: TopicStatus; note: string; nextStep: string; needs: string }) =>
  callCore("ceoKnow", { action: "setTopic", projectId, topic, ...v });
export const clearCeoTopic = (projectId: string, topic: string) => callCore("ceoKnow", { action: "clearTopic", projectId, topic });
