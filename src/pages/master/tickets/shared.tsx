import { Check, ChevronDown, Loader2, UserMinus, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import {
  assignTicket,
  isSarviTicket,
  isSarviWork,
  NEXT_STATUS,
  raiseTicket,
  addTicketComment,
  setTicketStatus,
  updateTicket,
  useAssignees,
  KIND_META,
  HOLD_REASONS,
  type HoldReason,
  type StatusName,
  type TicketPick,
  type Ticket,
  type TicketKind,
  type TicketStatus,
  TICKET_PRIORITIES,
  type TicketPriority,
} from "@/api/tickets";
import { NAV, navFor, SOCIETY_NAV } from "@/components/layout/nav";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Input, Label, Select, Spinner, Textarea, type Tone } from "@/components/ui/primitives";
import { findTicketProject, MULTISARV_PROJECT, useProjects } from "@/context/projects";
import { canModule, canProject, hasSarvi, isMaster, useAdmin, useVisibleProjects, type AdminProfile, type ModulePerm } from "@/context/session";
import { t, type MsgKey } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { limitTime } from "@/lib/format";
import { cn } from "@/lib/utils";

// ── Labels / permissions ─────────────────────────────────────────────

/** DEV-000231: on Sarvi's ticket `work` needs Sarvi access and `approve` needs Master. Other tickets: both true. The server checks the same. */
export function sarviRights(me: AdminProfile, ticket: Ticket) {
  const sarvi = isSarviWork(ticket);
  return { work: !sarvi || hasSarvi(me), approve: !sarvi || isMaster(me) };
}

export const KIND_LABEL: Record<TicketKind, MsgKey> = {
  client: "master.nav.clientTickets",
  dev: "master.nav.devTickets",
};

const STATUS_META: Record<StatusName | "discarded", { label: MsgKey; tone: Tone }> = {
  open: { label: "tickets.status.open", tone: "blue" },
  inProcess: { label: "tickets.status.inProcess", tone: "amber" },
  uat: { label: "tickets.status.uat", tone: "cyan" },
  readyForApproval: { label: "tickets.status.readyForApproval", tone: "accent" },
  changesRequested: { label: "tickets.status.changesRequested", tone: "amber" },
  approved: { label: "tickets.status.approved", tone: "blue" },
  live: { label: "tickets.status.live", tone: "green" },
  closed: { label: "tickets.status.closed", tone: "neutral" },
  discarded: { label: "tickets.status.discarded", tone: "neutral" },
  hold: { label: "tickets.status.hold", tone: "violet" },
};

/** "Hold - Fix Error" when the reason is known, otherwise the plain status name. Also takes the "discarded" tab. */
export const statusLabel = (s: StatusName | "discarded", reason?: HoldReason | null) =>
  s === "hold" && reason ? `${t(STATUS_META.hold.label)} - ${t(`tickets.hold.${reason}` as MsgKey)}` : t(STATUS_META[s].label);
/** Name of a list button: Working / Pending / Live / More; the entries inside More use their status name. */
export const pickLabel = (p: TicketPick | "more") =>
  p === "working" ? t("tickets.pick.working") : p === "pending" ? t("tickets.pick.pending") : p === "more" ? t("tickets.pick.more") : statusLabel(p);
export const statusTone = (s: StatusName | "discarded"): Tone => STATUS_META[s].tone;

