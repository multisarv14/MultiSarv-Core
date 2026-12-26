import {
  ArrowDown,
  ArrowRight,
  FileText,
  Paperclip,
  X,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Pencil,
  Trash2,
  PlusCircle,
  RotateCcw,
  Send,
  CheckCircle2,
  Download,
  ExternalLink,
  UserPlus,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import {
  addTicketComment,
  discardTicketWork,
  isReadOnlyTicket,
  isSarviTicket,
  sarviNotStarted,
  startSarviTicket,
  ticketFileUrl,
  uploadTicketFiles,
  TICKET_MAX_FILE,
  TICKET_MAX_FILES,
  type TicketFile,
  KIND_META,
  setTicketStatus,
  useTicket,
  useTicketThread,
  useTicketPeople,
  useTickets,
  type HoldReason,
  type Ticket,
  type TicketComment,
  type TicketKind,
  type TicketStatus,
} from "@/api/tickets";
import { MentionText, MentionTextarea, mentionsIn } from "@/components/MentionTextarea";
import { ErrorState } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/overlay";
import { applyView, loadView } from "./view";
import { MakeLiveBar } from "./MakeLiveBar";
import { Avatar, Badge, Button, Card, EmptyState, Skeleton, Spinner, type Tone } from "@/components/ui/primitives";
import { hasSarvi, isMaster, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { dateTime, stamp } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { SaveToDrive } from "@/components/SaveToDrive";

import {
  AssignModal,
  KIND_LABEL,
  ModuleName,
  PersonCell,
  PriorityBadge,
  ProjectName,
  sarviRights,
  StatusBadge,
  StatusMenu,
  statusLabel,
  TicketFormModal,
  useTicketPerms,
} from "./shared";

// ── Small helpers ────────────────────────────────────────────────────

/** Comment text → paragraphs and bullet lists ("-", "*", "•", "1."). */
function RichText({ text, people, me }: { text: string; people: TicketComment["mentions"]; me: string }) {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  const flush = () => {
    if (!items.length) return;
    blocks.push(
      <ul key={`l${blocks.length}`} className="my-1 list-disc space-y-0.5 pl-5">
        {items.map((x, i) => (
          <li key={i}>
            <MentionText text={x} people={people} me={me} />
          </li>
        ))}
      </ul>,
    );
    items = [];
  };
  for (const line of text.split("\n")) {
    const m = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    if (m) {
      items.push(m[1]);
      continue;
    }
    flush();
    if (line.trim()) {
      blocks.push(
        <p key={`p${blocks.length}`} className="my-1">
          <MentionText text={line} people={people} me={me} />
        </p>,
      );
    }
  }
  flush();
  return <div className="text-sm break-words [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">{blocks}</div>;
}

const LONG_CHARS = 380;
const LONG_LINES = 7;

/** Long text is collapsed (max-height) with a Show more toggle. */
function Collapsible({ text, children, className }: { text: string; children: ReactNode; className?: string }) {
  const long = text.length > LONG_CHARS || text.split("\n").length > LONG_LINES;
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <div className={cn("relative", long && !open && "max-h-36 overflow-hidden")}>
        {children}
        {long && !open && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-surface-2 to-transparent" />}
      </div>
      {long && (
        <button type="button" onClick={() => setOpen((o) => !o)} className="mt-1 text-xs font-medium text-accent hover:underline">
          {open ? t("tickets.d.showLess") : t("tickets.d.showMore")}
        </button>
      )}
    </div>
  );
}

/** Open an attachment in a new tab (download URL is fetched on click). */
function openFile(path: string) {
  const tab = window.open("", "_blank");
  ticketFileUrl(path)
    .then((url) => (tab ? (tab.location.href = url) : window.open(url, "_blank")))
    .catch((err) => {
      tab?.close();
      toast.error(errorMessage(err));
    });
}

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function FileChip({ f, onRemove, progress }: { f: TicketFile | File; onRemove?: () => void; progress?: number }) {
  const name = f.name;
  const path = "path" in f ? f.path : null;
  return (
    <span className="relative inline-flex max-w-full items-center gap-1.5 overflow-hidden rounded-lg border border-border bg-surface px-2 py-1 text-xs">
      {progress !== undefined && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />}
      <FileText className="size-3.5 shrink-0 text-muted" />
      {path ? (
        <button type="button" className="min-w-0 truncate hover:text-accent hover:underline" onClick={() => openFile(path)}>
          {name}
        </button>
      ) : (
        <span className="min-w-0 truncate">{name}</span>
      )}
      <span className="shrink-0 text-muted">{kb(f.size)}</span>
      {path?.startsWith("tickets/") && !onRemove && <SaveToDrive path={path} name={name} className="-my-1 -mr-1 size-6" />}
      {onRemove && (
        <button type="button" disabled={progress !== undefined} aria-label={t("act.close")} className="shrink-0 text-muted hover:text-text" onClick={onRemove}>
          <X className="size-3.5" />
        </button>
      )}
    </span>
  );
}

type Result ="passed" | "failed" | "pending" | "none";

/**
 * Latest test result — derived from the status log: UAT / Ready for Approval = pending, approved = passed,
 * Changes Requested (or back to In Process) = failed. Old tickets that went UAT → Closed count as passed.
 */
function latestResult(status: TicketStatus, comments: TicketComment[] | null): Result {
  if (status === "uat" || status === "readyForApproval") return "pending";
  const last = [...(comments ?? [])].reverse().find((c) => c.type === "status" && (c.from === "uat" || c.from === "readyForApproval"));
  if (!last) return "none";
  return last.to === "closed" || last.to === "approved" ? "passed" : last.to === "inProcess" || last.to === "changesRequested" ? "failed" : "none";
}

const RESULT_TONE: Record<Result, Tone> = { passed: "green", failed: "red", pending: "amber", none: "neutral" };

/** Who has to act next. */
function nextActor(tk: Ticket): { label: string; person: Ticket["assignedTo"] } {
  if (tk.status === "closed") return { label: t("tickets.d.nobody"), person: null };
  // DEV-000220: a Live ticket waits for nobody (a comment on it must not bring the review back).
  if (tk.status === "live") return { label: t("tickets.d.nobodyDone"), person: null };
  // Sarvi is blocked / asked something: the ticket waits for the owner.
  if (tk.status === "hold" && tk.holdReason === "waitingYou") return { label: t("tickets.d.waitYou", { name: tk.raisedBy.name }), person: tk.raisedBy };
  if (tk.status === "uat" || tk.status === "readyForApproval") return { label: t("tickets.d.review", { name: tk.raisedBy.name }), person: tk.raisedBy };
  if (!tk.assignedTo) return { label: t("tickets.d.needsAssignee"), person: null };
  return { label: t("tickets.d.dev", { name: tk.assignedTo.name }), person: tk.assignedTo };
}

// ── Timeline ─────────────────────────────────────────────────────────

/**
 * One entry: a chat bubble for comments, a small line for everything else. The Sarvi page draws a chat-raised ticket's
 * thread with it too.
 */
export function Entry({ c, me, latest }: { c: TicketComment; me: string; latest: boolean }) {
  if (c.type === "comment") {
    const mine = c.by?.uid === me;
    return (
      <li className="flex gap-2.5">
        <Avatar name={c.by?.name ?? "?"} seed={c.by?.uid} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-xs">
            <span className="font-semibold">{c.by?.name}</span>{" "}
            <span className="text-muted" title={dateTime(c.at)}>
              · {stamp(c.at)}
            </span>
            {latest && <Badge tone="blue">{t("tickets.d.latest")}</Badge>}
          </p>
          <Collapsible
            text={c.text ?? ""}
            className={cn(
              "mt-1 rounded-2xl border px-3.5 py-2.5",
              mine ? "rounded-tr-sm border-accent/20 bg-accent/10" : "rounded-tl-sm border-border bg-surface-2",
              latest && "ring-1 ring-accent/30",
            )}
          >
            {c.text && <RichText text={c.text} people={c.mentions} me={me} />}
            {c.files.length > 0 && (
              <div className={cn("flex flex-wrap gap-1.5", c.text && "mt-2")}>
                {c.files.map((f) => (
                  <FileChip key={f.path} f={f} />
                ))}
              </div>
            )}
          </Collapsible>
        </div>
      </li>
    );
  }
  const Icon = c.type === "assign" ? UserPlus : c.type === "edit" ? Pencil : c.type === "created" ? PlusCircle : CircleDot;
  const what =
    c.type === "created" ? (
      t("tickets.log.created")
    ) : c.type === "edit" ? (
      t("tickets.log.edited")
    ) : c.type === "assign" ? (
      c.to ? t("tickets.log.assigned", { name: c.to }) : t("tickets.log.unassigned")
    ) : (
      <span className="inline-flex flex-wrap items-center gap-1.5">
        {t("tickets.log.status")}
        {c.from && <StatusBadge status={c.from as never} />}
        <ArrowRight className="size-3" />
        {c.to && <StatusBadge status={c.to as never} holdReason={(c.reason as HoldReason | undefined) ?? null} />}
      </span>
    );
  return (
    <li className="flex items-center justify-center gap-2 text-[11px] text-muted">
      <Icon className="size-3 shrink-0" />
      <span className="min-w-0">
        <span className="font-medium text-text">{c.by?.name}</span> {what}
      </span>
      <span className="shrink-0" title={dateTime(c.at)}>
        · {stamp(c.at)}
      </span>
    </li>
  );
}

// ── Screen ───────────────────────────────────────────────────────────

function TicketDetail({ kind }: { kind: TicketKind }) {
  const { ticketId } = useParams();
  const perms = useTicketPerms(kind);
  const { data: tk, error, missing } = useTicket(ticketId);
  const me = useAdmin();
  const comments = useTicketThread(ticketId, isMaster(me) && tk?.sarviChat === true);
  const list = useTickets(kind, !isMaster(me)).data;
  // `@mention` — only people who can see this ticket.
  const people = useTicketPeople(ticketId).map((p) => ({ uid: p.uid, name: p.name }));
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState<number[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [confirm, setConfirm] = useState<"close" | "approve" | "back" | "discard" | null>(null);
  const [moving, setMoving] = useState(false);
  const [tab, setTab] = useState<"details" | "discussion">("details");
  const [followUp, setFollowUp] = useState(false);
  const [starting, setStarting] = useState(false);
  const [atBottom, setAtBottom] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);
  const base = KIND_META[kind].path;
  const navigate = useNavigate();

  const { prev, next } = useMemo(() => {
    // Same filters + sort as the list the user came from (saved view).
    const ordered = list ? applyView(list, loadView(kind), me.uid) : [];
    const i = ordered.findIndex((x) => x.id === ticketId);
    return i < 0 ? { prev: null, next: null } : { prev: ordered[i - 1] ?? null, next: ordered[i + 1] ?? null };
  }, [list, ticketId, kind, me.uid]);

  const total = comments?.length ?? 0;
  // Chat order: oldest on top, newest at the bottom next to the comment box.
  const toBottom = (smooth = true) => scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  useEffect(() => {
    if (total) requestAnimationFrame(() => toBottom(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId, total, !!tk]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!tk || (!text.trim() && !files.length)) return;
    setSending(true);
    try {
      const body = text.trim();
      setProgress(files.map(() => 0));
      const uploaded = files.length
        ? await uploadTicketFiles(tk.id, files, (i, p) => setProgress((cur) => cur?.map((v, j) => (j === i ? p : v)) ?? null))
        : [];
      const r = await addTicketComment(tk.id, body, mentionsIn(body, people), uploaded);
      setText("");
      setFiles([]);
      if (r.status) toast.success(t("tickets.toast.status", { id: tk.id, status: statusLabel(r.status) }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
      setProgress(null);
    }
  };

  const addFiles = (picked: FileList | null) => {
    const list = [...(picked ?? [])];
    if (picker.current) picker.current.value = "";
    const big = list.filter((f) => f.size > TICKET_MAX_FILE);
    if (big.length) toast.error(t("tickets.d.tooBig", { name: big[0].name }));
    const ok = list.filter((f) => f.size <= TICKET_MAX_FILE);
    if (files.length + ok.length > TICKET_MAX_FILES) toast.error(t("tickets.d.tooMany", { n: TICKET_MAX_FILES }));
    setFiles((cur) => [...cur, ...ok].slice(0, TICKET_MAX_FILES));
  };

  // DEV-000221: a Sarvi ticket with no preview / code change yet shows the "No code changes yet" warning on Approve too.
  const noPreview = !!tk && isSarviTicket(tk) && !tk.uat;
  const move = async (status: TicketStatus, note = "", confirmNoChanges = false) => {
    if (!tk) return;
    setMoving(true);
    try {
      if (note) await addTicketComment(tk.id, `Test note: ${note}`);
      await setTicketStatus(tk.id, status, confirmNoChanges ? { confirmNoChanges: true } : {});
      toast.success(t("tickets.toast.status", { id: tk.id, status: statusLabel(status) }));
      if (status === "hold" && isSarviTicket(tk)) toast.info(t("tickets.holdKept"));
      setConfirm(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMoving(false);
    }
  };

  const discard = async () => {
    if (!tk) return;
    setMoving(true);
    try {
      await discardTicketWork(tk.id);
      toast.success(t("tickets.d.discardTitle", { id: tk.id }));
      setConfirm(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMoving(false);
    }
  };

  const crumbs = (
    <nav className="mb-4 flex items-center gap-1.5 text-xs text-muted">
      <Link to={base} className="hover:text-text">
        {t(KIND_LABEL[kind])}
      </Link>
      <ChevronRight className="size-3.5" />
      <span className="font-mono text-text">{ticketId}</span>
    </nav>
  );

  if (error) return <>{crumbs}<ErrorState error={new Error(error)} /></>;
  if (missing || (tk && tk.kind !== kind)) {
    return (
      <>
        {crumbs}
        <Card>
          <EmptyState
            title={t("tickets.notFound", { id: ticketId ?? "" })}
            action={
              <Link to={base}>
                <Button size="sm">{t(KIND_LABEL[kind])}</Button>
              </Link>
            }
          />
        </Card>
      </>
    );
  }
  if (!tk) {
    return (
      <>
        {crumbs}
        <Skeleton className="h-96 rounded-2xl" />
      </>
    );
  }

  const result = latestResult(tk.status, comments);
  const actor = nextActor(tk);
  // DEV-000231: Sarvi ticket = actions need Sarvi access; Approve / Close need Master.
  const rights = sarviRights(me, tk);
  const canMove = perms.status && rights.work;
  const inReview = tk.status === "uat" || tk.status === "readyForApproval";
  // Closed is allowed only after Live; a ticket that will never go Live is cancelled from the Status menu instead.
  const canClose = canMove && rights.approve && tk.status === "live";
  // Pending (Ready for Approval + Approved) uses Make Live / Send back (MakeLiveBar); the plain Approve / Request changes stay for UAT.
  const canSendBack = canMove && tk.status === "uat";
  const canApprove = canSendBack && rights.approve;
  // Discard deletes Sarvi's branch — shown only where Sarvi has work to delete (review or Hold).
  const canDiscard = canMove && isSarviTicket(tk) && (inReview || tk.status === "hold");
  const latestId = comments?.filter((c) => c.type === "comment").at(-1)?.id;
  const readOnly = isReadOnlyTicket(tk);
  const notStarted = canMove && sarviNotStarted(tk);
  // One small line about Sarvi's run. It never changes the status (the status field is the only truth).
  const sarviLine = !isSarviTicket(tk)
    ? null
    : tk.status === "hold" && tk.holdReason === "waitingYou"
      ? t("tickets.sarvi.waiting")
      : tk.status === "inProcess" || tk.status === "open"
        ? tk.ceoTaskId
          ? t("tickets.sarvi.working")
          : t("tickets.sarvi.idle")
        : t("tickets.sarvi.idle");
  const answer = () => {
    setTab("discussion");
    setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-ticket-reply] textarea")?.focus(), 50);
  };
  const startSarvi = async () => {
    setStarting(true);
    try {
      await startSarviTicket(tk.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      {/* Full screen split: LEFT = the ticket, RIGHT = discussion. Each part scrolls on its own; tabs on mobile. */}
      <div
        className="relative -mx-4 -mt-6 flex min-h-[460px] flex-col overflow-hidden bg-surface sm:-mx-6 lg:-mx-8"
        style={{ height: "calc(100dvh - 4rem - var(--dock-space, 0px))", marginBottom: "-1.5rem" }}
      >
        {/* Top bar: breadcrumb + Previous / Next */}
        <header className="shrink-0 border-b border-border px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2 text-xs text-muted">
            <Link to={base} className="hover:text-text">
              {t(KIND_LABEL[kind])}
            </Link>
            <ChevronRight className="size-3.5" />
            <span className="font-mono font-semibold text-accent">{tk.id}</span>
            <span className="ml-auto flex items-center gap-1">
              {prev ? (
                <Link to={`${base}/${prev.id}`} title={`${t("tickets.d.prev")} · ${prev.id}`} aria-label={t("tickets.d.prev")}>
                  <Button variant="ghost" size="icon" tabIndex={-1}>
                    <ChevronLeft className="size-4" />
                  </Button>
                </Link>
              ) : (
                <Button variant="ghost" size="icon" disabled aria-label={t("tickets.d.prev")}>
                  <ChevronLeft className="size-4" />
                </Button>
              )}
              {next ? (
                <Link to={`${base}/${next.id}`} title={`${t("tickets.d.next")} · ${next.id}`} aria-label={t("tickets.d.next")}>
                  <Button variant="ghost" size="icon" tabIndex={-1}>
                    <ChevronRight className="size-4" />
                  </Button>
                </Link>
              ) : (
                <Button variant="ghost" size="icon" disabled aria-label={t("tickets.d.next")}>
                  <ChevronRight className="size-4" />
                </Button>
              )}
            </span>
          </div>
        </header>

        {/* Mobile tabs */}
        <div role="tablist" className="grid shrink-0 grid-cols-2 border-b border-border lg:hidden">
          {(["details", "discussion"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                "border-b-2 px-3 py-2.5 text-sm font-medium transition",
                tab === k ? "border-accent text-accent" : "border-transparent text-muted hover:text-text",
              )}
            >
              {t(k === "details" ? "tickets.d.tabDetails" : "tickets.d.tabDiscussion")}
              {k === "discussion" && total > 0 && <span className="ml-1.5 text-xs text-muted">{total}</span>}
            </button>
          ))}
        </div>

        <div className="flex min-h-0 flex-1">
        {/* LEFT — the ticket, always visible on desktop */}
        <section
          className={cn(
            "min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:w-[420px] lg:flex-none lg:border-r lg:border-border xl:w-[460px]",
            tab === "details" ? "block" : "hidden lg:block",
          )}
        >
          <div className="flex flex-col gap-3">
            <div className="min-w-0">
              <h1 className="text-lg font-semibold tracking-tight break-words sm:text-xl">{tk.title}</h1>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <StatusBadge status={tk.status} cancelled={tk.cancelled} release={tk.release} queue={tk.deployQueue} limitWait={tk.limitWait} holdReason={tk.holdReason} apkLater={tk.apkLater} apkBuild={tk.apkBuild} hasTask={!!tk.ceoTaskId} apkChoice={tk.apkChoice} />
                <PriorityBadge priority={tk.priority} />
                <span className="inline-flex items-center gap-1.5 text-muted">
                  {t("tickets.col.assignedTo")}: <PersonCell person={tk.assignedTo} />
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {inReview && tk.uat && (
                <a href={tk.uat.previewUrl} target="_blank" rel="noreferrer">
                  <Button icon={<ExternalLink className="size-3.5" />} tabIndex={-1}>
                    {t("tickets.d.openPreview")}
                  </Button>
                </a>
              )}
              {/* DEV-000220: Download APK on every ticket that has an APK, whatever its status. */}
              {tk.apkUrl && (
                <a href={tk.apkUrl} target="_blank" rel="noreferrer">
                  <Button icon={<Download className="size-3.5" />} tabIndex={-1}>
                    {t("tickets.downloadApk")}
                  </Button>
                </a>
              )}
              {readOnly && perms.raise && (
                <Button icon={<PlusCircle className="size-3.5" />} onClick={() => setFollowUp(true)}>
                  {t("tickets.followUp")}
                </Button>
              )}
              {canMove && <MakeLiveBar ticket={tk} />}
              {canSendBack && (
                <Button icon={<RotateCcw className="size-3.5" />} onClick={() => setConfirm("back")}>
                  {t("tickets.d.requestChanges")}
                </Button>
              )}
              {canDiscard && (
                <Button icon={<Trash2 className="size-3.5" />} onClick={() => setConfirm("discard")}>
                  {t("tickets.d.discard")}
                </Button>
              )}
              {canApprove && (
                <Button variant="primary" icon={<CheckCircle2 className="size-3.5" />} onClick={() => setConfirm("approve")}>
                  {t("tickets.d.approve")}
                </Button>
              )}
              {canClose && (
                <Button variant="primary" icon={<CheckCircle2 className="size-3.5" />} onClick={() => setConfirm("close")}>
                  {t("tickets.d.close")}
                </Button>
              )}
              {perms.assign && (!isSarviTicket(tk) || hasSarvi(me)) && (
                <Button icon={<UserPlus className="size-3.5" />} onClick={() => setAssigning(true)}>
                  {tk.assignedTo ? t("tickets.reassign") : t("tickets.assign")}
                </Button>
              )}
              {/* Other transitions (Start, Hold with a reason, Resume, Cancel) — only the ones that are valid now. */}
              {canMove && <StatusMenu ticket={tk} size="md" />}
              {perms.edit && rights.work && (
                <Button variant="ghost" size="icon" title={t("tickets.edit")} aria-label={t("tickets.edit")} onClick={() => setEditing(true)}>
                  <Pencil className="size-4" />
                </Button>
              )}
            </div>
          </div>

          {sarviLine && <p className="mt-3 text-xs text-muted">{sarviLine}</p>}
          {readOnly && <p className="mt-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">{t("tickets.readOnly", { status: statusLabel(tk.status) })}</p>}
          {notStarted && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              <span className="font-semibold">{t("tickets.sarvi.notStarted")}</span>
              <Button size="sm" loading={starting} onClick={startSarvi}>
                {t("tickets.sarvi.start")}
              </Button>
            </div>
          )}
          {tk.status === "hold" && tk.holdReason === "waitingYou" && tk.sarviAsk && (
            <div className="mt-2 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              <p className="font-semibold text-amber-600">{t("tickets.sarvi.ask")}</p>
              <p className="break-words whitespace-pre-wrap">{tk.sarviAsk}</p>
              <Button size="sm" onClick={answer}>
                {t("tickets.sarvi.answer")}
              </Button>
            </div>
          )}
          {inReview && tk.uat && (
            <p className={cn("mt-3 rounded-xl px-3 py-2 text-xs", tk.uat.tested && tk.uat.failed === 0 ? "bg-surface-2" : "bg-amber-500/10 text-amber-600")}>
              {tk.uat.tested ? t("tickets.d.autoTested", { passed: tk.uat.passed, failed: tk.uat.failed }) : t("tickets.d.autoNotTested")}
            </p>
          )}

          {/* Short summary: latest result + who has to act */}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs">
              <span className="text-muted">{t("tickets.d.result")}</span>
              {result === "none" ? (
                <span className="font-medium">{t("tickets.d.notTested")}</span>
              ) : (
                <Badge tone={RESULT_TONE[result]} dot>
                  {t(`tickets.d.${result}` as "tickets.d.passed")}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs">
              <span className="text-muted">{t("tickets.d.waiting")}</span>
              {actor.person && <Avatar name={actor.person.name} seed={actor.person.uid} size="sm" />}
              <span className="min-w-0 truncate font-medium">{actor.label}</span>
            </div>
          </div>

          {/* Full description — always shown */}
          <h2 className="mt-5 mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("tickets.field.description")}</h2>
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{tk.description}</p>

          <h2 className="mt-5 mb-1.5 text-xs font-semibold tracking-wide text-muted uppercase">{t("tickets.d.details")}</h2>
          <dl className="divide-y divide-border rounded-xl border border-border px-3 text-xs">
            {(
              [
                [t("tickets.col.project"), <ProjectName id={tk.projectId} />],
                [t("tickets.col.module"), <ModuleName module={tk.module} />],
                [t("tickets.col.raisedBy"), <PersonCell person={tk.raisedBy} />],
                [t("tickets.col.created"), dateTime(tk.createdAt)],
                [t("tickets.col.updated"), dateTime(tk.updatedAt)],
              ] as [string, ReactNode][]
            ).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="min-w-0 text-right">{v}</dd>
              </div>
            ))}
          </dl>
          {tk.status === "open" && tk.assignedTo && <p className="mt-3 text-[11px] text-muted">{t("tickets.autoStartHint", { name: tk.assignedTo.name })}</p>}
        </section>

        {/* RIGHT — discussion: timeline scrolls, comment box fixed at the bottom of this part */}
        <section className={cn("relative min-h-0 min-w-0 flex-1 flex-col", tab === "discussion" ? "flex" : "hidden lg:flex")}>
        {/* Timeline */}
        <div
          ref={scroller}
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 lg:px-8"
          onScroll={(e) => {
            const el = e.currentTarget;
            setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
          }}
        >
          {!comments ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : comments.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">{t("tickets.d.empty")}</p>
          ) : (
            <ol className="space-y-4">
              {comments.map((c) => (
                <Entry key={c.id} c={c} me={me.uid} latest={c.id === latestId} />
              ))}
            </ol>
          )}
          {tk.status === "closed" && <p className="mx-auto mt-4 max-w-3xl text-center text-[11px] text-muted">{t("tickets.closedFinal")}</p>}
        </div>
        {!atBottom && (
          <Button
            size="sm"
            className="absolute right-4 bottom-24 z-10 shadow-pop sm:right-8"
            icon={<ArrowDown className="size-3.5" />}
            onClick={() => toBottom()}
          >
            {t("tickets.d.jump")}
          </Button>
        )}

        {/* Comment box — fixed at the bottom: one full-width box (text, file chips, toolbar) */}
        <form data-ticket-reply onSubmit={send} className="shrink-0 border-t border-border bg-surface px-3 py-3 sm:px-6 lg:px-8">
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/csv,video/mp4,video/quicktime,video/webm,application/zip,.doc,.docx,.xls,.xlsx"
            onChange={(e) => addFiles(e.target.files)}
          />
          <div
            className="w-full rounded-xl border border-border bg-surface transition focus-within:border-accent focus-within:ring-3 focus-within:ring-[var(--ring)]"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              if (!e.dataTransfer.files.length) return;
              e.preventDefault();
              addFiles(e.dataTransfer.files);
            }}
            onPaste={(e) => {
              if (!e.clipboardData.files.length) return;
              e.preventDefault();
              addFiles(e.clipboardData.files);
            }}
          >
            <MentionTextarea
              value={text}
              people={people}
              maxLength={2000}
              grow={208}
              onChange={setText}
              placeholder={t("tickets.commentPlaceholder")}
              className="min-h-[4.75rem] resize-none border-0 bg-transparent focus:ring-0"
              rows={3}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
              }}
            />
            {files.length > 0 && (
              <div className="flex flex-wrap gap-1.5 px-3 pb-2">
                {files.map((f, i) => (
                  <FileChip
                    key={`${f.name}-${i}`}
                    f={f}
                    progress={progress?.[i]}
                    onRemove={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                  />
                ))}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 border-t border-border px-2 py-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={<Paperclip className="size-4" />}
                title={t("tickets.d.attach")}
                disabled={sending || files.length >= TICKET_MAX_FILES}
                onClick={() => picker.current?.click()}
              >
                {t("tickets.d.attachShort")}
              </Button>
              <Button variant="primary" size="sm" loading={sending} disabled={!text.trim() && !files.length} icon={<Send className="size-4" />}>
                {t("tickets.comment")}
              </Button>
            </div>
          </div>
          <p className="mt-1 hidden text-[11px] text-muted sm:block">{t("tickets.d.sendHint")}</p>
        </form>
        </section>
        </div>
      </div>

      <TicketFormModal kind={kind} ticket={tk} open={editing} onClose={() => setEditing(false)} />
      <TicketFormModal kind={kind} followUpOf={tk} open={followUp} onClose={() => setFollowUp(false)} onRaised={(id) => navigate(`${base}/${id}`)} />
      <AssignModal ticket={assigning ? tk : null} onClose={() => setAssigning(false)} />
      <ConfirmDialog
        open={confirm === "close"}
        onClose={() => setConfirm(null)}
        onConfirm={(note) => move("closed", note)}
        loading={moving}
        withReason
        reasonPlaceholder={t("tickets.d.testNote")}
        tone="success"
        title={t("tickets.d.closeTitle", { id: tk.id })}
        description={t("tickets.d.closeBody")}
        confirmLabel={t("tickets.d.close")}
      />
      <ConfirmDialog
        open={confirm === "approve"}
        onClose={() => setConfirm(null)}
        onConfirm={() => move("approved", "", noPreview)}
        loading={moving}
        tone={noPreview ? "danger" : "success"}
        title={noPreview ? t("tickets.noChanges.title") : t("tickets.d.approveTitle", { id: tk.id })}
        description={noPreview ? t("tickets.noChanges.approveBody", { id: tk.id }) : t("tickets.d.approveBody")}
        confirmLabel={noPreview ? t("tickets.noChanges.approveConfirm") : t("tickets.d.approve")}
      />
      <ConfirmDialog
        open={confirm === "discard"}
        onClose={() => setConfirm(null)}
        onConfirm={() => discard()}
        loading={moving}
        tone="danger"
        title={t("tickets.d.discardTitle", { id: tk.id })}
        description={t("tickets.d.discardBody")}
        confirmLabel={t("tickets.d.discard")}
      />
      <ConfirmDialog
        open={confirm === "back"}
        onClose={() => setConfirm(null)}
        onConfirm={() => move("inProcess")}
        loading={moving}
        title={t("tickets.d.sendBackTitle", { id: tk.id })}
        description={t("tickets.d.sendBackBody")}
        confirmLabel={t("tickets.d.sendBack")}
      />
    </>
  );
}

export const ClientTicketDetail = () => <TicketDetail key="client" kind="client" />;
export const DevTicketDetail = () => <TicketDetail key="dev" kind="dev" />;
