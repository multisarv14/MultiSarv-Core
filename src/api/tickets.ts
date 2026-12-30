import { collection, doc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";

import { toDate, type ModuleKey } from "@/context/session";
import { callCore, core, errorMessage, storageFor } from "@/lib/firebase";

/** Core `tickets` — Client (CLT-…) ani Dev (DEV-…). Writes fakt core functions. */
export type TicketKind = "client" | "dev";
export type TicketStatus = "open" | "inProcess" | "uat" | "readyForApproval" | "approved" | "live" | "closed" | "hold";
/** "Changes Requested" is only a history entry (the owner rejects on preview, the ticket goes back to In Process). */
export type StatusName = TicketStatus | "changesRequested";
/** Why a ticket is on Hold; shown as "Hold - <reason>". */
export type HoldReason = "fixError" | "liveFailed" | "waitingYou";
export const HOLD_REASONS: HoldReason[] = ["fixError", "liveFailed", "waitingYou"];

/** Client ani Dev donhi sathi hach kram — tabs, dropdowns, listing sagle ithun. */
export const TICKET_STATUSES: TicketStatus[] = ["open", "inProcess", "uat", "readyForApproval", "approved", "live", "closed", "hold"];

/**
 * DEV-000192: the ONE tab set of every ticket list — Dev / Client Tickets, the Sarvi page, and the same on mobile
 * (`TicketTab` in mobile/lib/data/ticket_repository.dart). "Discarded" = a ticket the owner cancelled (closed without
 * going Live). Display only — the stored status is unchanged.
 */
export type TicketTab = TicketStatus | "discarded" | "waitingYou";
export const TICKET_TABS: TicketTab[] = ["open", "inProcess", "uat", "readyForApproval", "approved", "live", "closed", "discarded", "hold", "waitingYou"];
/**
 * The buttons the lists show: Open (open + unassigned), Working (In Process + UAT - Testing), Waiting for you (Hold while
 * Sarvi waits for the owner's answer), Pending (Ready for Approval + Approved) and Live, plus a small More (Closed,
 * Discarded, the other Holds). Each row still shows its real status. Defined ONCE here; the phone has its twin
 * (`TicketPick` in ticket_repository.dart).
 */
export type TicketPick = "open" | "working" | "waiting" | "pending" | "live" | "closed" | "discarded" | "hold";
export const TICKET_PICKS: TicketPick[] = ["open", "working", "waiting", "pending", "live", "closed", "discarded", "hold"];
export const MAIN_PICKS: TicketPick[] = ["open", "working", "waiting", "pending", "live"];
export const MORE_PICKS: TicketPick[] = ["closed", "discarded", "hold"];
export const PICK_TABS: Record<TicketPick, TicketTab[]> = {
  open: ["open"],
  working: ["inProcess", "uat"],
  waiting: ["waitingYou"],
  pending: ["readyForApproval", "approved"],
  live: ["live"],
  closed: ["closed"],
  discarded: ["discarded"],
  hold: ["hold"],
};
export const pickOfTab = (tab: TicketTab): TicketPick => TICKET_PICKS.find((p) => PICK_TABS[p].includes(tab)) ?? "working";
/** The button a list opens on: the first of these with tickets; never an empty one if any has tickets. */
export const firstPick = (count: (p: TicketPick) => number): TicketPick =>
  (["working", "waiting", "pending", "open", "live", ...MORE_PICKS] as TicketPick[]).find((p) => count(p) > 0) ?? "working";
/** The tab a ticket is counted in. An unassigned ticket counts as Open, not Working. */
export const tabOfTicket = (tk: { status: TicketStatus; cancelled?: boolean; holdReason?: HoldReason | null; assignedTo?: Person | null }): TicketTab => {
  if (tk.status === "closed" && tk.cancelled) return "discarded";
  if (tk.status === "hold" && tk.holdReason === "waitingYou") return "waitingYou";
  if ((tk.status === "inProcess" || tk.status === "uat") && tk.assignedTo === null) return "open";
  return tk.status;
};

/** DEV-000252: comments written before this rule could say "Testing done" under a report that said it was not tested. */
export const trueTestText = (text: string) => (/NOT tested automatically/i.test(text) ? text.replace(/\n*Testing done, please approve\./g, "") : text);

/**
 * Open → In Process → UAT - Testing → Ready for Approval → Approved → Live → Closed.
 * Changes requested (Ready for Approval / UAT → In Process); Hold from any step but Closed.
 * Closed only after Live (server checks the same; the owner can Cancel instead). Same table as core `tickets.ts`.
 */
export const NEXT_STATUS: Record<TicketStatus, TicketStatus[]> = {
  open: ["inProcess", "hold"],
  inProcess: ["uat", "readyForApproval", "hold"],
  uat: ["readyForApproval", "approved", "inProcess", "hold"],
  readyForApproval: ["approved", "inProcess", "hold"],
  approved: ["live", "inProcess", "hold"],
  live: ["closed"],
  closed: [],
  hold: ["inProcess"],
};

/** Dropdown kram (core `tickets.ts` PRIORITIES sobat same). Juna ticket = medium. */
export type TicketPriority = "medium" | "low" | "high" | "critical" | "showstopper";
export const TICKET_PRIORITIES: TicketPriority[] = ["medium", "low", "high", "critical", "showstopper"];
/** Sort sathi gambhirta (low → showstopper). */
export const PRIORITY_RANK: Record<TicketPriority, number> = { low: 0, medium: 1, high: 2, critical: 3, showstopper: 4 };

export const KIND_META: Record<TicketKind, { module: ModuleKey; path: string }> = {
  client: { module: "clientTickets", path: "/client-tickets" },
  dev: { module: "devTickets", path: "/dev-tickets" },
};

/** Older tickets stored the agent as "CEO Agent" — display label only, stored data is not changed. */
const sarviLabel = <T extends { uid?: string; name?: string } | null>(p: T): T =>
  p && p.uid === "ceo-agent" && p.name !== "Sarvi" ? { ...p, name: "Sarvi" } : p;

/** DEV-000199: Sarvi under either name — the real agent uid, or an old person named "CEO Agent" / "Sarvi". Filters list it once. */
export const isSarviPerson = (p: { uid?: string; name?: string } | null | undefined): boolean =>
  !!p && (p.uid === "ceo-agent" || /^(ceo[\s-]?agent|sarvi)$/i.test((p.name ?? "").trim()));

export interface Person {
  uid: string;
  name: string;
  email: string;
}

export interface Ticket {
  id: string;
  kind: TicketKind;
  number: number;
  title: string;
  description: string;
  projectId: string;
  priority: TicketPriority;
  /** Project che app module (`nav.ts` MenuKey); juna ticket / Multisarv = null. */
  module: string | null;
  status: TicketStatus;
  /** Reason while the status is Hold; `null` otherwise (and for old Hold tickets). */
  holdReason: HoldReason | null;
  /** Closed by the owner without going Live (Cancel) — listed and labelled as Discarded. */
  cancelled: boolean;
  /** Release stage of the ticket's Sarvi task (set by the server). `null` = no release / unknown. */
  release: { web: ReleaseStage; apk: ReleaseStage };
  /** DEV-000225: state of the APK build (set by the server). `null` = no build asked yet. */
  apkBuild: { state: "queued" | "building" | "ready" | "failed"; at: Date | null; reason: string | null } | null;
  /** Deploy queue (Sarvi tickets, Approved and waiting to deploy): position 1..N, Sarvi's one-line reason, `running` = deploying now. */
  deployQueue: { pos: number; reason: string; running: boolean } | null;
  /** Sarvi hit the Claude usage limit and resumes at this time (ticket stays In Process). `null` = not waiting. */
  limitWait: Date | null;
  /** The ticket's Sarvi task (Make Live / Send back / Build APK act on it). `null` = not a Sarvi ticket. */
  ceoTaskId: string | null;
  /** Raised from a Sarvi chat: the comment thread is that chat, and the Sarvi page draws it too. */
  sarviChat: boolean;
  /** APK choice set at Make Live. `null` = older ticket. */
  apkChoice: ApkChoice | null;
  /** APK choice "Later" and not built yet — shown as a small "APK later" label. */
  apkLater: boolean;
  /** Make Live is running (merge, checks, deploy, live check). */
  makeLiveRunning: boolean;
  /** Why the last Make Live stopped; the ticket stayed Pending. `null` = no error. */
  makeLiveError: string | null;
  /** Production / preview APK link of the ticket's Sarvi task (copied by the server). `null` = no APK. */
  apkUrl: string | null;
  /** What Sarvi is waiting on (its question / blocked command / answer), shown on the ticket. `null` = nothing. */
  sarviAsk: string | null;
  /** Sarvi's preview + automatic test result (set when the ticket reaches UAT). `null` = none. */
  uat: { previewUrl: string; tested: boolean; passed: number; failed: number } | null;
  raisedBy: Person;
  assignedTo: Person | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type ApkChoice = "none" | "now" | "later";
export const APK_CHOICES: ApkChoice[] = ["none", "now", "later"];

/** `pending` = merged, not released yet · `live` = released · `none` = merged, nothing to release · null = not recorded. */
export type ReleaseStage = "pending" | "live" | "none" | null;
const stage = (v: unknown): ReleaseStage => (v === "pending" || v === "live" || v === "none" ? v : null);

export interface TicketFile {
  path: string;
  name: string;
  type: string;
  size: number;
}

export const TICKET_MAX_FILE = 10 * 1024 * 1024;
export const TICKET_MAX_FILES = 5;

export interface TicketComment {
  id: string;
  type: "created" | "comment" | "status" | "assign" | "edit";
  text?: string;
  from?: string;
  to?: string;
  /** Hold reason of a status change to Hold. */
  reason?: string;
  /** Comment madhe `@mention` kelele. */
  mentions: { uid: string; name: string }[];
  /** Files attached to the comment (Storage). */
  files: TicketFile[];
  by: Person;
  at: Date | null;
}

function toUat(v: unknown): Ticket["uat"] {
  const u = v as Record<string, unknown> | null | undefined;
  if (!u || typeof u.previewUrl !== "string" || !/^https:\/\//.test(u.previewUrl)) return null;
  return { previewUrl: u.previewUrl, tested: u.tested === true, passed: Number(u.passed ?? 0), failed: Number(u.failed ?? 0) };
}

function toQueue(v: unknown): Ticket["deployQueue"] {
  const q = v as Record<string, unknown> | null | undefined;
  return q && typeof q.pos === "number" && q.pos > 0 ? { pos: q.pos, reason: typeof q.reason === "string" ? q.reason : "", running: q.running === true } : null;
}

function toApkBuild(v: unknown): Ticket["apkBuild"] {
  const b = v as Record<string, unknown> | null | undefined;
  const state = (["queued", "building", "ready", "failed"] as const).find((s) => s === b?.state);
  return state ? { state, at: when(b?.at), reason: typeof b?.reason === "string" && b.reason ? b.reason : null } : null;
}

const toTicket = (id: string, d: Record<string, unknown>): Ticket => ({
  id,
  kind: d.kind as TicketKind,
  number: Number(d.number ?? 0),
  title: String(d.title ?? ""),
  description: String(d.description ?? ""),
  projectId: String(d.projectId ?? ""),
  priority: TICKET_PRIORITIES.find((p) => p === d.priority) ?? "medium",
  module: typeof d.module === "string" && d.module ? d.module : null,
  status: (d.status as TicketStatus) ?? "open",
  holdReason: HOLD_REASONS.find((r) => r === d.holdReason) ?? null,
  cancelled: d.cancelled === true,
  release: { web: stage((d.release as Record<string, unknown> | undefined)?.web), apk: stage((d.release as Record<string, unknown> | undefined)?.apk) },
  apkBuild: toApkBuild(d.apkBuild),
  deployQueue: toQueue(d.deployQueue),
  ceoTaskId: typeof d.ceoTaskId === "string" && d.ceoTaskId ? d.ceoTaskId : null,
  sarviChat: d.sarviChat === true,
  apkChoice: APK_CHOICES.find((c) => c === d.apkChoice) ?? null,
  apkLater: d.apkLater === true,
  makeLiveRunning: d.makeLiveRunning === true,
  makeLiveError: typeof d.makeLiveError === "string" && d.makeLiveError ? d.makeLiveError : null,
  limitWait: when((d.limitWait as Record<string, unknown> | null | undefined)?.at),
  uat: toUat(d.uat),
  apkUrl: typeof d.apkUrl === "string" && /^https:\/\//.test(d.apkUrl) ? d.apkUrl : null,
  sarviAsk: typeof d.sarviAsk === "string" && d.sarviAsk ? d.sarviAsk : null,
  raisedBy: d.raisedBy as Person,
  assignedTo: sarviLabel((d.assignedTo as Person | null) ?? null),
  createdAt: when(d.createdAt),
  updatedAt: when(d.updatedAt),
});

/** Firestore Timestamp kinva `listDevTickets` che millis. */
const when = (v: unknown) => (typeof v === "number" ? new Date(v) : toDate(v));

type Live<T> = { data: T | null; error: string | null };

// Ticket badalla (raise / edit / assign / status / comment) — server list taji kara.
const changed = new Set<() => void>();
const bump = () => changed.forEach((f) => f());

/**
 * Ya prakarache tickets (navin pahile). Client Tickets ani super admin: live.
 * Dev Tickets (non-super): `listDevTickets` — server fakt allowed tickets deto
 * (project + assigned / raised / assign permission); badal / focus / 20s la taje.
 */
/**
 * Lowest deploy number among a project's Approved Dev tickets (null = none). Every project has its own queue (1..N), so
 * Make Live is enabled for that one ticket of each project and tickets go live in queue order.
 */
let nextDeployPos = new Map<string, number>();
export const nextDeployNumber = (projectId: string) => nextDeployPos.get(projectId) ?? null;
/** Make Live order: tickets with a deploy number first (#1, #2 ...), the others after them. */
export const byDeployNumber = (a: Ticket | null, b: Ticket | null) => (a?.deployQueue?.pos ?? Number.MAX_SAFE_INTEGER) - (b?.deployQueue?.pos ?? Number.MAX_SAFE_INTEGER);
function noteQueue(kind: TicketKind, list: Ticket[]) {
  if (kind !== "dev") return;
  const low = new Map<string, number>();
  for (const x of list) {
    if (x.status !== "approved" || !x.deployQueue) continue;
    low.set(x.projectId, Math.min(x.deployQueue.pos, low.get(x.projectId) ?? Infinity));
  }
  nextDeployPos = low;
}

export function useTickets(kind: TicketKind, scoped = false, enabled = true): Live<Ticket[]> {
  const [state, setState] = useState<Live<Ticket[]>>({ data: null, error: null });
  useEffect(() => {
    setState({ data: null, error: null });
    if (!enabled) return;
    if (scoped) {
      let alive = true;
      const load = () =>
        callCore<Record<string, unknown>[]>("listDevTickets", { kind })
          .then((rows) => {
            if (!alive) return;
            const list = rows.map((r) => toTicket(String(r.id), r));
            noteQueue(kind, list);
            setState({ data: list, error: null });
          })
          .catch((err) => alive && setState({ data: null, error: errorMessage(err) }));
      load();
      const timer = setInterval(load, 20_000);
      window.addEventListener("focus", load);
      changed.add(load);
      return () => {
        alive = false;
        clearInterval(timer);
        window.removeEventListener("focus", load);
        changed.delete(load);
      };
    }
    return onSnapshot(
      query(collection(core().db, "tickets"), where("kind", "==", kind), orderBy("createdAt", "desc"), limit(1000)),
      (snap) => {
        const list = snap.docs.map((d) => toTicket(d.id, d.data()));
        noteQueue(kind, list);
        setState({ data: list, error: null });
      },
      (err) => setState({ data: null, error: errorMessage(err) }),
    );
  }, [kind, scoped, enabled]);
  return state;
}

export function useTicket(id: string | undefined): Live<Ticket> & { missing: boolean } {
  const [state, setState] = useState<Live<Ticket> & { missing: boolean }>({ data: null, error: null, missing: false });
  useEffect(() => {
    if (!id) return;
    return onSnapshot(
      doc(core().db, "tickets", id),
      (snap) =>
        setState(
          snap.exists()
            ? { data: toTicket(snap.id, snap.data()), error: null, missing: false }
            : { data: null, error: null, missing: true },
        ),
      (err) => setState({ data: null, error: errorMessage(err), missing: false }),
    );
  }, [id]);
  return state;
}

/**
 * The ticket thread. `withChat` (Master, on a ticket raised from a Sarvi chat): that chat (`tickets/{id}/chat`, Master
 * only) is merged in by time — the Sarvi page and the ticket page both draw this.
 */
export function useTicketThread(id: string | undefined, withChat: boolean): TicketComment[] | null {
  const comments = useThreadRows(id, "comments");
  const chat = useThreadRows(withChat ? id : undefined, "chat");
  return useMemo(() => {
    if (!withChat) return comments;
    return comments && chat ? [...comments, ...chat].sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0)) : null;
  }, [comments, chat, withChat]);
}

function useThreadRows(id: string | undefined, name: "comments" | "chat"): TicketComment[] | null {
  const [rows, setRows] = useState<TicketComment[] | null>(null);
  useEffect(() => {
    setRows(null);
    if (!id) return;
    return onSnapshot(
      query(collection(core().db, "tickets", id, name), orderBy("at", "asc"), limit(500)),
      (snap) =>
        setRows(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              type: x.type,
              text: typeof x.text === "string" && x.by?.uid === "ceo-agent" ? trueTestText(x.text) : x.text,
              from: x.from,
              to: x.to,
              reason: x.reason,
              mentions: Array.isArray(x.mentions) ? x.mentions : [],
              files: Array.isArray(x.files) ? (x.files as TicketFile[]) : [],
              by: sarviLabel(x.by as Person)!,
              at: toDate(x.at),
            };
          }),
        ),
      () => setRows([]),
    );
  }, [id, name]);
  return rows;
}