/** `release` (Sarvi tickets, from Approved on): Web live / APK chips — merged but not released = pending (amber), released = green. */
export function StatusBadge({
  status,
  cancelled,
  release,
  limitWait,
  holdReason,
  queue,
  apkLater,
  apkBuild,
  hasTask,
  apkChoice,
}: {
  /** DEV-000225: APK build state; a queued / running / failed build replaces the APK chip. */
  apkBuild?: Ticket["apkBuild"];
  status: StatusName;
  /** The ticket has a Sarvi task: a missing release record then reads "not recorded", never "not needed" (DEV-000221). */
  hasTask?: boolean;
  /** The owner's APK choice at Make Live (only "none" is a real "not needed"). */
  apkChoice?: Ticket["apkChoice"];
  /** APK choice "Later" and not built yet: a small "APK later" label (Live tickets). */
  apkLater?: boolean;
  /** A Closed ticket the owner cancelled reads "Discarded". */
  cancelled?: boolean;
  release?: Ticket["release"];
  /** Deploy queue number (Approved tickets waiting to deploy). */
  queue?: Ticket["deployQueue"];
  limitWait?: Date | null;
  holdReason?: HoldReason | null;
}) {
  const deploying = status === "approved" && !!queue?.running;
  const discarded = status === "closed" && !!cancelled;
  // DEV-000220: a Live / Closed ticket always shows BOTH chips — Web (live / pending / not needed) and APK (ready / pending /
  // later / not needed) — with the reason as a tooltip, never a blank. Approved shows only what is recorded.
  const settled = !discarded && (status === "live" || status === "closed");
  // DEV-000221: the chips come from the ticket's `release` record only. A missing record on a ticket that has a Sarvi task
  // reads "not recorded" (with the reason), never "not needed"; "not needed" shows only when the record says so, no Sarvi
  // task exists, or the owner chose APK "not needed".
  const web = release?.web ?? (hasTask ? "unknown" : "none");
  const apk = release?.apk === "pending" || release?.apk === "live" ? release.apk : apkLater ? "later" : (release?.apk ?? (apkChoice === "none" || !hasTask ? "none" : "unknown"));
  const whyWeb = release?.web ? "" : t(hasTask ? "tickets.release.why.web.unknown" : "tickets.release.why.web.none");
  const whyApk = release?.apk === "pending" || release?.apk === "live" ? "" : t(apkLater ? "tickets.release.why.apk.later" : apk === "unknown" ? "tickets.release.why.apk.unknown" : "tickets.release.why.apk.none");
  const chips: (readonly ["web" | "apk", string, string])[] = discarded
    ? []
    : settled
      ? [
          ["web", web, whyWeb],
          ["apk", apk, whyApk],
        ]
      : status === "approved" && release
        ? (([["web", release.web], ["apk", release.apk]] as const).filter(([, s]) => s).map(([k, s]) => [k, s as string, ""] as const))
        : [];
  const building = settled && apkBuild && apkBuild.state !== "ready" && release?.apk === "pending" ? apkBuild : null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {deploying ? (
        // DEV-000193: the ticket being deployed right now reads "Deploying" (then Live, or In Process / Hold with the reason).
        <span title={queue?.reason || undefined}>
          <Badge tone="amber" dot>
            {t("tickets.queue.running")}
          </Badge>
        </span>
      ) : (
        <Badge tone={STATUS_META[discarded ? "discarded" : status].tone} dot>
          {status === "inProcess" && limitWait ? `${t("tickets.status.waitLimit")} · ${limitTime(limitWait)}` : statusLabel(discarded ? "discarded" : status, holdReason)}
        </Badge>
      )}
      {status === "approved" && queue && !queue.running && (
        <span title={queue.reason || undefined}>
          <Badge tone="accent">{t("tickets.queue.pos", { n: queue.pos })}</Badge>
        </span>
      )}
      {chips
        .filter(([kind]) => !(building && kind === "apk"))
        .map(([kind, s, why]) => (
          <span key={kind} title={why || undefined}>
            <Badge tone={s === "live" ? "green" : s === "pending" ? "amber" : "neutral"}>{t(`tickets.release.${kind}.${s}` as MsgKey)}</Badge>
          </span>
        ))}
      {building && (
        <span title={building.reason || undefined}>
          <Badge tone={building.state === "failed" ? "red" : "amber"}>
            {building.state === "queued"
              ? t("tickets.apk.build.queued")
              : building.state === "building"
                ? `${t("tickets.apk.build.building")}${building.at ? ` · ${limitTime(building.at)}` : ""}`
                : `${t("tickets.apk.build.failed")}${building.reason ? `: ${building.reason.slice(0, 60)}` : ""}`}
          </Badge>
        </span>
      )}
    </span>
  );
}

/** Current admin la ya ticket module madhe kay karta yeta. */
export function useTicketPerms(kind: TicketKind) {
  const me = useAdmin();
  const can = (p: ModulePerm) => canModule(me, KIND_META[kind].module, p);
  return { view: can("view"), raise: can("raise"), edit: can("edit"), assign: can("assign"), status: can("status") };
}

const PRIORITY_META: Record<TicketPriority, { label: MsgKey; tone: Tone }> = {
  medium: { label: "tickets.priority.medium", tone: "blue" },
  low: { label: "tickets.priority.low", tone: "neutral" },
  high: { label: "tickets.priority.high", tone: "amber" },
  critical: { label: "tickets.priority.critical", tone: "red" },
  showstopper: { label: "tickets.priority.showstopper", tone: "violet" },
};