/** Assign karta yenare users (tya module cha View asnare active admins). */
/** Dev: `projectId` dila tar fakt tya project cha access asnare. */
export function useAssignees(kind: TicketKind, enabled: boolean, projectId = "") {
  const [list, setList] = useState<Person[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setList(null);
    callCore<Person[]>("listTicketAssignees", { kind, projectId })
      .then((r) => alive && setList(r))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [kind, enabled, projectId]);
  return list;
}

export interface TicketInput {
  title: string;
  description: string;
  projectId: string;
  priority: TicketPriority;
  module: string | null;
}

const andBump = <T>(p: Promise<T>) => p.then((r) => (bump(), r));

export const raiseTicket = (kind: TicketKind, input: TicketInput & { assignee?: string | null }) =>
  andBump(callCore<{ id: string }>("raiseTicket", { kind, ...input }));
export const updateTicket = (id: string, input: TicketInput) => andBump(callCore("updateTicket", { id, ...input }));
export const assignTicket = (id: string, assignee: string | null) => andBump(callCore("assignTicket", { id, assignee }));
export const setTicketStatus = (id: string, status: TicketStatus, opts: { holdReason?: HoldReason; cancel?: boolean; confirmNoChanges?: boolean } = {}) =>
  andBump(callCore("setTicketStatus", { id, status, ...opts }));
/** "Sarvi has not started" → Start: creates the missing Sarvi task for a Sarvi ticket (Open / Working / Hold). */
export const startSarviTicket = (id: string) => andBump(callCore<{ ok: boolean }>("startSarviTicket", { id }));

/** DEV-000220 (H): grace time before a Sarvi ticket without a Sarvi task is shown as "Sarvi has not started". */
export const NOT_STARTED_MS = 2 * 60_000;
/** A ticket assigned to Sarvi that should be worked on (Open / Working) but has no Sarvi task for 2+ minutes. */
export const sarviNotStarted = (t: Pick<Ticket, "status" | "assignedTo" | "ceoTaskId" | "updatedAt">, now = Date.now()) =>
  t.assignedTo?.uid === "ceo-agent" && (t.status === "open" || t.status === "inProcess") && !t.ceoTaskId && !!t.updatedAt && now - t.updatedAt.getTime() > NOT_STARTED_MS;
/** Live and Closed: status is read-only; a comment never starts a Sarvi run (the server enforces the same). */
export const isReadOnlyTicket = (t: Pick<Ticket, "status">) => t.status === "live" || t.status === "closed";
/**
 * Make Live: merge, checks, backend deploy, website and live check in queue order (the existing release steps).
 * `steps` comes back (nothing started) when Sarvi listed manual steps — show them, then call again with `confirmSteps`.
 */