export const priorityLabel = (p: TicketPriority) => t(PRIORITY_META[p].label);

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return <Badge tone={PRIORITY_META[priority].tone}>{priorityLabel(priority)}</Badge>;
}

/**
 * DEV-000199: MultiSarv Core's own modules (a ticket on Core can be tagged by the part of the panel it is about).
 * Same keys as `CORE_MODULES` in core/functions/src/tickets.ts. Names are product names, shown as is.
 */
export const CORE_MODULES: { menu: string; name: string }[] = [
  { menu: "core-home", name: "Home" },
  { menu: "core-sarvi", name: "Sarvi" },
  { menu: "core-registry", name: "Projects / Registry" },
  { menu: "core-tickets", name: "Tickets" },
  { menu: "core-finance", name: "Finance" },
  { menu: "core-drive", name: "SarvDrive" },
  { menu: "core-marketing", name: "Marketing" },
  { menu: "core-company", name: "Company" },
  { menu: "core-settings", name: "Settings" },
  { menu: "core-access", name: "Users & Access" },
];

/**
 * Ticket sathi app modules — project che menus (`navFor`, core `menusFor` sobat same).
 * Multisarv (core): the Core modules above.
 */
export const ticketModules = (projectId: string): { menu: string; name: string }[] =>
  !projectId
    ? []
    : projectId === MULTISARV_PROJECT.id
      ? CORE_MODULES
      : navFor(findTicketProject(projectId)).map((m) => ({ menu: m.menu, name: t(m.label) }));

export const moduleLabel = (m: string | null) => {
  const core = m ? CORE_MODULES.find((x) => x.menu === m) : undefined;
  if (core) return core.name;
  const n = m ? (NAV.find((x) => x.menu === m) ?? SOCIETY_NAV.find((x) => x.menu === m)) : undefined;
  return n ? t(n.label) : (m ?? "");
};

export function ModuleName({ module }: { module: string | null }) {
  return module ? <span className="whitespace-nowrap">{moduleLabel(module)}</span> : <span className="text-muted">—</span>;
}