export const makeTicketLive = (id: string, confirmSteps = false) =>
  andBump(callCore<{ ok: boolean; steps?: string[] }>("ticketMakeLive", { id, ...(confirmSteps && { confirmSteps: true }) }));
/** Send back: the ticket returns to Working and Sarvi gets the text as the change request. */
export const sendTicketBack = (id: string, text: string) => andBump(callCore<{ ok: boolean }>("ticketSendBack", { id, text }));
/** Build APK on a Live ticket: the existing production APK build of its Sarvi task. */
export const buildTicketApk = (ceoTaskId: string) => andBump(callCore<{ ok: boolean }>("ceoAction", { taskId: ceoTaskId, action: "apk" }));
/** Discard = delete Sarvi's branch (cannot be undone). Hold / reassign never do this. The server needs `confirm: true`. */
export const discardTicketWork = (id: string) => andBump(callCore("discardTicketWork", { id, confirm: true }));
/** True for a ticket assigned to Sarvi (the CEO agent). */
export const isSarviTicket = (t: { assignedTo: { uid: string } | null }) => t.assignedTo?.uid === "ceo-agent";
/** DEV-000231: assigned to Sarvi or carries Sarvi's work (also after a reassign) — who may act on it follows Sarvi access. */
export const isSarviWork = (t: { assignedTo: { uid: string } | null; ceoTaskId: string | null }) => isSarviTicket(t) || !!t.ceoTaskId;
/** `status` = assignee cha comment ticket Open → In Process kela tar. */
export const addTicketComment = (id: string, text: string, mentions: string[] = [], files: TicketFile[] = []) =>
  andBump(callCore<{ ok: boolean; status: TicketStatus | null }>("addTicketComment", { id, text, mentions, ...(files.length && { files }) }));