export function ProjectName({ id }: { id: string }) {
  useProjects(); // navin project aala ki naav taja
  const p = findTicketProject(id);
  if (!p) return <span className="text-muted">{id || "—"}</span>;
  const body = (
    <>
      <ProjectMark project={p} size="sm" />
      {p.name}
    </>
  );
  // Khare project → Project Overview (Multisarv la overview nahi).
  if (p.id === MULTISARV_PROJECT.id) return <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{body}</span>;
  return (
    <Link to={`/projects/${p.id}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-accent">
      {body}
    </Link>
  );
}

export function PersonCell({ person, empty }: { person: { uid: string; name: string } | null; empty?: string }) {
  if (!person) return <span className="text-xs text-muted italic">{empty ?? t("tickets.unassigned")}</span>;
  return (
    <span className="inline-flex max-w-44 items-center gap-2">
      <Avatar name={person.name} seed={person.uid} size="sm" />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

// ── Raise / Edit ─────────────────────────────────────────────────────

export function TicketFormModal({
  kind,
  ticket,
  open,
  onClose,
  onRaised,
  followUpOf,
}: {
  kind: TicketKind;
  /** Asel tar Edit, nasel tar Raise. */
  ticket?: Ticket | null;
  /** DEV-000220: raise a new ticket that starts from this (Live / Closed) one — same project, module and priority; the description names it. */
  followUpOf?: Ticket | null;
  open: boolean;
  onClose: () => void;
  onRaised?: (id: string) => void;
}) {
  const me = useAdmin();
  const perms = useTicketPerms(kind);
  const editing = !!ticket;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("medium");
  const [module, setModule] = useState("");
  const [busy, setBusy] = useState(false);
  const assignees = useAssignees(kind, open && !editing && perms.assign, projectId);

  // Multisarv (master panel) nehmi + projects (super admin la sagle, itaranna access aslele).
  const all = useProjects();
  const visible = useVisibleProjects(me);
  // Project Access applies to super admins too (`visible` = every project for Master).
  const projects = [...(canProject(me, MULTISARV_PROJECT.id) ? [MULTISARV_PROJECT] : []), ...visible];
  const options =
    ticket && !projects.some((p) => p.id === ticket.projectId)
      ? [...projects, ...all.filter((p) => p.id === ticket.projectId)]
      : projects;

  useEffect(() => {
    if (!open) return;
    const f = ticket ? null : followUpOf;
    setTitle(ticket?.title ?? (f ? t("tickets.followUp.title", { title: f.title }).slice(0, 120) : ""));
    setDescription(ticket?.description ?? (f ? t("tickets.followUp.desc", { id: f.id }) + "\n" : ""));
    setProjectId(ticket?.projectId ?? f?.projectId ?? "");
    setPriority(ticket?.priority ?? f?.priority ?? "medium");
    setModule(ticket?.module ?? f?.module ?? "");
    setAssignee("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ticket?.id, followUpOf?.id]);

  const valid = title.trim().length >= 3 && description.trim().length >= 3 && !!projectId;

  const submit = async () => {
    setBusy(true);
    try {
      const input = { title: title.trim(), description: description.trim(), projectId, priority, module: module || null };
      if (ticket) {
        await updateTicket(ticket.id, input);
        toast.success(t("tickets.toast.updated", { id: ticket.id }));
      } else {
        const { id } = await raiseTicket(kind, { ...input, assignee: assignee || null });
        toast.success(t("tickets.toast.raised", { id }));
        onRaised?.(id);
      }
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      size="lg"
      title={editing ? t("tickets.editTitle", { id: ticket!.id }) : t("tickets.raiseTitle", { kind: t(KIND_LABEL[kind]) })}
      description={editing ? undefined : t("tickets.raiseHint")}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            {t("act.cancel")}
          </Button>
          <Button variant="primary" loading={busy} disabled={!valid} onClick={submit} icon={<Check className="size-4" />}>
            {editing ? t("act.save") : t("tickets.raise")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label hint={`${title.trim().length}/150`}>{t("tickets.field.title")}</Label>
          <Input autoFocus value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} placeholder={t("tickets.field.titlePlaceholder")} />
        </div>
        <div>
          <Label>{t("tickets.field.description")}</Label>
          <Textarea className="min-h-32" value={description} onChange={(e) => setDescription(e.target.value)} placeholder={t("tickets.field.descriptionPlaceholder")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label>{t("tickets.col.project")}</Label>
            <Select
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                // Assignee list project-nusar badalte.
                setAssignee("");
                // Navin project madhe ha module nasel tar kadha.
                if (!ticketModules(e.target.value).some((m) => m.menu === module)) setModule("");
              }}
            >
              <option value="">{t("tickets.field.pickProject")}</option>
              {options.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t("tickets.col.priority")}</Label>
            <Select value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority)}>
              {TICKET_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {priorityLabel(p)}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label hint={t("word.optional")}>{t("tickets.col.module")}</Label>
            <Select value={module} onChange={(e) => setModule(e.target.value)} disabled={ticketModules(projectId).length === 0}>
              <option value="">{projectId && ticketModules(projectId).length === 0 ? t("tickets.module.none") : t("tickets.module.pick")}</option>
              {ticketModules(projectId).map((m) => (
                <option key={m.menu} value={m.menu}>
                  {m.name}
                </option>
              ))}
            </Select>
          </div>
          {!editing && perms.assign && (
            <div>
              <Label hint={t("word.optional")}>{t("tickets.col.assignedTo")}</Label>
              <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} disabled={!assignees}>
                <option value="">{t("tickets.unassigned")}</option>
                {assignees?.map((a) => (
                  <option key={a.uid} value={a.uid}>
                    {a.name} · {a.email}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
        {!editing && (
          <p className="rounded-lg bg-surface-2/70 px-3 py-2 text-[11px] text-muted">
            {t("tickets.raisedAsOpen", { status: statusLabel("open") })}
          </p>
        )}
      </div>
    </Modal>
  );
}

// ── Assign / Reassign ────────────────────────────────────────────────

export function AssignModal({ ticket, onClose }: { ticket: Ticket | null; onClose: () => void }) {
  const assignees = useAssignees(ticket?.kind ?? "client", !!ticket, ticket?.projectId);
  const [busy, setBusy] = useState<string | null>(null);

  const pick = async (uid: string | null) => {
    if (!ticket) return;
    setBusy(uid ?? "none");
    try {
      await assignTicket(ticket.id, uid);
      toast.success(uid ? t("tickets.toast.assigned", { id: ticket.id }) : t("tickets.toast.unassigned", { id: ticket.id }));
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const current = ticket?.assignedTo?.uid ?? null;

  return (
    <Modal
      open={!!ticket}
      onClose={busy ? () => {} : onClose}
      size="sm"
      title={ticket?.assignedTo ? t("tickets.reassignTitle", { id: ticket?.id ?? "" }) : t("tickets.assignTitle", { id: ticket?.id ?? "" })}
      description={ticket && isSarviTicket(ticket) ? `${t("tickets.assignHint")} ${t("tickets.assignSarviNote")}` : t("tickets.assignHint")}
    >
      {!assignees ? (
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      ) : (
        <ul className="-mx-2 max-h-80 space-y-0.5 overflow-y-auto">
          {assignees.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">{t("tickets.noAssignees")}</li>}
          {assignees.map((a) => (
            <li key={a.uid}>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => a.uid !== current && pick(a.uid)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition",
                  a.uid === current ? "bg-accent/10" : "hover:bg-surface-2",
                )}
              >
                <Avatar name={a.name} seed={a.uid} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{a.name}</span>
                  <span className="block truncate text-[11px] text-muted">{a.email}</span>
                </span>
                {busy === a.uid ? (
                  <Loader2 className="size-4 animate-spin text-muted" />
                ) : a.uid === current ? (
                  <Check className="size-4 text-accent" />
                ) : (
                  <UserPlus className="size-4 text-muted" />
                )}
              </button>
            </li>
          ))}
          {current && (
            <li className="mt-1 border-t border-border pt-1">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => pick(null)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400"
              >
                {busy === "none" ? <Loader2 className="size-4 animate-spin" /> : <UserMinus className="size-4" />}
                {t("tickets.unassign")}
              </button>
            </li>
          )}
        </ul>
      )}
    </Modal>
  );
}

// ── Change status ────────────────────────────────────────────────────

/** One menu row: a target status (Hold once per reason) or the owner's Cancel. */
type MenuItem = { key: string; to: TicketStatus; reason?: HoldReason; cancel?: boolean };

/**
 * Next statuses of the workflow (Open → In Process → UAT - Testing → Ready for Approval → Approved → Live → Closed,
 * Hold from any step with a reason). Closed is offered only from Live; super admins can Cancel any open ticket.
 */
export function StatusMenu({ ticket, size = "sm", align = "right" }: { ticket: Ticket; size?: "sm" | "md"; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const me = useAdmin();
  const canCancel = (me?.role === "master" || me?.role === "superAdmin") && ticket.status !== "closed";
  // DEV-000220: only the destinations that are allowed next, one word each, each once. Hold is ONE row; its reason
  // (Fix error / Live failed / Waiting for you) is picked inside it.
  const items: MenuItem[] = [
    ...NEXT_STATUS[ticket.status].map((s): MenuItem => ({ key: s, to: s })),
    // Closed without Live — the owner's own choice, kept apart from the normal flow.
    ...(canCancel && ticket.status !== "live" ? [{ key: "cancel", to: "closed", cancel: true } satisfies MenuItem] : []),
  ];
  const rights = sarviRights(me, ticket);
  const next = items.filter((it) => it.cancel || rights.approve || !["approved", "live", "closed"].includes(it.to));

  useEffect(() => {
    if (!open) return;
    const r = btn.current!.getBoundingClientRect();
    setPos({ top: r.bottom + 6, left: align === "right" ? r.right - 208 : r.left });
    const close = () => setOpen(false);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open, align]);

  const [closing, setClosing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  // The target of the "No code changes yet" warning: Review (DEV-000220) or Approve (DEV-000221). null = closed.
  const [noChangesTo, setNoChangesTo] = useState<"readyForApproval" | "approved" | null>(null);
  const noChanges = noChangesTo !== null;
  const setNoChanges = (v: boolean) => !v && setNoChangesTo(null);
  const [holdOpen, setHoldOpen] = useState(false);

  const change = async (s: TicketStatus, note = "", opts: { holdReason?: HoldReason; cancel?: boolean; confirmNoChanges?: boolean } = {}) => {
    setOpen(false);
    setBusy(true);
    try {
      if (note) await addTicketComment(ticket.id, `Test note: ${note}`);
      await setTicketStatus(ticket.id, s, opts);
      toast.success(t("tickets.toast.status", { id: ticket.id, status: statusLabel(s, opts.holdReason) }));
      if (s === "hold" && isSarviTicket(ticket)) toast.info(t("tickets.holdKept"));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      setClosing(false);
      setCancelling(false);
      setNoChanges(false);
    }
  };

  if (!rights.work) return null;

  return (
    <>
      {/* DEV-000220 (G): Review by hand while Sarvi has made no change / posted no preview. */}
      <ConfirmDialog
        open={noChanges}
        onClose={() => setNoChanges(false)}
        onConfirm={() => change(noChangesTo ?? "readyForApproval", "", { confirmNoChanges: true })}
        loading={busy}
        tone="danger"
        title={t("tickets.noChanges.title")}
        description={t(noChangesTo === "approved" ? "tickets.noChanges.approveBody" : "tickets.noChanges.body", { id: ticket.id })}
        confirmLabel={t(noChangesTo === "approved" ? "tickets.noChanges.approveConfirm" : "tickets.noChanges.confirm")}
      />
      <ConfirmDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        onConfirm={() => change("closed", "", { cancel: true })}
        loading={busy}
        tone="danger"
        title={t("tickets.cancelTitle", { id: ticket.id })}
        description={t("tickets.cancelBody")}
        confirmLabel={t("tickets.cancel")}
      />
      {/* Closing is final — always confirm, with an optional test note. */}
      <ConfirmDialog
        open={closing}
        onClose={() => setClosing(false)}
        onConfirm={(note) => change("closed", note)}
        loading={busy}
        withReason
        reasonPlaceholder={t("tickets.d.testNote")}
        tone="success"
        title={t("tickets.d.closeTitle", { id: ticket.id })}
        description={t("tickets.d.closeBody")}
        confirmLabel={t("tickets.d.close")}
      />
      <Button
        ref={btn}
        size={size}
        disabled={next.length === 0}
        loading={busy}
        title={next.length === 0 ? t("tickets.closedFinal") : t("tickets.changeStatus")}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        {t("tickets.status.short")}
        <ChevronDown className="size-3.5" />
      </Button>
      {open &&
        pos &&
        createPortal(
          <div className="fixed inset-0 z-50" onClick={() => setOpen(false)}>
            <div
              className="animate-pop absolute w-60 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-pop"
              style={{ top: pos.top, left: Math.min(Math.max(8, pos.left), window.innerWidth - 248) }}
              onClick={(e) => e.stopPropagation()}
            >
              <p className="px-2.5 pt-1.5 pb-1 text-[10px] font-semibold tracking-wider text-muted uppercase">
                {t("tickets.moveTo")}
              </p>
              {next.map((it) => (
                <div key={it.key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (it.cancel) {
                        setOpen(false);
                        setCancelling(true);
                      } else if (it.to === "hold") {
                        setHoldOpen((o) => !o);
                      } else if (it.to === "closed") {
                        setOpen(false);
                        setClosing(true);
                      } else if ((it.to === "readyForApproval" || it.to === "approved") && isSarviTicket(ticket) && !ticket.uat) {
                        setOpen(false);
                        setNoChangesTo(it.to);
                      } else void change(it.to);
                    }}
                    className="block w-full rounded-lg px-2.5 py-2 text-left transition hover:bg-surface-2"
                  >
                    {/* One word per option, the hint under it. The current status is never repeated here. */}
                    <span className={cn("block text-sm font-medium", it.cancel && "text-red-600 dark:text-red-400")}>
                      {it.cancel ? t("tickets.status.cancelled") : statusLabel(it.to)}
                    </span>
                    <span className="block text-[11px] leading-snug text-muted">{t(`tickets.hint.${it.cancel ? "cancelled" : it.to}` as MsgKey)}</span>
                  </button>
                  {it.to === "hold" && holdOpen && (
                    <div className="flex flex-wrap gap-1 px-2.5 pb-2">
                      {HOLD_REASONS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => void change("hold", "", { holdReason: r })}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium transition hover:bg-surface-2"
                        >
                          {t(`tickets.hold.${r}` as MsgKey)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {next.length === 0 && <p className="px-2.5 py-2 text-xs text-muted">{t("tickets.noMoves")}</p>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