/** Upload to Storage (`tickets/{id}/{uid}/{batch}/…`); the paths go with the comment. */
export async function uploadTicketFiles(id: string, files: File[], onProgress?: (index: number, fraction: number) => void): Promise<TicketFile[]> {
  const uid = core().auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const { storage, ref, uploadBytesResumable } = await storageFor();
  return Promise.all(
    files.map(async (f, i) => {
      const path = `tickets/${id}/${uid}/${batch}/${i}-${f.name.replace(/[^\w.\-() ]+/g, "_").slice(-120) || "file"}`;
      const type = f.type || "application/octet-stream";
      await new Promise<void>((resolve, reject) => {
        const task = uploadBytesResumable(ref(storage, path), f, { contentType: type });
        task.on(
          "state_changed",
          (s) => onProgress?.(i, s.totalBytes ? s.bytesTransferred / s.totalBytes : 1),
          reject,
          () => resolve(),
        );
      });
      return { path, name: f.name, type, size: f.size };
    }),
  );
}

export async function ticketFileUrl(path: string) {
  const { storage, ref, getDownloadURL } = await storageFor();
  return getDownloadURL(ref(storage, path));
}

/** `@mention` sathi — ha ticket pahu shaknare users (server scope lavto). */
export function useTicketPeople(id: string | undefined) {
  const [list, setList] = useState<Person[]>([]);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    callCore<Person[]>("listTicketPeople", { id })
      .then((r) => alive && setList(r))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [id]);
  return list;
}
