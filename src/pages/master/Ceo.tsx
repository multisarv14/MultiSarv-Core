import {
  Menu,
  ArrowUp,
  Brain,
  Check,
  ChevronDown,
  Circle,
  CircleHelp,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Globe,
  ImageIcon,
  KeyRound,
  MessageSquare,
  Layers,
  Monitor,
  MoreHorizontal,
  Paperclip,
  Pencil,
  RefreshCw,
  Rocket,
  Search,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  SquarePen,
  Trash2,
  Pin,
  PinOff,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  addCeoProject,
  CEO_BUSY,
  CEO_TICKET_STATUS,
  CEO_MAX_FILE,
  CEO_MAX_FILES,
  ceoAction,
  ceoFileUrl,
  saveCeoSummary,
  ceoQueueMove,
  queuePositions,
  fiveHourBlock,
  refreshCeoUsage,
  usageOld,
  usagePct,
  usageStale,
  usageTone,
  listCeoRepos,
  newCeoProject,
  removeCeoClaudeKey,
  discussCeo,
  deleteCeoChat,
  setCeoChatTopic,
  listSarviTodos,
  setSarviTodo,
  type SarviTodo,
  listCeoChats,
  loadCeoChat,
  readSarviLast,
  saveSarviLast,
  setCeoClaudeKey,
  uploadCeoFiles,
  useCeoClaude,
  useCeoEvents,
  useCeoPending,
  useCeoProjects,
  useCeoTask,
  useCeoTasks,
  useCeoUsage,
  useSarviDraft,
  taskTab,
  type CeoAction,
  type CeoEvent,
  type CeoFile,
  type CeoNewKind,
  type CeoProject,
  type CeoRepo,
  type CeoStatus,
  type CeoStep,
  type CeoUsage,
  type CeoUsageWindow,
  type CeoTask,
  type CeoSavedChat,
} from "@/api/ceo";
import { useWide } from "@/components/layout/PageTitle";
import { SarviLogo } from "@/components/BrandLogos";
import { ProjectLogo } from "@/components/ProjectMark";
import { PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { PickTabs } from "@/pages/master/tickets/PickTabs";
import { MakeLiveBar } from "@/pages/master/tickets/MakeLiveBar";
import { UsageLine } from "@/components/UsageLine";
import { StatusBadge as TicketStatusBadge, pickLabel, statusLabel as ticketStatusLabel, statusTone as ticketStatusTone } from "@/pages/master/tickets/shared";
import { ChangesPanel } from "@/pages/master/CeoChanges";
import { MicButton, PickChips, usePick } from "@/pages/master/SarviBox";
import { SarviDocDialog } from "@/pages/master/SarviDoc";
import { CopyButton, JumpToLatest, markdownPlain, SarviMarkdown, Ticking } from "@/pages/master/SarviMarkdown";
import { markVoiceHandoff, useSarviVoice, VoiceControl } from "@/pages/master/SarviVoice";
import type { VoiceIntent } from "@/lib/voice";
import { Badge, Button, Card, Input, Select, Skeleton, Spinner, Textarea, type Tone } from "@/components/ui/primitives";
import { LimitProbeLine } from "@/components/LimitProbeLine";
import { t, tMaybe, type MsgKey } from "@/i18n";
import { ago, clockIst, clockOrDayIst, dateTime, jobTime, limitTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { isMaster, useAdmin } from "@/context/session";
import { KIND_META, PICK_TABS, TICKET_PICKS, byDeployNumber, firstPick, tabOfTicket, useTicket, useTicketThread, useTickets, type Ticket, type TicketPick, type TicketTab } from "@/api/tickets";
import { Entry as ThreadEntry } from "@/pages/master/tickets/TicketDetail";
import { findTicketProject } from "@/context/projects";
import { cn } from "@/lib/utils";
import { pickSarviResume, type ResumeTarget } from "@/lib/sarviResume";

/** Sarvi tasks show the same statuses (label + colour) as Dev / Client tickets. */
/** `waitingLimit` reads "Waiting for limit reset · 10:10 pm" (the reset time Claude reported); the rest use the ticket wording. */
const statusText = (s: CeoStatus, resetAt?: Date | null, deployCurrent = true) =>
  s === "waitingLimit"
    ? `${t("ceo.status.waitingLimit")}${resetAt ? ` · ${limitTime(resetAt)}` : ""}`
    : s === "waitingYou"
      ? t("ceo.status.waitingYou") // DEV-000260: a question mid-work, not a failure
    : s === "deploying"
      ? t(deployCurrent ? "ceo.status.deploying" : "ceo.queue.waitingShort") // DEV-000193: only the ticket whose turn it is reads "Deploying"
      : ticketStatusLabel(CEO_TICKET_STATUS[s]);

const StatusBadge = ({ status, resetAt, deployCurrent }: { status: CeoStatus; resetAt?: Date | null; deployCurrent?: boolean }) =>
  status === "waitingLimit" || status === "deploying" || status === "waitingYou" ? (
    <Badge tone="amber" dot>
      {statusText(status, resetAt, deployCurrent)}
    </Badge>
  ) : (
    <TicketStatusBadge status={CEO_TICKET_STATUS[status]} />
  );

const isBusy = (task: CeoTask) => task.waiting || CEO_BUSY.includes(task.status);

/** Phone width (below Tailwind `md`, same breakpoint as the chat drawer classes). */
function usePhone() {
  return useSyncExternalStore(
    (cb) => {
      const m = matchMedia("(max-width: 767px)");
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => matchMedia("(max-width: 767px)").matches,
    () => false,
  );
}

/**
 * 5-hour limit at 95% or more: a task must not start (or be queued) silently and fail halfway.
 * `gate(run)` runs `run(false)` at once when there is room; otherwise it opens the warning with the reset time and
 * "Start after reset" (`run(true)`), "Start anyway" (`run(false)`) or Cancel. Render `dialog` once in the component.
 */
function useLimitGate() {
  const usage = useCeoUsage();
  const [ask, setAsk] = useState<{ at: Date; pct: number; run: (afterReset: boolean) => void } | null>(null);
  const gate = (run: (afterReset: boolean) => void) => {
    const at = fiveHourBlock(usage ?? null);
    if (!at) return run(false);
    setAsk({ at, pct: usagePct(usage?.fiveHour) ?? 0, run });
  };
  const choose = (afterReset: boolean) => {
    const a = ask;
    setAsk(null);
    a?.run(afterReset);
  };
  const dialog = (
    <Modal
      open={!!ask}
      onClose={() => setAsk(null)}
      title={t("ceo.limit.title")}
      description={ask ? t("ceo.limit.body", { pct: ask.pct, when: clockOrDayIst(ask.at) }) : undefined}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setAsk(null)}>
            {t("act.cancel")}
          </Button>
          <Button variant="secondary" onClick={() => choose(false)}>
            {t("ceo.limit.startNow")}
          </Button>
          <Button onClick={() => choose(true)}>{t("ceo.limit.startAfter")}</Button>
        </>
      }
    />
  );
  return { gate, dialog };
}

/** Colour of a usage percentage: normal under 70%, amber from 70%, red from 90%. */
const USAGE_TONE_CLASS = { ok: "text-fg", amber: "text-amber-600 dark:text-amber-400", red: "text-red-600 dark:text-red-400" } as const;

/** Claude plan usage — always both windows: "5-hour: 99% · resets 10:10 pm". Same wording as the Flutter app. */
function UsageRows({ usage, claude, detailed }: { usage: CeoUsage | null; claude?: ReturnType<typeof useCeoClaude>; detailed?: boolean }) {
  const row = (label: MsgKey, w: CeoUsageWindow | null | undefined) => {
    const pct = usagePct(w);
    // The reset time already passed → the percentage belongs to a finished window, so mark it as an old reading.
    const old = usageOld(w);
    return (
      <div className="flex items-baseline justify-between gap-2 whitespace-nowrap">
        <span>{t(label)}:</span>
        <span className="min-w-0 truncate text-right">
          {pct != null ? <b className={old ? "font-semibold text-muted line-through" : `font-semibold ${USAGE_TONE_CLASS[usageTone(pct)]}`}>{pct}%</b> : <span>{t("ceo.usage.notReported")}</span>}
          {old ? (
            <span title={dateTime(w!.resetsAt)}> · {t("ceo.usage.old")}</span>
          ) : (
            w?.resetsAt && <span title={dateTime(w.resetsAt)}> · {t("ceo.usage.resets", { when: clockOrDayIst(w.resetsAt) })}</span>
          )}
        </span>
      </div>
    );
  };
  const [asking, setAsking] = useState(false);
  const busy = asking || !!usage?.refreshing;
  // Refresh: the backend starts a probe job; the box updates by itself when the new reading is saved.
  const refresh = () => {
    setAsking(true);
    refreshCeoUsage()
      .catch((err) => toast.error(t("ceo.usage.refreshFailed", { why: errorMessage(err) })))
      .finally(() => setAsking(false));
  };
  const refreshButton = (
    <button type="button" title={t("ceo.usage.refreshTip")} onClick={refresh} disabled={busy} className="inline-flex items-center gap-1 rounded px-1 text-[11px] font-medium text-fg disabled:opacity-60">
      <RefreshCw size={11} className={busy ? "animate-spin" : undefined} />
      {t(busy ? "ceo.usage.refreshing" : "ceo.usage.refresh")}
    </button>
  );
  if (!usage)
    return (
      <div className="space-y-1 text-[11px] text-muted">
        <p>{t("ceo.usage.notReported")}</p>
        {refreshButton}
      </div>
    );
  const stale = usageStale(usage);
  return (
    <div className="space-y-1 text-[11px] text-muted">
      {detailed && (
        <div className="flex items-baseline justify-between gap-2">
          <span>{t("ceo.usage.account")}</span>
          {/* Claude does not report an account name; show only what we really know (type + last 4 of the saved key). */}
          <span className="min-w-0 truncate text-right">
            {claude?.hasKey ? `${t(claude.kind === "subscription" ? "ceo.claude.kindSubscription" : "ceo.claude.kindApiKey")} …${claude.last4}` : t("ceo.usage.accountNone")}
          </span>
        </div>
      )}
      {row("ceo.usage.fiveHour", usage.fiveHour)}
      {row("ceo.usage.weekly", usage.sevenDay)}
      {usage.updatedAt ? (
        <p className={stale ? "font-medium text-amber-600 dark:text-amber-400" : undefined} title={dateTime(usage.updatedAt)}>
          {t(stale ? "ceo.usage.stale" : "ceo.usage.updated", { when: clockIst(usage.updatedAt) })}
        </p>
      ) : (
        <p>{t("ceo.usage.neverUpdated")}</p>
      )}
      {usage.probeError && !usage.refreshing && <p className="text-red-600 dark:text-red-400">{usage.probeError}</p>}
      <LimitProbeLine />
      {refreshButton}
      {(stale || detailed) && <p>{t("ceo.usage.staleNote")}</p>}
      {detailed && <p>{t("ceo.usage.separate")}</p>}
    </div>
  );
}

// ── Chat list: same tabs as the Dev Tickets page (DEV-000192) ──
const NO_PROJECT = "__none";
const FILTER_KEY = "sarvi.chatFilters";

// The deploy sections ("Ready to deploy", "Pending deploy") and the project buttons "Deploy approved (N)" / "Web live" /
// "APK" are gone: a Pending ticket has Make Live and Send back (MakeLiveBar). The deploy queue still runs behind it.

/** Ticket title when known; else the first line of the prompt, cut short. */
function shortTitle(task: CeoTask, titles: Map<string, string>): string {
  const text = (task.ticketId && titles.get(task.ticketId)) || task.command.split("\n")[0].trim();
  return text.length > 70 ? `${text.slice(0, 67)}…` : text;
}

/** The top project filter always starts with no project selected (no saved or default project). */
function loadFilters(): { project: string } {
  return { project: "" };
}

/**
 * Super Admin → CEO agent — ChatGPT sarkha: davikade chats (commands), madhe chat, khali message box.
 * New project / Add repo / shiklele niyam header madhe; Claude key Settings madhe (samor nahi).
 */
export function Ceo() {
  const projects = useCeoProjects();
  const [max, setMax] = useState(200);
  const tasks = useCeoTasks(max);
  const [filters, setFilters] = useState(loadFilters);
  const setFilter = (patch: Partial<typeof filters>) =>
    setFilters((f) => {
      const next = { ...f, ...patch };
      localStorage.setItem(FILTER_KEY, JSON.stringify(next));
      return next;
    });
  const claude = useCeoClaude();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("task");
  const docParam = /^[A-Za-z0-9]{1,64}$/.test(params.get("doc") ?? "") ? params.get("doc") : null;
  // DEV-000265: a saved talk (new chat) open on screen, so it is remembered and can be opened from the list.
  const talkId = selectedId ? null : params.get("talk");
  // A chat older than the loaded list (or opened from a link) is read by id, so a click always opens its chat.
  const inList = tasks?.find((x) => x.id === selectedId) ?? null;
  const direct = useCeoTask(selectedId && tasks && !inList ? selectedId : null);
  const selected = inList ?? direct ?? null;
  const navigate = useNavigate();
  const me = useAdmin();
  const [open, setOpen] = useState<"new" | null>(null);
  const [history, setHistory] = useState(false);
  // Phone: the chat is the first screen (DEV-000265: the last chat opens, like the Claude app); the list is one tap away
  // (the back arrow) and closes again when a chat is picked.
  const phone = usePhone();
  const [listOpen, setListOpen] = useState(false);
  // "New chat" starts a fresh conversation.
  const [round, setRound] = useState(0);
  const listFirst = phone && listOpen;
  /** The owner chose something themselves: a late "open the last chat" must not override it. */
  const acted = useRef(false);

  // DEV-000265: the owner's saved talks — "Earlier talks" on the New chat screen and the side "Chats" list share them.
  const [talks, setTalks] = useState<CeoSavedChat[] | null>(null);
  const refreshTalks = useCallback(() => {
    listCeoChats().then(setTalks, () => setTalks((x) => x ?? []));
  }, []);
  useEffect(() => {
    refreshTalks();
    window.addEventListener("focus", refreshTalks);
    return () => window.removeEventListener("focus", refreshTalks);
  }, [refreshTalks]);

  // DEV-000265: opening Sarvi lands on the chat the owner was in last (saved per user on the server, so the web and the
  // app agree), else their newest talk or task chat. A link with ?task= / ?talk= opens that one instead.
  const [resuming, setResuming] = useState(() => !params.get("task") && !params.get("talk"));
  const tasksNow = useRef(tasks);
  tasksNow.current = tasks;
  useEffect(() => {
    if (!resuming) return;
    let live = true;
    const done = (target: ResumeTarget | null) => {
      if (!live) return;
      live = false;
      if (target && !acted.current) setParams(target.kind === "task" ? { task: target.id } : { talk: target.id }, { replace: true });
      setResuming(false);
    };
    const timer = setTimeout(() => done(null), 8000);
    void (async () => {
      const last = await readSarviLast().catch(() => null);
      if (last) return done(last);
      const list = await listCeoChats().catch(() => [] as CeoSavedChat[]);
      done(pickSarviResume(null, list, tasksNow.current ?? [], me.uid));
    })();
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Remember the chat on screen (the next open, on the web or the app, starts here).
  useEffect(() => {
    if (selectedId) saveSarviLast("task", selectedId);
    else if (talkId) saveSarviLast("talk", talkId);
  }, [selectedId, talkId]);

  /**
   * The talk the New chat screen got for itself (its first message): changing to it must not restart the screen. Any
   * other talk in the address (a list tap, the last chat, or none after New chat) gets a fresh screen, so New chat
   * never keeps showing the talk that was open.
   */
  const ownTalk = useRef<string | null>(null);
  const select = (id: string | null) => {
    acted.current = true;
    setHistory(false);
    setListOpen(false);
    setParams(id ? { task: id } : {}, { replace: !id });
  };
  /** Opens a saved talk (its own screen; a talk that raised a ticket opens that ticket's task chat). */
  const openTalk = (c: { chatId: string; startedTaskId: string | null }) => {
    if (c.startedTaskId) return select(c.startedTaskId);
    acted.current = true;
    setHistory(false);
    setListOpen(false);
    setRound((n) => n + 1);
    setParams({ talk: c.chatId });
  };
  /** The New chat screen's own talk: in the address (no reload of the screen), so it is remembered. */
  const setTalk = (id: string | null) => {
    if (id === talkId) return;
    ownTalk.current = id;
    setParams(id ? { talk: id } : {}, { replace: true });
  };
  const backToList = () => {
    setHistory(false);
    setListOpen(true);
  };
  const close = () => setOpen(null);
  const sent = (id: string) => {
    close();
    select(id);
  };
  // DEV-000231: the Claude account is set by Master only — nobody else gets a button to it.
  const master = isMaster(useAdmin());
  const noKey = master && !!claude && !claude.hasKey;

  const wide = useWide();
  const menu = (
    <>
      <Button variant="ghost" size="icon" title={t("ceo.lessons.tip")} aria-label={t("ceo.lessons.title")} onClick={() => navigate("/ceo/learned")}>
        <Brain className="size-4" />
      </Button>
      {/* "New project" is removed from here and "Add existing repo" lives in Projects. Settings → Sarvi holds the Claude account. */}
    </>
  );
  // Phone var header madhe jaga nahi — chat chya patti madhe "⋯" menu.
  const startNew = () => {
    ownTalk.current = null;
    select(null);
    setRound((n) => n + 1);
    refreshTalks();
  };
  /** DEV-000265: pin a talk as a topic (top of the list, its own notes) or unpin it. */
  const topicTalk = (c: CeoSavedChat) => {
    setTalks((x) => x?.map((y) => (y.chatId === c.chatId ? { ...y, topic: !c.topic } : y)) ?? x);
    setCeoChatTopic(c.chatId, !c.topic).then(refreshTalks, (err) => {
      toast.error(errorMessage(err));
      refreshTalks();
    });
  };
  /** DEV-000265: "Delete chat", as in Claude; the open talk gives way to a new chat. */
  const deleteTalk = async (c: CeoSavedChat) => {
    setTalks((x) => x?.filter((y) => y.chatId !== c.chatId) ?? x);
    try {
      await deleteCeoChat(c.chatId);
    } catch {
      toast.error(t("ceo.talks.deleteFailed"));
    }
    if (c.chatId === talkId) startNew();
    else refreshTalks();
  };
  // DEV-000265: like the Claude app: the chats list on the left of the header, New chat as a small pen on the right.
  const newChatButton = (
    <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("ceo.newChat")} title={t("ceo.newChat")} onClick={startNew}>
      <SquarePen className="size-4" />
    </Button>
  );
  const more = wide ? newChatButton : (
    <>
    {newChatButton}
    <MoreMenu
      dot={noKey}
      items={[
        { icon: <Brain className="size-4" />, label: t("ceo.lessons.title"), onClick: () => navigate("/ceo/learned") },
        ...(master ? [{ icon: <Settings className="size-4" />, label: t("ceo.settings"), onClick: () => navigate("/settings/sarvi"), dot: noKey }] : []),
      ]}
    />
    </>
  );

  return (
    <>
      {/* DEV-000265 (gap 6): a document link opened as an address ("/ceo?doc=<id>", e.g. from the phone app). */}
      {docParam && (
        <SarviDocDialog
          id={docParam}
          onClose={() =>
            setParams((p) => {
              const next = new URLSearchParams(p);
              next.delete("doc");
              return next;
            })
          }
        />
      )}
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            {t("master.nav.ceo")}
            <Badge tone="violet">{t("ceo.beta")}</Badge>
          </span>
        }
        description={t("ceo.subtitle")}
        actions={wide ? menu : undefined}
      />

      {/* Puurna screen: main che padding radd — header khali sagli jaga chat la. */}
      <div
        className="relative -mx-4 -mt-6 flex min-h-[420px] overflow-hidden border-t border-border bg-surface sm:-mx-6 lg:-mx-8"
        style={{ height: "calc(100dvh - 4rem - var(--dock-space, 0px))", marginBottom: "-1.5rem" }}
      >
        {/* Chats (history) — desktop var nehami, phone var button ne. */}
        <aside
          className={cn(
            "absolute inset-y-0 left-0 z-20 flex w-72 max-w-[85%] flex-col border-r border-border bg-surface-2 transition-transform duration-300 ease-out md:static md:translate-x-0 md:bg-surface-2/50",
            listFirst && "w-full max-w-full",
            history || listFirst ? "translate-x-0 shadow-pop" : "-translate-x-full",
          )}
        >
          <ChatList
            onNew={startNew}
            onClose={() => setListOpen(false)}
            tasks={tasks}
            talks={talks ?? []}
            projects={projects ?? []}
            selectedId={selectedId}
            selectedTalk={talkId}
            onSelect={select}
            onTalk={openTalk}
            onDeleteTalk={deleteTalk}
            onTopicTalk={topicTalk}
            filters={filters}
            onFilter={setFilter}
            canMore={!!tasks && tasks.length >= max}
            onMore={() => setMax((m) => m + 300)}
          />
          {/* Claude usage: one small line at the very bottom (the rest of the panel is for the tickets). */}
          <UsageLine className="border-t border-border px-3 py-1.5" />
        </aside>
        <div className={cn("animate-fade absolute inset-0 z-10 bg-black/30 md:hidden", !history && "hidden")} onClick={() => setHistory(false)} />

        <section className={cn("flex min-w-0 flex-1 flex-col", listFirst && "hidden")}>
          {resuming ? (
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          ) : selected ? (
            <TaskChat key={selected.id} task={selected} projects={projects ?? []} onHistory={backToList} more={more} />
          ) : selectedId && !tasks ? (
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          ) : (
            <NewChat
              key={`${round}|${talkId && talkId !== ownTalk.current ? talkId : "own"}`}
              projects={projects ?? []}
              defaultProject={filters.project && filters.project !== NO_PROJECT ? filters.project : ""}
              noKey={noKey}
              talkId={talkId}
              onTalk={setTalk}
              talks={talks}
              onTalksChanged={refreshTalks}
              onSent={select}
              onHistory={backToList}
              onSettings={() => navigate("/settings/sarvi")}
              more={more}
            />
          )}
        </section>
      </div>

      {open === "new" && <NewProjectModal onClose={close} onSent={sent} />}
    </>
  );
}

/** Settings → Sarvi: Claude account, key and usage (moved here from the gear on the Sarvi page). */
export function SarviSettings() {
  const claude = useCeoClaude();
  const usage = useCeoUsage();
  return <SettingsModal claude={claude} usage={usage} onClose={() => {}} inline />;
}

/** Phone var "⋯" — New project, Add repo, niyam, Settings. */
function MoreMenu({ items, dot }: { items: { icon: ReactNode; label: string; onClick: () => void; dot?: boolean }[]; dot?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div ref={box} className="relative">
      <Button variant="ghost" size="icon" className="relative" aria-label={t("ceo.settings")} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal className="size-4" />
        {dot && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-amber-500" />}
      </Button>
      {open && (
        <div className="animate-pop absolute right-0 z-30 mt-1 w-56 rounded-xl border border-border bg-surface p-1 shadow-pop">
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-surface-2"
              onClick={() => {
                setOpen(false);
                i.onClick();
              }}
            >
              <span className="text-muted">{i.icon}</span>
              <span className="flex-1">{i.label}</span>
              {i.dot && <span className="size-2 rounded-full bg-amber-500" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Settings — agent cha Claude account (API key kinva subscription token). Lihita yete, parat disat nahi. */
function SettingsModal({ claude, usage, onClose, inline }: { claude: ReturnType<typeof useCeoClaude>; usage: CeoUsage | null; onClose: () => void; inline?: boolean }) {
  const [keyOpen, setKeyOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"key" | "remove" | null>(null);

  const run = async (kind: "key" | "remove", fn: () => Promise<unknown>, done?: () => void) => {
    setBusy(kind);
    try {
      await fn();
      done?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const closeKey = () => {
    setKeyOpen(false);
    setKey("");
  };
  const saveKey = () =>
    run(
      "key",
      () => setCeoClaudeKey(key.trim()),
      () => {
        closeKey();
        toast.success(t("ceo.claude.saved"));
      },
    );

  const Shell = ({ children }: { children: ReactNode }) =>
    inline ? (
      <Card className="p-5">{children}</Card>
    ) : (
      <Modal open={!keyOpen && !removeOpen} onClose={onClose} title={t("ceo.settings")} description={t("ceo.settingsBody")}>
        {children}
      </Modal>
    );

  return (
    <>
      <Shell>
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <KeyRound className="size-4 text-muted" /> {t("ceo.claude.title")}
          </p>
          {!claude ? (
            <Skeleton className="h-10" />
          ) : (
            <div className="space-y-3 rounded-lg border border-border p-3">
              <p className="text-xs text-muted">
                {t(claude.hasKey && claude.kind === "subscription" ? "ceo.claude.subscriptionHint" : "ceo.claude.apiKeyHint")}
              </p>
              {claude.hasKey ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone="green" dot>
                    {t(claude.kind === "subscription" ? "ceo.claude.kindSubscription" : "ceo.claude.kindApiKey")}
                    <span className="font-mono">…{claude.last4}</span>
                  </Badge>
                  <span className="text-muted" title={dateTime(claude.setAt)}>
                    {t("ceo.claude.setBy", { name: claude.setByName ?? "—", when: ago(claude.setAt) })}
                  </span>
                  <span className="ml-auto flex gap-1">
                    <Button size="sm" onClick={() => setKeyOpen(true)}>
                      {t("ceo.claude.replace")}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-rose-600" icon={<Trash2 className="size-4" />} onClick={() => setRemoveOpen(true)}>
                      {t("ceo.claude.remove")}
                    </Button>
                  </span>
                </div>
              ) : (
                <Button size="sm" variant="primary" icon={<KeyRound className="size-4" />} onClick={() => setKeyOpen(true)}>
                  {t("ceo.claude.add")}
                </Button>
              )}
              <div className="space-y-1">
                <p className="text-xs font-semibold">{t("ceo.usage.title")}</p>
                <UsageRows usage={usage ?? null} claude={claude} detailed />
              </div>
            </div>
          )}
        </div>
      </Shell>

      <Modal
        open={keyOpen}
        onClose={closeKey}
        title={t("ceo.claude.addTitle")}
        description={t("ceo.claude.addBody")}
        footer={
          <>
            <Button variant="ghost" onClick={closeKey}>
              {t("act.cancel")}
            </Button>
            <Button variant="primary" loading={busy === "key"} disabled={!key.trim().startsWith("sk-ant-")} onClick={saveKey}>
              {t("ceo.claude.save")}
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (key.trim().startsWith("sk-ant-")) saveKey();
          }}
          className="space-y-2"
        >
          <Input
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-label={t("ceo.claude.apiKey")}
            autoFocus
          />
          <p className="text-xs text-muted">
            {t("ceo.claude.where")}{" "}
            <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="text-accent">
              console.anthropic.com
            </a>
          </p>
          <p className="text-xs text-muted">
            {t("ceo.claude.whereSubscription")} <code className="rounded bg-surface-2 px-1 font-mono">claude setup-token</code>
          </p>
        </form>
      </Modal>
      <ConfirmDialog
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        onConfirm={() => run("remove", removeCeoClaudeKey, () => setRemoveOpen(false))}
        title={t("ceo.claude.remove")}
        description={t("ceo.claude.removeBody")}
        confirmLabel={t("ceo.claude.remove")}
        tone="danger"
        loading={busy === "remove"}
      />
    </>
  );
}

const KIND_ICON: Record<CeoNewKind, ReactNode> = {
  website: <Globe className="size-5" />,
  webapp: <Monitor className="size-5" />,
  mobile: <Smartphone className="size-5" />,
  webMobile: <Layers className="size-5" />,
};

export function AddProjectModal({ onClose, onSent }: { onClose: () => void; onSent: (id: string) => void }) {
  const [repos, setRepos] = useState<CeoRepo[] | null>(null);
  const [github, setGithub] = useState("");
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listCeoRepos()
      .then(setRepos)
      .catch((err) => {
        toast.error(errorMessage(err));
        setRepos([]);
      });
  }, []);

  const choose = (name: string) => {
    setGithub(name);
    setBranch(repos?.find((r) => r.github === name)?.branch ?? "");
  };
  const submit = async () => {
    setBusy(true);
    try {
      onSent((await addCeoProject(github, branch.trim() || null)).id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("ceo.projects.add")}
      description={t("ceo.projects.addBody")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("act.cancel")}
          </Button>
          <Button variant="primary" loading={busy} disabled={!github} onClick={submit}>
            {t("ceo.projects.addGo")}
          </Button>
        </>
      }
    >
      {!repos ? (
        <Skeleton className="h-10" />
      ) : !repos.length ? (
        <p className="text-sm text-muted">{t("ceo.projects.noRepos")}</p>
      ) : (
        <div className="space-y-3">
          <Select value={github} onChange={(e) => choose(e.target.value)} aria-label={t("ceo.projects.repo")}>
            <option value="">{t("ceo.projects.repo")}</option>
            {repos.map((r) => (
              <option key={r.github} value={r.github} disabled={r.empty}>
                {r.github}
                {r.empty ? ` — ${t("ceo.projects.empty")}` : ""}
              </option>
            ))}
          </Select>
          {github && (
            <label className="block space-y-1 text-xs text-muted">
              {t("ceo.projects.branch")}
              <Input value={branch} onChange={(e) => setBranch(e.target.value)} spellCheck={false} />
            </label>
          )}
        </div>
      )}
    </Modal>
  );
}

function NewProjectModal({ onClose, onSent }: { onClose: () => void; onSent: (id: string) => void }) {
  const [kind, setKind] = useState<CeoNewKind | null>(null);
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = !!kind && name.replace(/[^A-Za-z0-9]/g, "").length >= 3 && idea.trim().length >= 10;

  const submit = async () => {
    if (!kind) return;
    setBusy(true);
    try {
      onSent((await newCeoProject(name.trim(), kind, idea.trim())).id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t("ceo.projects.new")}
      description={t("ceo.projects.newBody")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t("act.cancel")}
          </Button>
          <Button variant="primary" icon={<Sparkles className="size-4" />} loading={busy} disabled={!ok} onClick={submit}>
            {t("ceo.projects.newGo")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <p className="mb-2 text-sm font-medium">{t("ceo.projects.kindQ")}</p>
          <div className="grid grid-cols-2 gap-2">
            {(["website", "webapp", "mobile", "webMobile"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition hover:bg-surface-2",
                  kind === k ? "border-accent bg-accent/5 text-accent" : "border-border",
                )}
              >
                {KIND_ICON[k]}
                <span className="text-sm font-medium">{t(`ceo.kind.${k}` as MsgKey)}</span>
                <span className="text-xs text-muted">{t(`ceo.kind.${k}.hint` as MsgKey)}</span>
              </button>
            ))}
          </div>
        </div>
        <label className="block space-y-1 text-sm font-medium">
          {t("ceo.projects.name")}
          <Input value={name} maxLength={40} placeholder="Garage Pro" onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-1 text-sm font-medium">
          {t("ceo.projects.idea")}
          <Textarea rows={5} value={idea} maxLength={4000} placeholder={t("ceo.projects.ideaPlaceholder")} onChange={(e) => setIdea(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Jodlelya files che chips (box madhe — kadhta yeta; bubble madhe — ughadta yeta). */
function FileChips({
  files,
  onRemove,
  onOpen,
}: {
  files: { name: string; size: number; type: string; preview?: string }[];
  onRemove?: (i: number) => void;
  onOpen?: (i: number) => void;
}) {
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((f, i) => (
        <div
          key={`${f.name}-${i}`}
          className="animate-pop group relative flex max-w-60 items-center gap-2 rounded-xl border border-border bg-surface p-1.5 pr-3 text-left"
        >
          {f.preview ? (
            <img src={f.preview} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
          ) : (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
              {f.type.startsWith("image/") ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}
            </span>
          )}
          <button type="button" className="min-w-0 text-left disabled:cursor-default" disabled={!onOpen} onClick={() => onOpen?.(i)}>
            <span className="block truncate text-xs font-medium">{f.name}</span>
            <span className="block text-[11px] text-muted">{kb(f.size)}</span>
          </button>
          {onRemove && (
            <button
              type="button"
              aria-label={t("act.clear")}
              onClick={() => onRemove(i)}
              className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-text text-bg opacity-90 shadow hover:opacity-100"
            >
              <X className="size-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** DEV-000264: a file sent with a message of the new chat (`path` once uploaded). */
type SentFile = { name: string; size: number; type: string; preview?: string; path?: string };

/** DEV-000264: the files above the user's message, as the task chat shows them; a tap opens an uploaded one. */
function SentFiles({ files }: { files: SentFile[] }) {
  return (
    <div className="mb-1.5 flex max-w-[85%] justify-end sm:max-w-[75%]">
      <FileChips files={files} onOpen={(i) => files[i].path && openFile(files[i].path!)} />
    </div>
  );
}

/** Box madhli file (upload adhi) — image asel tar chhota preview. */
interface Draft {
  file: File;
  preview?: string;
}

function useDrafts() {
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const add = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const tooBig = files.find((f) => f.size > CEO_MAX_FILE);
    if (tooBig) toast.error(t("core.err.ceoBadFiles"));
    setDrafts((d) =>
      [
        ...d,
        ...files
          .filter((f) => f.size <= CEO_MAX_FILE && f.size > 0)
          .map((file) => ({ file, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined })),
      ].slice(0, CEO_MAX_FILES),
    );
  };
  const remove = (i: number) =>
    setDrafts((d) => {
      if (d[i]?.preview) URL.revokeObjectURL(d[i].preview!);
      return d.filter((_, j) => j !== i);
    });
  const clear = () =>
    setDrafts((d) => {
      d.forEach((x) => x.preview && URL.revokeObjectURL(x.preview));
      return [];
    });
  /** DEV-000264: these were sent — out of the box; their previews stay for the message that shows them. */
  const drop = (sent: Draft[]) => setDrafts((d) => d.filter((x) => !sent.includes(x)));
  return { drafts, add, remove, clear, drop };
}

/**
 * ChatGPT sarkha message box — Enter = pathva, Shift+Enter = navin oli; ucchi majkurasobat vadhte.
 * 📎 / drag & drop / paste ne files (25 MB, 10 paryant).
 */
function ChatInput({
  value,
  onChange,
  onSend,
  sending,
  disabled,
  placeholder,
  left,
  drafts,
  autoFocus,
  blocked,
  tools,
  voice,
  onStop,
  stopping,
  queueMode,
  min = 3,
  onFocus,
}: {
  /** The box got focus (the phone keyboard opens): the chat keeps its last message in view. */
  onFocus?: () => void;
  /** Shortest message that can be sent. */
  min?: number;
  /** Voice conversation button + status. */
  voice?: ReactNode;
  /** The model / effort chip; with `left` (the project chip) it sits in the one row of controls under the text. */
  tools?: ReactNode;
  /** Sarvi is working: shows the Stop button. */
  onStop?: () => void;
  stopping?: boolean;
  /** Sarvi is working: the arrow queues the message instead of sending it now. */
  queueMode?: boolean;
  /** Cannot send yet (e.g. no project chosen). */
  blocked?: boolean;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  disabled?: boolean;
  placeholder: string;
  left?: ReactNode;
  drafts: ReturnType<typeof useDrafts>;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const ok = !disabled && !blocked && value.trim().length >= min;
  // DEV-000263: one line when empty, grows with the text up to about 6 lines.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [value]);
  useEffect(() => {
    if (autoFocus && !disabled && matchMedia("(pointer: fine)").matches) ref.current?.focus();
  }, [autoFocus, disabled]);

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-2 sm:px-4 sm:pb-3">
      <div
        onDragOver={(e) => {
          if (disabled || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDrag(false);
          drafts.add(e.dataTransfer.files);
        }}
        className={cn(
          "relative rounded-2xl border bg-surface shadow-card transition-all duration-200",
          "focus-within:border-accent/40 focus-within:shadow-[0_6px_24px_-10px_rgb(0_0_0/0.18)]",
          drag ? "border-accent border-dashed bg-accent/5" : "border-border",
          disabled && "opacity-60",
        )}
      >
        {drafts.drafts.length > 0 && (
          <div className="px-3 pt-3">
            <FileChips
              files={drafts.drafts.map((d) => ({ name: d.file.name, size: d.file.size, type: d.file.type, preview: d.preview }))}
              onRemove={sending ? undefined : drafts.remove}
            />
          </div>
        )}
        {/* DEV-000263: one compact box like Claude's — the text on top, then ONE row of small controls:
            attach · voice · mic · project · model/effort … stop · send. */}
        <input ref={picker} type="file" multiple hidden onChange={(e) => (drafts.add(e.target.files), (e.target.value = ""))} />
        <textarea
          ref={ref}
          rows={1}
          value={value}
          maxLength={4000}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onFocus={onFocus}
          style={{ outline: "none" }}
          onPaste={(e) => {
            if (e.clipboardData.files.length) {
              e.preventDefault();
              drafts.add(e.clipboardData.files);
            }
          }}
          onKeyDown={(e) => {
            // Touch keyboards: Enter is a new line, the send button sends.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia("(pointer: coarse)").matches) {
              e.preventDefault();
              if (ok && !sending) onSend();
            }
          }}
          className="block max-h-[150px] min-h-10 w-full resize-none bg-transparent px-4 pt-3 pb-1 text-sm leading-snug outline-none placeholder:text-muted/70 pointer-coarse:text-base"
        />
        <div className="flex items-center gap-1 px-1.5 pb-1.5">
          <button
            type="button"
            disabled={disabled || sending || drafts.drafts.length >= CEO_MAX_FILES}
            onClick={() => picker.current?.click()}
            aria-label={t("ceo.attach")}
            title={t("ceo.attach")}
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text disabled:opacity-40"
          >
            <Paperclip className="size-4" />
          </button>
          {voice}
          <MicButton value={value} onChange={onChange} disabled={disabled || sending} />
          {/* No overflow here: the model menu opens above the box and must not be clipped; the chips shrink instead. */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {left}
            {tools}
          </div>
          {onStop && (
            <button
              type="button"
              aria-label={t("ceo.stop")}
              title={stopping ? t("ceo.stopping") : t("ceo.stop")}
              disabled={stopping}
              onClick={onStop}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-semibold text-rose-600 transition hover:bg-rose-500/20 disabled:opacity-60 dark:text-rose-400"
            >
              {stopping ? <Spinner className="size-3.5 text-current" /> : <Square className="size-3 fill-current" />}
              {stopping ? t("ceo.stopping") : t("ceo.stop")}
            </button>
          )}
          <button
            type="button"
            aria-label={queueMode ? t("ceo.queue") : t("ceo.send")}
            title={queueMode ? t("ceo.queue") : t("ceo.send")}
            disabled={!ok || sending}
            onClick={onSend}
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full transition-all duration-200",
              ok || sending ? "scale-100 bg-accent text-accent-fg shadow-sm hover:scale-105 hover:opacity-95" : "bg-surface-2 text-muted",
            )}
          >
            {sending ? <Spinner className="size-4 text-current" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
        {drag && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl text-sm font-medium text-accent">
            <Paperclip className="mr-2 size-4" /> {t("ceo.dropHere")}
          </div>
        )}
      </div>
      <p className="mt-1.5 hidden text-center text-[11px] text-muted sm:block">{t("ceo.enterHint")}</p>
    </div>
  );
}

/** "CEO lihitoy…" — teen udya marnare thipke. */
function Typing() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1.5 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${i * 150}ms` }} />
      ))}
    </span>
  );
}

/**
 * DEV-000263: the chat follows new messages only while the owner is at the bottom; scrolled up to read, it stays put and
 * "Jump to latest" shows instead. `follow` changes = something new to show.
 * DEV-000265: content that grows after it is drawn (markdown, pictures, a list that loads late) keeps the chat at the
 * bottom too, so a chat always opens on its newest message. `box` is a callback ref (the box may appear later).
 */
function useStick(follow: unknown[]) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const box = useCallback((node: HTMLDivElement | null) => {
    ref.current = node;
    setEl(node);
  }, []);
  const [away, setAway] = useState(false);
  const awayRef = useRef(false);
  const onScroll = () => {
    const node = ref.current;
    if (!node) return;
    const a = node.scrollHeight - node.scrollTop - node.clientHeight > 240;
    awayRef.current = a;
    setAway(a);
  };
  const toEnd = (smooth = true) => {
    const node = ref.current;
    if (node) node.scrollTo({ top: node.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };
  useEffect(() => {
    if (!awayRef.current) toEnd(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, follow);
  useEffect(() => {
    if (!el || typeof ResizeObserver === "undefined") return;
    const pin = () => {
      if (!awayRef.current) el.scrollTop = el.scrollHeight;
    };
    const watch = new ResizeObserver(pin);
    watch.observe(el);
    for (const child of Array.from(el.children)) watch.observe(child);
    pin();
    return () => watch.disconnect();
  }, [el]);
  return { box, away, onScroll, toEnd };
}

/** Under a Sarvi reply: the time and Copy. */
function ReplyFooter({ at, text }: { at: Date | null | undefined; text: string }) {
  return (
    <div className="mt-1 flex items-center gap-1 text-[11px] text-muted">
      {at && <span title={dateTime(at)}>{clockOrDayIst(at)}</span>}
      <CopyButton text={markdownPlain(text)} />
    </div>
  );
}

/** The owner's message: time + ✓ once the server has it (a clock while it is sending). */
function SentMark({ at, saved, text, onEdit }: { at: Date | null | undefined; saved: boolean; text?: string; onEdit?: () => void }) {
  return (
    <span className="mt-1 flex items-center gap-1 pr-2 text-[11px] text-muted">
      {/* DEV-000265: like Claude, a sent message can be copied, or put back in the box to change and send again. */}
      {text && <CopyButton text={text} />}
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={t("ceo.editResend")}
          title={t("ceo.editResend")}
          className="inline-flex size-7 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <Pencil className="size-3.5" />
        </button>
      )}
      {at && <span title={dateTime(at)}>{clockOrDayIst(at)}</span>}
      {saved ? (
        <Check className="size-3 text-accent" aria-label={t("ceo.sent")} />
      ) : (
        <Clock className="size-3" aria-label={t("ceo.sending")} />
      )}
    </span>
  );
}

/** Chat chya varchi patti — phone var chats ughadnyacha button; `desktop` asel tar motha screen var pan. */
function ChatTop({ onHistory, desktop, more, children }: { onHistory: () => void; desktop?: boolean; more?: ReactNode; children?: ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-h-13 shrink-0 items-center gap-2 border-b border-border bg-surface/80 px-3 py-2 backdrop-blur sm:px-4",
        !desktop && !more && "md:hidden",
      )}
    >
      <Button variant="ghost" size="icon" className="-ml-1 md:hidden" aria-label={t("ceo.backToList")} title={t("ceo.backToList")} onClick={onHistory}>
        <Menu className="size-4" />
      </Button>
      <div className="min-w-0 flex-1">{children}</div>
      {more}
    </div>
  );
}

/**
 * Navin chat (DEV-000246): Sarvi talks first, project optional. The server asks before it creates the ticket, and only
 * a yes starts the work (`ceoDiscuss`).
 */
function NewChat({
  projects,
  defaultProject,
  noKey,
  talkId,
  onTalk,
  talks,
  onTalksChanged,
  onSent,
  onHistory,
  onSettings,
  more,
}: {
  projects: CeoProject[];
  defaultProject: string;
  noKey: boolean;
  /** DEV-000265: the saved talk to show (the last one, or one picked in a list); null = a fresh chat. */
  talkId: string | null;
  /** DEV-000265: the talk on screen got its id on the server (its first message) or was opened: remember it. */
  onTalk: (id: string | null) => void;
  /** DEV-000265: the owner's saved talks (shared with the side list); null = still loading. */
  talks: CeoSavedChat[] | null;
  onTalksChanged: () => void;
  onSent: (id: string) => void;
  onHistory: () => void;
  onSettings: () => void;
  more?: ReactNode;
}) {
  const [command, setCommand] = useState("");
  const [projectId, setProjectId] = useState(defaultProject);
  // "New chat" keeps the project picked in the list filter.
  useEffect(() => setProjectId(defaultProject), [defaultProject]);
  /** `waiting` (DEV-000258): saved on the server, Sarvi answers it with its next reply. */
  // DEV-000263: `at` = sent / answered on this screen (null for a talk opened again); `saved` = the server has it.
  const [turns, setTurns] = useState<{ id: string; you: boolean; text: string; waiting?: boolean; files?: SentFile[]; at?: Date; saved?: boolean }[]>([]);
  /** DEV-000258: replies being written (the box stays open meanwhile). */
  const [replying, setReplying] = useState(0);
  const [chatId, setChatId] = useState<string>(() => talkId ?? crypto.randomUUID());
  const chatIdRef = useRef(chatId);
  chatIdRef.current = chatId;
  /** DEV-000265: the talk's first line (header) once it has one; the server's title for a reopened talk. */
  const [title, setTitle] = useState<string | null>(null);
  /** A reply failed: waiting messages are sent again with the user's next message, not in a loop. */
  const [paused, setPaused] = useState(false);
  // DEV-000258 / DEV-000265: the user's earlier talks, to open one again — every one, newest first; a talk that raised
  // a ticket stays with its ticket and opens that ticket's chat.
  const saved = talks;
  /** Opening a saved talk: a spinner, not the welcome screen, until its messages are here. */
  const [opening, setOpening] = useState(!!talkId);
  const navigate = useNavigate();
  const openApp = (path: string) => navigate(path);
  const stick = useStick([turns, replying]);
  /** DEV-000263: since when Sarvi has been replying ("Sarvi is replying · 8s"). */
  const [replyingSince, setReplyingSince] = useState<Date | null>(null);
  useEffect(() => setReplyingSince(replying > 0 ? (d) => d ?? new Date() : null), [replying]);
  const drafts = useDrafts();
  // DEV-000265: the reply so far while Sarvi writes it.
  const draft = useSarviDraft(replying > 0 ? chatId : null);
  const [pick, setPick] = usePick();
  // Sarvi's replies, for voice mode to read aloud.
  const replies = useMemo(() => turns.filter((x) => !x.you).map((x) => ({ id: x.id, role: "ceo", text: x.text }) as CeoEvent), [turns]);
  const voice = useSarviVoice({
    events: replies,
    busy: replying > 0,
    onText: (text) => send(text),
    // The server decides what counts as a yes, so it gets the spoken words as they were.
    onIntent: (_intent, text) => {
      send(text);
      return null;
    },
  });

  // DEV-000263: no "Shall I start?" any more. When the owner tells Sarvi to start, the server starts it at once (after
  // the reset when the 5-hour limit is nearly full) and answers in one line.
  const send = (spoken?: string) => {
    const text = (spoken ?? command).trim();
    if (!text) return;
    void say(text, false);
  };

  // DEV-000263: an error says what happened in plain words and offers Retry (what waits, or the text back in the box).
  const retry = useRef<() => void>(() => {});
  retry.current = () => {
    setPaused(false);
    if (replying === 0 && turns.some((x) => x.waiting)) void call(null, false);
    else if (command.trim()) send();
  };
  const failed = (err: unknown) => toast.error(errorMessage(err), { duration: 8000, action: { label: t("act.retry"), onClick: () => retry.current() } });

  /** Puts the talk on screen exactly as the server has it (after an error, or when a talk is opened again). */
  const reload = async (id: string) => {
    const r = await loadCeoChat(id);
    if (r.startedTaskId) {
      onSent(r.startedTaskId);
      return;
    }
    // The last `waiting` messages of the user are the ones Sarvi has not answered yet.
    let left = r.waiting;
    const rows = [...r.messages].reverse().map((m) => {
      const waiting = m.you && left > 0;
      if (waiting) left--;
      return { ...m, waiting, files: m.files };
    });
    setChatId(id);
    chatIdRef.current = id;
    // DEV-000265: each message keeps the time the server saved; a message sent on this screen keeps its own.
    setTurns((old) => {
      const times = new Map(old.filter((x) => x.at).map((x) => [`${x.you}|${x.text}`, x.at]));
      return rows.reverse().map(({ at, ...m }) => ({ ...m, saved: true, at: times.get(`${m.you}|${m.text}`) ?? (at ? new Date(at) : undefined) }));
    });
    setTitle(r.title || r.messages.find((m) => m.you)?.text || null);
    if (r.projectId) setProjectId(r.projectId);
    onTalk(id);
  };
  // DEV-000265: open the talk the page was given (the last one, a list tap, or the address), once per talk.
  useEffect(() => {
    if (!talkId || (talkId === chatIdRef.current && turns.length)) return;
    setOpening(true);
    reload(talkId)
      .catch(() => {
        // Gone or not this user's: a fresh chat instead (nothing is shown as an error on the first screen).
        if (chatIdRef.current === talkId) onTalk(null);
      })
      .finally(() => setOpening(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [talkId]);

  /** One call to Sarvi; `text` null = answer what is waiting (flush). `sending`: files attached to this message. */
  const call = async (text: string | null, afterReset: boolean, turnId?: string, sending: Draft[] = []) => {
    const id = chatId;
    setReplying((n) => n + 1);
    try {
      // DEV-000264: the files go with their message, so Sarvi reads them now (and they go with the work later).
      let files: CeoFile[] = [];
      try {
        files = text && sending.length ? await uploadCeoFiles(sending.map((d) => d.file)) : [];
      } catch (err) {
        // Not sent: the message and its files go back to the box.
        failed(err);
        setTurns((x) => x.filter((y) => y.id !== turnId));
        if (text) setCommand((v) => v || text);
        drafts.add(sending.map((d) => d.file));
        return;
      }
      if (files.length) setTurns((x) => x.map((y) => (y.id === turnId ? { ...y, files: files.map((f, i) => ({ ...f, preview: y.files?.[i]?.preview })) } : y)));
      const viaVoice = voice.on;
      const r = await discussCeo(
        {
          chatId: id,
          ...(text ? { text } : { flush: true }),
          projectId: projectId || null,
          ...(files.length && { files }),
          ...(viaVoice && { voice: true }),
          ...(afterReset && { startAfterReset: true }),
        },
        pick,
      );
      if (r.taskId) {
        drafts.clear();
        onTalksChanged();
        if (viaVoice) markVoiceHandoff();
        // DEV-000263: the one-line "Raised DEV-… and started: …" (it is also the last message of the task's chat).
        if (r.reply) toast.success(r.reply);
        onSent(r.taskId);
        return;
      }
      // Sarvi is still replying: this message waits (saved) and is answered with the next reply.
      if (r.queued) {
        setTurns((x) => x.map((y) => (y.id === turnId ? { ...y, saved: true } : y)));
        return;
      }
      setTurns((x) => {
        // Everything up to this message (or all, for a flush) is answered now.
        const upTo = turnId ? x.findIndex((y) => y.id === turnId) : x.length - 1;
        const done = x.map((y, i) => (i <= upTo ? { ...y, waiting: false, saved: true } : y));
        return r.empty || !r.reply ? done : [...done, { id: crypto.randomUUID(), you: false, text: r.reply, at: new Date(), saved: true }];
      });
      onTalksChanged();
    } catch (err) {
      failed(err);
      setPaused(true);
      // What the server kept is what is shown: a saved message stays (it goes with the next reply), an unsaved one comes back to the box.
      const keep = await reload(id).then(
        () => true,
        () => false,
      );
      if (!keep && text) {
        setTurns((x) => x.filter((y) => y.id !== turnId));
        setCommand(text);
        drafts.add(sending.map((d) => d.file));
      }
    } finally {
      setReplying((n) => n - 1);
    }
  };

  const say = (text: string, afterReset: boolean) => {
    // DEV-000264: what is in the box goes with this message, as with Claude.
    const sending = drafts.drafts;
    const files = sending.map((d) => ({ name: d.file.name, size: d.file.size, type: d.file.type, preview: d.preview }));
    // DEV-000263: the message shows at once as a bubble (clock until the server has it).
    const turn = { id: crypto.randomUUID(), you: true, text, waiting: replying > 0, at: new Date(), saved: false, ...(files.length && { files }) };
    setPaused(false);
    setTurns((x) => [...x, turn]);
    // DEV-000265: the talk is saved on the server with this message: remember it, and its first line is its title.
    if (!turns.length) {
      setTitle((v) => v ?? text);
      onTalk(chatId);
    }
    stick.toEnd();
    setCommand("");
    drafts.drop(sending);
    void call(text, afterReset, turn.id, sending);
  };

  // DEV-000258: when Sarvi is free again, the messages that waited are answered together.
  const waitingCount = turns.filter((x) => x.waiting).length;
  useEffect(() => {
    if (replying > 0 || !waitingCount || paused) return;
    const timer = setTimeout(() => void call(null, false), 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replying, waitingCount, paused]);

  return (
    <>
      {/* DEV-000265: a talk shows its first line (on every screen size); a fresh chat says "New chat" (phone only). */}
      <ChatTop onHistory={onHistory} more={more} desktop={!!title}>
        <p className={cn("truncate text-sm font-semibold", !title && "md:hidden")} title={title ?? undefined}>
          {title ? title.split("\n")[0] : t("ceo.newChat")}
        </p>
      </ChatTop>
      {turns.length ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={stick.box} onScroll={stick.onScroll} className="min-h-0 flex-1 overflow-y-auto">
          <ul className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
            {turns.map((x) =>
              x.you ? (
                <li key={x.id} className={cn("animate-rise flex flex-col items-end", x.waiting && "opacity-70")}>
                  {!!x.files?.length && <SentFiles files={x.files} />}
                  <div className="max-w-[85%] rounded-3xl bg-surface-2 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%]">{x.text}</div>
                  {x.at && <SentMark at={x.at} saved={!!x.saved} text={x.text} onEdit={x.saved ? () => setCommand(x.text) : undefined} />}
                  {x.waiting && <span className="mt-1 pr-2 text-[11px] text-muted">{t("ceo.queue.saved")}</span>}
                </li>
              ) : (
                <li key={x.id} className="animate-rise flex items-start gap-3">
                  <CeoAvatar />
                  <div className="min-w-0 flex-1 pt-1 text-sm">
                    <SarviMarkdown text={x.text} onApp={openApp} />
                    <ReplyFooter at={x.at} text={x.text} />
                  </div>
                </li>
              ),
            )}
            {replying > 0 &&
              (draft ? (
                // DEV-000265: the reply as Sarvi writes it, word by word.
                <li className="animate-rise flex items-start gap-3">
                  <CeoAvatar busy />
                  <div className="min-w-0 flex-1 pt-1 text-sm">
                    <SarviMarkdown text={draft} onApp={openApp} />
                    <span className="text-xs font-medium text-muted">
                      <Ticking label={t("ceo.replying")} since={replyingSince} />
                    </span>
                  </div>
                </li>
              ) : (
                <li className="animate-rise flex items-center gap-3">
                  <CeoAvatar busy />
                  <Typing />
                  <span className="text-xs font-medium text-muted">
                    <Ticking label={t("ceo.replying")} since={replyingSince} />
                  </span>
                </li>
              ))}
          </ul>
        </div>
        <JumpToLatest visible={stick.away} onClick={() => stick.toEnd()} />
        </div>
      ) : opening ? (
        <div className="flex flex-1 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <div className="animate-fade flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 text-center">
          <SarviLogo className="size-16" />
          <h2 className="mt-5 text-2xl font-semibold tracking-tight sm:text-3xl">{t("ceo.welcome")}</h2>
          <p className="mt-2 max-w-md text-sm text-muted">{t("ceo.welcomeHint")}</p>
          {noKey && (
            <button
              type="button"
              onClick={onSettings}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
            >
              <KeyRound className="size-3.5" /> {t("ceo.needKeyShort")}
            </button>
          )}
          <OpenItems />
          {!!saved?.length && (
            <div className="mt-8 w-full max-w-md text-left">
              <p className="px-1 pb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("ceo.talks.title")}</p>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                {saved.slice(0, 6).map((c) => (
                  <li key={c.chatId}>
                    <button
                      type="button"
                      onClick={() => (c.startedTaskId ? onSent(c.startedTaskId) : void reload(c.chatId).catch((err) => toast.error(errorMessage(err))))}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-surface-2"
                    >
                      <span className="min-w-0 flex-1 truncate">{c.title}</span>
                      {c.startedTaskId && <TalkTicketChip id={c.ticketId ?? null} />}
                      {c.waiting > 0 && <span className="shrink-0 rounded-full bg-accent/10 px-2 text-[11px] font-medium text-accent">{t("ceo.talks.waiting", { n: c.waiting })}</span>}
                      <span className="shrink-0 text-[11px] text-muted">{ago(new Date(c.updatedAt))}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <ChatInput
        value={command}
        onChange={setCommand}
        onSend={() => send()}
        sending={false}
        drafts={drafts}
        autoFocus
        min={1}
        voice={<VoiceControl voice={voice} />}
        placeholder={t("ceo.placeholder")}
        onFocus={() => stick.toEnd()}
        tools={<PickChips pick={pick} onChange={setPick} />}
        left={
          // DEV-000263: a small chip (short name or "No project"), in the box's one row of controls.
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label={t("ceo.projects.title")}
            title={projectName(projects, projectId || null) ?? t("ceo.noProject")}
            className="h-8 w-auto min-w-0 max-w-36 shrink cursor-pointer truncate rounded-full border border-border bg-surface-2/60 pr-7 pl-3 text-xs font-medium text-muted transition outline-none hover:text-text focus:border-accent"
          >
            <option value="">{t("ceo.noProject")}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        }
      />
    </>
  );
}

/** DEV-000265: "Ticket DEV-000265" on a talk that raised its ticket (a tap on the row opens that ticket's chat). */
const TalkTicketChip = ({ id }: { id: string | null }) => (
  <span className="shrink-0 rounded-full bg-accent/10 px-2 text-[11px] font-medium whitespace-nowrap text-accent">{id ? t("ceo.talks.ticket", { id }) : t("ceo.talks.started")}</span>
);

const CeoAvatar = ({ busy }: { busy?: boolean }) => (
  <div className="relative flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-accent">
    <SarviLogo className="size-6" />
    {busy && <span className="absolute -inset-0.5 animate-spin rounded-full border-2 border-transparent border-t-accent" />}
  </div>
);

const projectName = (projects: CeoProject[], id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? id) : null);

type ChatListProps = {
  onNew: () => void;
  onClose: () => void;
  tasks: CeoTask[] | null;
  /** DEV-000265: the owner's saved talks, listed under "Chats" with the chat-only tasks, newest activity first. */
  talks: CeoSavedChat[];
  projects: CeoProject[];
  selectedId: string | null;
  selectedTalk: string | null;
  onSelect: (id: string) => void;
  onTalk: (c: CeoSavedChat) => void;
  /** DEV-000265: "Delete chat" on a saved talk (asked once more before it goes). */
  onDeleteTalk: (c: CeoSavedChat) => void;
  /** DEV-000265: pin / unpin a talk as a topic. */
  onTopicTalk: (c: CeoSavedChat) => void;
  filters: { project: string };
  onFilter: (patch: Partial<{ project: string }>) => void;
  canMore: boolean;
  onMore: () => void;
};

/**
 * DEV-000221: the Working / Pending / Live / More buttons and the Chats chip are on screen from the first paint, even while
 * the Sarvi tasks are still loading (the rows show a skeleton meanwhile); they used to appear only after the tasks arrived.
 */
function ChatList(props: ChatListProps) {
  return <ChatListBody {...props} tasks={props.tasks ?? []} loading={!props.tasks} />;
}

/** Davikadchi chats list — command chi pahili oli, status cha thipka, vel. */
function ChatListBody({
  loading,
  tasks,
  talks,
  projects,
  selectedId,
  selectedTalk,
  onSelect,
  onTalk,
  onDeleteTalk,
  onTopicTalk,
  filters,
  onFilter,
  canMore,
  onMore,
  onNew,
  onClose,
}: Omit<ChatListProps, "tasks"> & { tasks: CeoTask[]; loading: boolean }) {
  // The owner's own button; null = not chosen yet, so the first button that has chats is shown (never an empty one).
  const [chosen, setChosen] = useState<TicketPick | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  /** Task being moved in the deploy queue (its arrows are disabled until the server answers). */
  const [moving, setMoving] = useState<string | null>(null);
  /** DEV-000265: the talk whose Delete was tapped once (the second tap deletes it). */
  const [deleting, setDeleting] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [pickOpen, setPickOpen] = useState(false);
  const [pickQ, setPickQ] = useState("");
  const me = useAdmin();
  const navigate = useNavigate();
  // Dev tickets by id: the ONE status source of every row (DEV-000192) and the short title (the task's own text is the whole prompt).
  const devTickets = useTickets("dev", !isMaster(me)).data;
  const ticketById = new Map((devTickets ?? []).map((tk) => [tk.id, tk]));
  // DEV-000220: a ticket row = a Sarvi task that follows a Dev ticket. Chat-only and Learn tasks are listed apart ("Chats")
  // and never counted as tickets, so these numbers equal the Tickets page. While the tickets load, every linked task counts.
  const [showChats, setShowChats] = useState(false);
  const ticketTitles = new Map([...ticketById].map(([id, tk]) => [id, tk.title]));
  const pickRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickOpen) return;
    const off = (e: MouseEvent) => {
      if (!pickRef.current?.contains(e.target as Node)) setPickOpen(false);
    };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [pickOpen]);

  // One row per ticket (its newest Sarvi task, as the ticket follows that one); chats without a ticket each have a row.
  const newest = new Map<string, CeoTask>();
  for (const x of tasks) {
    if (!x.ticketId) continue;
    const o = newest.get(x.ticketId);
    if (!o || (x.updatedAt ?? x.createdAt)!.getTime() > (o.updatedAt ?? o.createdAt)!.getTime()) newest.set(x.ticketId, x);
  }
  const inProject = (task: CeoTask, id: string) => !id || (id === NO_PROJECT ? !task.projectId : task.projectId === id);
  const q = search.trim().toLowerCase();
  const matchesSearch = (task: CeoTask) =>
    !q ||
    task.command.toLowerCase().includes(q) ||
    (task.ticketId ?? "").toLowerCase().includes(q) ||
    (ticketTitles.get(task.ticketId ?? "") ?? "").toLowerCase().includes(q) ||
    (projectName(projects, task.projectId) ?? "").toLowerCase().includes(q);
  // DEV-000221: EVERY Dev ticket is a row, exactly like the Tickets page. A ticket with no Sarvi task (a developer's, an Open
  // one, or one Sarvi has not started) has `task: null`; its tab is still the ticket's own, so the numbers match.
  type Row = { task: CeoTask | null; ticket: Ticket | null; tab: TicketTab };
  const ticketMatches = (tk: Ticket) =>
    !q || tk.id.toLowerCase().includes(q) || tk.title.toLowerCase().includes(q) || (findTicketProject(tk.projectId)?.name ?? "").toLowerCase().includes(q);
  const ticketInProject = (tk: Ticket, id: string) => !id || (id === NO_PROJECT ? !tk.projectId : tk.projectId === id);
  const rowTime = (r: Row) => (r.task ? (r.task.updatedAt ?? r.task.createdAt) : (r.ticket?.updatedAt ?? r.ticket?.createdAt))?.getTime() ?? 0;
  // ONE function decides what each tab lists for a project; tab counts and the list both use it (and the search), so a
  // number always equals the rows shown. The tab of a row is its ticket's tab — the same as on the Dev Tickets page.
  const isTicketRow = (x: CeoTask) => !!x.ticketId && (!devTickets || ticketById.has(x.ticketId));
  const rowsFor = (v: TicketPick, id: string): Row[] =>
    [
      ...tasks
        .filter((x) => isTicketRow(x) && newest.get(x.ticketId!) === x && matchesSearch(x) && inProject(x, id))
        .map((x): Row => {
          const ticket = (x.ticketId && ticketById.get(x.ticketId)) || null;
          return { task: x, ticket, tab: taskTab(x, ticket) };
        }),
      ...(devTickets ?? [])
        .filter((tk) => !newest.has(tk.id) && ticketMatches(tk) && ticketInProject(tk, id))
        .map((tk): Row => ({ task: null, ticket: tk, tab: tabOfTicket(tk) })),
    ]
      .filter((r) => PICK_TABS[v].includes(r.tab))
      // DEV-000227: Review follows the Make Live sequence (deploy number); everything else is newest first.
      .sort((a, b) => (v === "pending" ? byDeployNumber(a.ticket, b.ticket) : 0) || rowTime(b) - rowTime(a));
  const countIn = (v: TicketPick, id: string) => rowsFor(v, id).length;
  const projectIds = [...new Set([...tasks.map((x) => x.projectId), ...(devTickets ?? []).map((x) => x.projectId)].filter((x): x is string => !!x))];
  const options = projectIds.map((id) => ({ id, name: projects.find((p) => p.id === id)?.name ?? findTicketProject(id)?.name ?? id })).sort((a, b) => a.name.localeCompare(b.name));
  if (tasks.some((x) => !x.projectId)) options.push({ id: NO_PROJECT, name: t("ceo.f.noProject") });
  const allOptions = [{ id: "", name: t("ceo.f.allProjects") }, ...options];
  const current = allOptions.find((o) => o.id === filters.project) ?? allOptions[0];
  const pickList = allOptions.filter((o) => !pickQ.trim() || o.name.toLowerCase().includes(pickQ.trim().toLowerCase()));
  const tabCount = Object.fromEntries(TICKET_PICKS.map((v) => [v, countIn(v, filters.project)])) as Record<TicketPick, number>;
  const view = chosen ?? firstPick((p) => tabCount[p]);
  const setView = setChosen;
  const chatRows: Row[] = tasks
    .filter((x) => !isTicketRow(x) && matchesSearch(x) && inProject(x, filters.project))
    .map((x): Row => ({ task: x, ticket: null, tab: taskTab(x, null) }))
    .sort((a, b) => rowTime(b) - rowTime(a));
  // DEV-000265: "Chats" = the saved talks (today's included) and the Sarvi tasks with no ticket, in ONE list sorted by
  // last activity. A talk that raised a ticket stays here with its ticket chip and opens that ticket's chat.
  const talkRows = talks.filter(
    (c) =>
      (!filters.project || (filters.project === NO_PROJECT ? !c.projectId : c.projectId === filters.project)) &&
      (!q || c.title.toLowerCase().includes(q) || (c.ticketId ?? "").toLowerCase().includes(q)),
  );
  // DEV-000265: pinned topics first.
  type ChatItem = { at: number; key: string; pin: boolean; node: () => ReactNode };
  const chatItems: ChatItem[] = [
    ...chatRows.map((r): ChatItem => ({ at: rowTime(r), key: r.task!.id, pin: false, node: () => renderRow(r) })),
    ...talkRows.map((c): ChatItem => ({ at: c.updatedAt, key: `talk-${c.chatId}`, pin: !!c.topic, node: () => renderTalk(c) })),
  ].sort((a, b) => Number(b.pin) - Number(a.pin) || b.at - a.at);
  const tabRows = showChats ? chatRows : rowsFor(view, filters.project);
  const listEmpty = showChats ? !chatItems.length : !tabRows.length;

  // Deploy queue: number of every approved / deploying task in its project's queue (1..N), in the order they deploy.
  const queue = queuePositions(tasks);
  const move = async (task: CeoTask, to: number) => {
    setMoving(task.id);
    try {
      await ceoQueueMove(task.id, to);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMoving(null);
    }
  };

  // A ticket with no Sarvi task: same look, no queue actions. A tap opens its Sarvi chat if it has one, else the ticket page.
  const renderTicketOnly = ({ ticket, tab }: Row) => {
    if (!ticket) return null;
    const proj = findTicketProject(ticket.projectId);
    return (
      <li key={ticket.id} className="group relative">
        <button
          className="w-full min-w-0 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-surface"
          onClick={() => (ticket.ceoTaskId ? onSelect(ticket.ceoTaskId) : navigate(`${KIND_META.dev.path}/${ticket.id}`))}
          title={ticket.title}
        >
          <p className="line-clamp-2 text-[13px] leading-snug break-words">
            <span className="font-medium text-accent">{ticket.id} · </span>
            {ticket.title.length > 70 ? `${ticket.title.slice(0, 67)}…` : ticket.title}
          </p>
          <p className="flex items-center gap-1 truncate text-[11px] leading-snug font-medium text-muted">
            {proj && <ProjectLogo projectId={proj.id} name={proj.name} size="xs" />}
            <span className="truncate">{proj?.name ?? ticket.projectId ?? t("ceo.f.noProject")}</span>
          </p>
          <p className="flex items-center gap-1 text-[11px] leading-snug">
            <span className={cn("size-1.5 shrink-0 rounded-full", DOT[ticketStatusTone(tab)])} />
            <span className={cn("truncate font-medium", TEXT[ticketStatusTone(tab)])}>{ticketStatusLabel(tab, ticket.holdReason)}</span>
            <span className="shrink-0 text-muted">· {ticket.assignedTo ? ticket.assignedTo.name : t("ceo.row.noAssignee")}</span>
          </p>
        </button>
        {BAR_TABS.includes(tab) && <MakeLiveBar ticket={ticket} className="px-2.5 pb-1.5" />}
      </li>
    );
  };

  // DEV-000265: one saved talk under "Chats": its first line, ticket chip when it raised one, project and age.
  const renderTalk = (c: CeoSavedChat) => {
    const on = c.chatId === selectedTalk || (!!c.startedTaskId && c.startedTaskId === selectedId);
    return (
      <li key={`talk-${c.chatId}`} className="group relative">
        <button className={cn("w-full min-w-0 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-surface", on && "bg-surface shadow-card")} onClick={() => onTalk(c)} title={c.title}>
          <p className="line-clamp-2 pr-12 text-[13px] leading-snug break-words">{c.title}</p>
          <p className="flex items-center gap-1 text-[11px] leading-snug text-muted">
            {c.topic ? <Pin className="size-3 shrink-0 text-accent" /> : <MessageSquare className="size-3 shrink-0" />}
            {c.startedTaskId ? <TalkTicketChip id={c.ticketId ?? null} /> : <span className="shrink-0 font-medium">{t("ceo.talks.talk")}</span>}
            {c.waiting > 0 && <span className="shrink-0 font-medium text-accent">· {t("ceo.talks.waiting", { n: c.waiting })}</span>}
            <span className="truncate">· {projectName(projects, c.projectId) ?? t("ceo.f.noProject")}</span>
            <span className="shrink-0">· {ago(new Date(c.updatedAt))}</span>
          </p>
        </button>
        {/* DEV-000265: pin as a topic (top of the list, its own notes). */}
        <button
          type="button"
          className={cn("absolute top-1.5 right-8 rounded-md p-1 text-muted opacity-0 transition group-hover:opacity-100 hover:bg-surface-2 hover:text-accent focus:opacity-100", deleting === c.chatId && "hidden")}
          aria-label={t(c.topic ? "ceo.talks.unpin" : "ceo.talks.pin")}
          title={t(c.topic ? "ceo.talks.unpin" : "ceo.talks.pin")}
          onClick={() => onTopicTalk(c)}
        >
          {c.topic ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        </button>
        {/* DEV-000265: Delete chat — the first tap asks, the second deletes. */}
        <button
          type="button"
          className={cn(
            "absolute top-1.5 right-1.5 rounded-md p-1 text-muted opacity-0 transition group-hover:opacity-100 hover:bg-surface-2 hover:text-rose-600 focus:opacity-100",
            deleting === c.chatId && "bg-rose-600 px-2 text-[11px] font-medium text-white opacity-100 hover:bg-rose-700 hover:text-white",
          )}
          aria-label={t("ceo.talks.delete")}
          title={t("ceo.talks.delete")}
          onClick={() => {
            if (deleting !== c.chatId) return setDeleting(c.chatId);
            setDeleting(null);
            onDeleteTalk(c);
          }}
          onBlur={() => setDeleting((d) => (d === c.chatId ? null : d))}
        >
          {deleting === c.chatId ? t("ceo.talks.deleteSure") : <Trash2 className="size-3.5" />}
        </button>
      </li>
    );
  };

  const renderRow = (row: Row) => {
    if (!row.task) return renderTicketOnly(row);
    const { task, ticket, tab } = row;
    // The status is the ticket's own — "Hold - Fix Error" included — so this page and the Tickets page always agree; only
    // the two Sarvi-only waiting states keep their wording. Pending tickets get Make Live / Send back under the row.
    const own = task.status === "waitingLimit" || task.status === "deploying";
    const statusName = own ? statusText(task.status, task.limitResetAt, task.deployCurrent) : ticketStatusLabel(tab, ticket?.holdReason);
    const tone = own ? "amber" : ticketStatusTone(tab);
    // Live but not released everywhere yet: say what is still pending (web / APK), and "APK later".
    const pendingRelease = !own && (tab === "live" || tab === "approved") && ticket ? (["web", "apk"] as const).filter((k) => ticket.release[k] === "pending").map((k) => t(`tickets.release.${k}.pending` as MsgKey)) : [];
    if (ticket?.apkLater && tab === "live") pendingRelease.push(t("tickets.apkLater"));
    const title = shortTitle(task, ticketTitles);
    // Deploy queue: "#2 of 5" + Sarvi's one-line reason; the waiting ones get arrows to change the order.
    const q = queue.get(task.id);
    const running = task.status === "deploying" && task.deployCurrent;
    const movable = isMaster(me) && task.status === "approved" && !!q && q.total > 1;
    const runningN = tasks.filter((x) => x.kind === "command" && x.projectId === task.projectId && x.status === "deploying").length;
    return (
      <li key={task.id} className="group relative">
       <div className="flex items-center">
        <button
          className={cn("min-w-0 flex-1 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-surface", task.id === selectedId && "bg-surface shadow-card")}
          onClick={() => onSelect(task.id)}
          title={task.command}
        >
          <p className="line-clamp-2 text-[13px] leading-snug break-words">
            {q && (
              <span className="mr-1 inline-block rounded bg-accent/10 px-1 text-[11px] font-semibold text-accent tabular-nums" title={task.queueReason ?? undefined}>
                #{q.pos}
              </span>
            )}
            {task.ticketId && <span className="font-medium text-accent">{task.ticketId} · </span>}
            {title}
          </p>
          {q && (
            <p className="truncate text-[11px] leading-snug text-muted" title={task.queueReason ?? undefined}>
              {running ? t("ceo.queue.now") : task.status === "deploying" ? t("ceo.queue.waiting", { n: q.pos }) : t("ceo.queue.of", { n: q.pos, total: q.total })}
              {task.queueReason ? ` · ${task.queueReason}` : ""}
            </p>
          )}
          <p className="flex items-center gap-1 truncate text-[11px] leading-snug font-medium text-muted">
            {task.projectId && <ProjectLogo projectId={task.projectId} name={projectName(projects, task.projectId) ?? undefined} size="xs" />}
            <span className="truncate">{projectName(projects, task.projectId) ?? t("ceo.f.noProject")}</span>
          </p>
          <p className="flex items-center gap-1 text-[11px] leading-snug">
            <span className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} />
            <span className={cn("truncate font-medium", TEXT[tone])}>
              {statusName}
              {pendingRelease.length ? ` · ${pendingRelease.join(" · ")}` : ""}
            </span>
            <span className="shrink-0 text-muted">· {ago(task.createdAt)}</span>
          </p>
        </button>
        {movable && q && (
          // DEV-000206 (9): one position picker instead of two tiny arrows (easy to mis-click) — the owner picks the exact place.
          <select
            value={q.pos}
            disabled={moving === task.id}
            onChange={(e) => move(task, Number(e.target.value))}
            title={t("ceo.queue.moveTo")}
            aria-label={t("ceo.queue.moveTo")}
            className="ml-0.5 h-7 shrink-0 rounded border border-border bg-bg px-1 text-[11px] font-semibold tabular-nums text-fg"
          >
            {Array.from({ length: q.total - runningN }, (_, i) => runningN + 1 + i).map((n) => (
              <option key={n} value={n}>
                #{n}
              </option>
            ))}
          </select>
        )}
       </div>
        {ticket && BAR_TABS.includes(tab) && <MakeLiveBar ticket={ticket} className="px-2.5 pb-1.5" />}
      </li>
    );
  };

  return (
    <>
      <div className="relative flex items-center gap-1.5 p-3 pb-2" ref={pickRef}>
        <button
          type="button"
          title={t("ceo.newChat")}
          aria-label={t("ceo.newChat")}
          onClick={onNew}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-text"
        >
          <SquarePen className="size-4" />
        </button>
        <button
          type="button"
          title={t("ceo.f.search")}
          aria-label={t("ceo.f.search")}
          aria-pressed={searchOpen}
          onClick={() => {
            if (searchOpen) setSearch("");
            setSearchOpen((o) => !o);
          }}
          className={cn(iconBtn, searchOpen || q ? "border-accent bg-accent/10 text-accent" : idleBtn)}
        >
          <Search className="size-4" />
        </button>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={pickOpen}
          title={current.name}
          aria-label={current.name}
          onClick={() => setPickOpen((o) => !o)}
          className={cn("inline-flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition", filters.project ? "border-accent bg-accent/10 text-accent" : idleBtn)}
        >
          {filters.project && filters.project !== NO_PROJECT ? (
            <ProjectLogo projectId={filters.project} name={current.name} size="xs" />
          ) : (
            <FolderKanban className="size-4 shrink-0" />
          )}
          <span className="min-w-0 flex-1 truncate text-left">{current.name}</span>
          <ChevronDown className="size-3.5 shrink-0" />
        </button>
        <Button variant="ghost" size="icon" className="size-8 shrink-0 md:hidden" aria-label={t("act.close")} onClick={onClose}>
          <X className="size-4" />
        </Button>
        {pickOpen && (
          <div className="absolute top-[3.25rem] right-3 left-3 z-30 rounded-xl border border-border bg-surface p-2 shadow-pop">
            <Input
              icon={<Search className="size-4" />}
              value={pickQ}
              onChange={(e) => setPickQ(e.target.value)}
              placeholder={t("ceo.f.searchProjects")}
              aria-label={t("ceo.f.searchProjects")}
              className="h-8"
              autoFocus
            />
            <ul className="mt-1.5 max-h-64 space-y-0.5 overflow-y-auto" role="listbox">
              {pickList.map((o) => (
                <li key={o.id || "all"}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={filters.project === o.id}
                    onClick={() => {
                      onFilter({ project: o.id });
                      setPickOpen(false);
                      setPickQ("");
                    }}
                    className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-2", filters.project === o.id && "bg-accent/10 font-semibold text-accent")}
                  >
                    {o.id && o.id !== NO_PROJECT && <ProjectLogo projectId={o.id} name={o.name} size="xs" />}
                    <span className="min-w-0 flex-1 truncate">{o.name}</span>
                  </button>
                </li>
              ))}
              {!pickList.length && <li className="px-2 py-2 text-xs text-muted">{t("ceo.f.noMatch")}</li>}
            </ul>
          </div>
        )}
      </div>
      {searchOpen && (
        <div className="px-3 pb-2">
          <Input
            icon={<Search className="size-4" />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("ceo.f.search")}
            aria-label={t("ceo.f.search")}
            className="h-8"
            autoFocus
          />
        </div>
      )}
      {/* Same tabs, names, order and counts as the Dev Tickets page; small chips that wrap so nothing is cut off. */}
      <div className="mx-3">
        <PickTabs
          value={view}
          counts={tabCount}
          onChange={(p) => {
            setShowChats(false);
            setView(p);
          }}
        />
        {/* Chats = saved talks + Sarvi tasks with no ticket (chat-only, Learn, new project). Not tickets, so never in the counts above. */}
        <button
          type="button"
          aria-pressed={showChats}
          onClick={() => setShowChats((s) => !s)}
          className={cn("mb-2 inline-flex items-center gap-1 rounded-lg border px-3 py-1 text-xs font-semibold", showChats ? "border-[#475569] bg-[#475569] text-white" : "border-[#475569] bg-surface-2 text-text hover:bg-border")}
        >
          {t("ceo.f.chats")} <span className="tabular-nums">{chatItems.length}</span>
        </button>
      </div>
      {loading ? (
        <div className="space-y-1.5 p-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-10" />
          ))}
        </div>
      ) : !tasks.length && !(devTickets ?? []).length && !talks.length ? (
        <p className="px-4 py-3 text-xs text-muted">{t("ceo.empty")}</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {listEmpty ? (
            // One empty message only (never empty sections), with a button to each other tab that has chats.
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-2.5 py-3 text-xs text-muted">
              <span>{filters.project ? t("ceo.f.nothingFor", { name: current.name }) : t("tickets.nothingHere")}</span>
              {TICKET_PICKS.filter((v) => v !== view && tabCount[v] > 0).map((v) => (
                <button key={v} type="button" onClick={() => setView(v)} className="rounded-md bg-accent/10 px-2 py-0.5 font-semibold text-accent hover:bg-accent/20">
                  {t("ceo.f.inTab", { n: tabCount[v], tab: pickLabel(v) })}
                </button>
              ))}
            </div>
          ) : (
            <ul className="space-y-0.5">{showChats ? chatItems.map((x) => x.node()) : tabRows.map(renderRow)}</ul>
          )}
          {canMore && (
            <div className="p-1">
              <Button size="sm" variant="ghost" className="w-full" onClick={onMore}>
                {t("ceo.f.older")}
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

const iconBtn = "inline-flex size-8 shrink-0 items-center justify-center rounded-lg border transition";
const idleBtn = "border-border bg-surface text-fg hover:border-accent/60";

const TEXT: Record<Tone, string> = {
  neutral: "text-muted",
  accent: "text-accent",
  green: "text-emerald-600",
  amber: "text-amber-600",
  red: "text-rose-600",
  blue: "text-sky-600",
  violet: "text-violet-600",
  cyan: "text-cyan-600",
};

/** DEV-000252: rows whose status has a button (Review = Approve, Approved = Make Live, Hold = Resume); Live keeps Build APK in ⋮. */
const BAR_TABS: TicketTab[] = ["readyForApproval", "approved", "live", "hold", "waitingYou"];

const DOT: Record<Tone, string> = {
  neutral: "bg-muted",
  accent: "bg-accent",
  green: "bg-emerald-500",
  amber: "bg-amber-500",
  red: "bg-rose-500",
  blue: "bg-sky-500",
  violet: "bg-violet-500",
  cyan: "bg-cyan-500",
};

/** Agent che uttar — ``` blocks (diff stat, errors) monospace madhe. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split("```").map((part, i) =>
        i % 2 ? (
          <pre key={i} className="my-2 overflow-x-auto rounded-lg bg-surface-2 p-2 font-mono text-[11px] leading-relaxed">
            {part.replace(/^\w*\n/, "").trim()}
          </pre>
        ) : (
          <span key={i} className="whitespace-pre-wrap">
            {part.trim()}
          </span>
        ),
      )}
    </>
  );
}

/**
 * DEV-000263: when the current run started, as well as the data tells: the owner's latest message or action (it is what
 * starts a run), else when the task was made; later if this screen saw the run start. Never in the future.
 */
function runStartedAt(task: CeoTask, events: CeoEvent[] | null | undefined, seenBusy: Date | null): Date | null {
  let at: Date | null = null;
  for (const e of events ?? []) if (e.role === "you" && e.at && (!at || e.at > at)) at = e.at;
  at ??= task.createdAt;
  if (seenBusy && (!at || seenBusy > at)) at = seenBusy;
  return at && at.getTime() > Date.now() ? new Date() : at;
}

function EventItem({ e, projects, owner }: { e: CeoEvent; projects: CeoProject[]; owner: string | null }) {
  const navigate = useNavigate();
  if (e.role === "you") {
    const text =
      !e.action || e.action === "changes"
        ? e.text
        : e.action === "pick"
          ? t("ceo.act.pick", { name: projectName(projects, e.projectId) ?? "" })
          : e.action === "deployApproved"
            ? e.text || t("ceo.act.deployApproved")
            : // Never show a raw key: an action without a label falls back to the stored text.
              tMaybe(`ceo.act.${e.action}`, e.text ?? e.action);
    return (
      <li className="animate-rise flex flex-col items-end gap-2">
        {e.files.length > 0 && <FileChips files={e.files} onOpen={(i) => openFile(e.files[i].path)} />}
        {text && (
          <div className="max-w-[85%] rounded-3xl bg-surface-2 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%]">{text}</div>
        )}
        {/* Every message in this list is saved on the server, so it has its ✓. */}
        <p className="flex items-center gap-1 px-2 text-[11px] text-muted" title={dateTime(e.at)}>
          <span className="font-medium">{e.byName ?? owner ?? "—"}</span> · {e.at ? clockOrDayIst(e.at) : "—"}
          <Check className="size-3 text-accent" aria-label={t("ceo.sent")} />
        </p>
      </li>
    );
  }
  if (e.role === "system") {
    return (
      <li
        className={cn(
          "animate-rise rounded-xl px-3 py-2 text-xs break-words",
          e.error ? "border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300" : "text-center text-muted",
        )}
      >
        <Rich text={e.text ?? ""} />
      </li>
    );
  }
  return (
    <li className="animate-rise flex gap-3">
      <CeoAvatar />
      <div className="min-w-0 flex-1 pt-1 text-sm leading-relaxed break-words">
        {/* DEV-000263: headings, lists, bold, code and links as a chat app shows them. */}
        <SarviMarkdown text={e.text ?? ""} onApp={(path) => navigate(path)} />
        {e.link && (
          <a href={e.link} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
            <Download className="size-4" /> {t("ceo.downloadApk")}
          </a>
        )}
        <ReplyFooter at={e.at} text={e.text ?? ""} />
      </div>
    </li>
  );
}

/** Jodleli file navin tab madhe. */
function openFile(path: string) {
  const tab = window.open("", "_blank");
  ceoFileUrl(path)
    .then((url) => (tab ? (tab.location.href = url) : window.open(url, "_blank")))
    .catch((err) => {
      tab?.close();
      toast.error(errorMessage(err));
    });
}

const LinkButton = ({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium hover:bg-surface-2 pointer-coarse:h-10"
  >
    {icon}
    {children}
  </a>
);

/**
 * DEV-000171: the 2-line summary Sarvi saved when the task finished. The next job on this project reads it, so the
 * CEO can correct it here (no passwords or keys — the server rejects them).
 */
function TaskSummary({ task }: { task: CeoTask }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  // DEV-000231: Sarvi learns from the summary, so only Master corrects it.
  const master = isMaster(useAdmin());
  if (!task.summary) return null;
  const save = async () => {
    setSaving(true);
    try {
      await saveCeoSummary(task.id, text.trim());
      toast.success(t("ceo.summary.saved"));
      setEdit(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <li className="rounded-2xl border border-border bg-surface-2 px-4 py-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">
          {t("ceo.summary.title")}
          {task.summaryEdited ? ` · ${t("ceo.summary.corrected")}` : ""}
        </p>
        {master && !edit && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setText(task.summary ?? "");
              setEdit(true);
            }}
          >
            {t("ceo.summary.edit")}
          </Button>
        )}
      </div>
      {edit ? (
        <div className="mt-2 space-y-2">
          <Textarea rows={3} value={text} maxLength={500} autoFocus onChange={(e) => setText(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setEdit(false)}>
              {t("ceo.summary.cancel")}
            </Button>
            <Button size="sm" variant="primary" loading={saving} disabled={text.trim().length < 3} onClick={() => void save()}>
              {t("ceo.summary.save")}
            </Button>
          </div>
        </div>
      ) : (
        <p className="mt-1 whitespace-pre-line">{task.summary}</p>
      )}
    </li>
  );
}

/** DEV-000259: Sarvi's work as a plain checklist — ✓ done, spinner in progress, ○ not started, ✕ stopped there. */
function StepChecklist({ steps, className }: { steps: CeoStep[]; className?: string }) {
  return (
    <ol className={cn("space-y-1.5 text-sm", className)} aria-label={t("ceo.steps.label")}>
      {steps.map((s, i) => (
        <li key={`${i}-${s.text}`} className="flex items-start gap-2">
          <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center" aria-label={t(`ceo.steps.${s.state}` as MsgKey)}>
            {s.state === "done" ? (
              <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
            ) : s.state === "doing" ? (
              <Spinner className="size-4 text-accent" />
            ) : s.state === "failed" ? (
              <X className="size-4 text-red-600 dark:text-red-400" />
            ) : (
              <Circle className="size-3.5 text-muted" />
            )}
          </span>
          <span className={cn("min-w-0 flex-1", s.state === "todo" && "text-muted", s.state === "doing" && "font-medium")}>{s.text}</span>
        </li>
      ))}
    </ol>
  );
}

/** DEV-000265: Sarvi's open items from chat (like Claude's task list), with a one-tap Done. Hidden when there are none. */
function OpenItems() {
  const [items, setItems] = useState<SarviTodo[] | null>(null);
  useEffect(() => {
    let live = true;
    listSarviTodos().then((x) => live && setItems(x), () => live && setItems([]));
    return () => {
      live = false;
    };
  }, []);
  if (!items?.length) return null;
  const tone = (s: SarviTodo["state"]) => (s === "waitingYou" ? "bg-accent/10 text-accent" : s === "blocked" ? "bg-rose-500/10 text-rose-600" : "bg-surface-2 text-muted");
  const done = (x: SarviTodo) => {
    setItems((l) => l?.filter((y) => y.id !== x.id) ?? l);
    setSarviTodo(x.id, "done").catch((err) => {
      toast.error(errorMessage(err));
      setItems((l) => (l ? [x, ...l] : l));
    });
  };
  return (
    <div className="mt-8 w-full max-w-md text-left">
      <p className="px-1 pb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("ceo.todos.title")}</p>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
        {items.slice(0, 8).map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate">{x.title}</span>
              {x.note && <span className="block truncate text-[11px] text-muted">{x.note}</span>}
            </span>
            {x.state !== "done" && <span className={cn("shrink-0 rounded-full px-2 text-[11px] font-medium", tone(x.state))}>{t(`ceo.todos.${x.state}` as MsgKey)}</span>}
            <button type="button" className="shrink-0 rounded-md p-1 text-muted hover:bg-surface-2 hover:text-emerald-600" aria-label={t("ceo.todos.done")} title={t("ceo.todos.done")} onClick={() => done(x)}>
              <Check className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TaskChat({ task, projects, onHistory, more }: { task: CeoTask; projects: CeoProject[]; onHistory: () => void; more?: ReactNode }) {
  const admin = useAdmin();
  const navigate = useNavigate();
  // A Sarvi chat is Master's: others see the task's status here, not its thread or attachments.
  const hidden = task.masterChat && !isMaster(admin);
  const events = useCeoEvents(task.id, hidden);
  const project = projects.find((p) => p.id === task.projectId) ?? null;
  // The header status is the ticket's own (same as the list and the Dev Tickets page).
  const headTicket = useTicket(task.ticketId ?? undefined).data;
  // A ticket raised from a Sarvi chat: Master sees its thread here, drawn exactly as on the ticket page.
  const chatOn = isMaster(admin) && headTicket?.sarviChat === true;
  const thread = useTicketThread(chatOn ? headTicket.id : undefined, chatOn);
  const latestId = thread?.filter((c) => c.type === "comment").at(-1)?.id;
  const busy = isBusy(task);
  const [acting, setActing] = useState<CeoAction | null>(null);
  const [confirm, setConfirm] = useState<"approve" | "reject" | null>(null);
  // DEV-000231: Approve / deploy, and the answer to Sarvi's yes / no question, are Master only.
  const master = isMaster(admin);
  const masterOnlyAnswer = task.asking && !master;
  const [changes, setChanges] = useState("");
  const [other, setOther] = useState("");
  const drafts = useDrafts();
  const [pick, setPick] = usePick();
  // DEV-000258: messages sent while Sarvi works or replies — saved on the task, answered together when Sarvi is free.
  const waitingMsgs = useCeoPending(task.id, hidden) ?? [];
  /** A reply failed: waiting messages go again with the next message, not in a loop. */
  const [paused, setPaused] = useState(false);
  const limit = useLimitGate();
  // DEV-000260: Sarvi stopped mid-work with a question; the answer continues the same work (same branch and session).
  const answering = task.status === "waitingYou" && !!task.askCeo;
  // DEV-000263: the owner's messages shown at once, before the server has saved them (they go when it has).
  const [outgoing, setOutgoing] = useState<{ id: string; text: string; at: Date; files: SentFile[] }[]>([]);
  useEffect(() => {
    if (!events || !outgoing.length) return;
    const saved = (o: { text: string; at: Date }) =>
      events.some((e) => e.role === "you" && (e.text ?? "").trim() === o.text && (!e.at || e.at.getTime() >= o.at.getTime() - 120_000));
    if (outgoing.some(saved)) setOutgoing((x) => x.filter((o) => !saved(o)));
  }, [events, outgoing]);
  const [replyingSince, setReplyingSince] = useState<Date | null>(null);
  // When this screen saw the current run start (a restart after a limit wait, "Try now").
  const [seenBusy, setSeenBusy] = useState<Date | null>(null);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (busy && !wasBusy.current) setSeenBusy(new Date());
    wasBusy.current = busy;
  }, [busy]);
  // DEV-000265: the reply so far while Sarvi writes it in this task's chat (as in a new chat).
  const taskDraft = useSarviDraft(acting === "changes" && !hidden ? `task-${task.id}` : null);
  const stick = useStick([events?.length, thread?.length, task.progress, outgoing.length, acting, taskDraft.length > 0]);

  const act = async (action: CeoAction, extra: { text?: string; flush?: boolean; projectId?: string; voice?: boolean; startAfterReset?: boolean } = {}) => {
    // A message is talked over first (`ceoDiscuss`). The answer to Sarvi's mid-work question starts work, so the 5-hour
    // limit warning is asked then. DEV-000263: work the owner tells Sarvi to do waits for the reset on the server.
    if (action === "changes" && !extra.flush && answering && extra.text !== "no" && extra.startAfterReset === undefined) {
      limit.gate((afterReset) => void act(action, { ...extra, startAfterReset: afterReset }));
      return;
    }
    // DEV-000263: the message shows at once as a bubble (clock until saved), and "Sarvi is replying" starts right away.
    const said =
      action === "changes" && !extra.flush && extra.text?.trim()
        ? { id: crypto.randomUUID(), text: extra.text.trim(), at: new Date(), files: drafts.drafts.map((d) => ({ name: d.file.name, size: d.file.size, type: d.file.type, preview: d.preview })) }
        : null;
    setActing(action);
    if (action === "changes") setReplyingSince(new Date());
    if (said) {
      setOutgoing((x) => [...x, said]);
      stick.toEnd();
    }
    try {
      if (action === "changes") {
        const text = extra.text ?? "";
        // DEV-000264: the files go with their message, so Sarvi reads them now (and they go with the work its yes starts).
        const sending = extra.flush ? [] : drafts.drafts;
        const files = sending.length ? await uploadCeoFiles(sending.map((d) => d.file)) : [];
        const r = await discussCeo(
          {
            taskId: task.id,
            ...(extra.flush ? { flush: true } : { text }),
            ...(files.length && { files }),
            ...(extra.voice && { voice: true }),
            ...(extra.startAfterReset && { startAfterReset: true }),
          },
          pick,
        );
        if (!extra.flush) setChanges((v) => (v.trim() === text ? "" : v));
        // Sent: the task's chat shows them with the message now.
        drafts.drop(sending);
        if (r.started) drafts.clear();
      } else await ceoAction(task.id, action, extra);
      setConfirm(null);
    } catch (err) {
      if (said) setOutgoing((x) => x.filter((o) => o.id !== said.id));
      // DEV-000263: Retry sends what waits on the task, or the text that stayed in the box.
      toast.error(errorMessage(err), action === "changes" ? { duration: 8000, action: { label: t("act.retry"), onClick: () => retryRef.current(extra) } } : undefined);
      // DEV-000258: a failed reply leaves the messages waiting on the task; they go again with the next message.
      if (action === "changes") setPaused(true);
    } finally {
      setActing(null);
      setReplyingSince(null);
      // The server has it by now; if the list has not shown it yet, the copy goes a little later.
      if (said) setTimeout(() => setOutgoing((x) => x.filter((o) => o.id !== said.id)), 6000);
    }
  };
  const retryRef = useRef<(extra: { text?: string; flush?: boolean; startAfterReset?: boolean }) => void>(() => {});
  retryRef.current = (extra) => {
    setPaused(false);
    if (waitingMsgs.length) void act("changes", { flush: true });
    else if (!extra.flush && extra.text?.trim()) void act("changes", { text: extra.text, startAfterReset: extra.startAfterReset });
  };

  // Stop only exists for a normal command that is routing / working (the server checks the same).
  const stoppable = task.kind === "command" && ["routing", "working"].includes(task.status);
  // A finished / discarded chat whose ticket is still open (not Closed, Live or Discarded) can be answered: the reply starts new work on the ticket.
  const reopenable = !busy && !!headTicket && !["closed", "live"].includes(headTicket.status) && ["rejected", "done"].includes(task.status);
  // Waiting for the Claude limit: the box stays usable; the server saves the message (or answers "Check limit").
  const waiting = task.status === "waitingLimit";
  const typing = !hidden && !masterOnlyAnswer && (stoppable || waiting || (!busy && ["preview", "approved", "failed", "deployed", "waitingYou"].includes(task.status)) || reopenable);
  const sendWhileWaiting = () => {
    if (drafts.drafts.length) {
      toast.error(t("ceo.waitLimit.noFiles"));
      return;
    }
    void act("changes", { text: changes.trim(), startAfterReset: false });
  };
  // DEV-000258: while Sarvi works or replies, a message is saved on the task at once (none replaces another) and is
  // talked over with the others when Sarvi is free. DEV-000264: the files in the box wait with it.
  const queue = (spoken?: string) => {
    const text = (spoken ?? changes).trim();
    if (!text) return;
    if (!spoken) setChanges("");
    setPaused(false);
    const sending = drafts.drafts;
    drafts.drop(sending);
    (sending.length ? uploadCeoFiles(sending.map((d) => d.file)) : Promise.resolve([] as CeoFile[]))
      .then((files) => discussCeo({ taskId: task.id, text, ...(files.length && { files }), ...(spoken && { voice: true }) }, pick))
      .catch((err) => {
        toast.error(errorMessage(err));
        if (!spoken) setChanges((v) => v || text);
        drafts.add(sending.map((d) => d.file));
      });
  };
  const unqueue = (id: string) => void discussCeo({ taskId: task.id, removeQueued: id }).catch((err) => toast.error(errorMessage(err)));

  const canChange = !hidden && !masterOnlyAnswer &&!busy && (["preview", "approved", "failed", "deployed", "waitingYou"].includes(task.status) || reopenable);
  // Hold that came from "Deploy approved" (same test as the server): the latest error line is the batch's Hold line.
  const deployHold = (events ?? []).findLast((e) => e.error)?.text?.includes("Not deployed — Hold") === true;

  // DEV-000258: Sarvi is free again → the messages that waited are talked over together, once.
  useEffect(() => {
    if (!waitingMsgs.length || !canChange || acting || paused) return;
    const timer = setTimeout(() => void act("changes", { flush: true }), 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingMsgs.length, canChange, acting, paused]);

  // Voice conversation: spoken messages are normal chat messages; short commands drive the same buttons as taps.
  const voice = useSarviVoice({
    events: events ?? undefined,
    busy,
    onText: (text) => {
      if (hidden || text.length < (answering ? 1 : 3)) return;
      if (canChange && !acting) void act("changes", { text, voice: true });
      else if (stoppable || acting === "changes") {
        queue(text);
        voice.say(t("ceo.voice.say.queued"));
      } else voice.say(t("ceo.voice.say.nothing"));
    },
    onIntent: (intent: VoiceIntent, text: string) => {
      // Destructive actions: the spoken command only opens the confirm dialog; "yes" (or a tap) confirms.
      if (confirm === "approve" || confirm === "reject") {
        if (intent === "yes") {
          void act(confirm);
          return t("ceo.voice.say.confirmed");
        }
        if (intent === "no" || intent === "cancel") {
          setConfirm(null);
          return t("ceo.voice.say.cancelled");
        }
      }
      switch (intent) {
        case "approve":
          if (!master || task.status !== "preview" || busy) break;
          setConfirm("approve");
          return t("ceo.voice.say.confirmApprove");
        case "reject":
          if (!["preview", "failed", "waitingYou"].includes(task.status) || busy) break;
          setConfirm("reject");
          return t("ceo.voice.say.confirmReject");
        case "run":
          if (canChange && !acting && changes.trim().length >= 3) {
            void act("changes", { text: changes.trim(), voice: true });
            return null;
          }
          // DEV-000263: a spoken "go ahead" / "do it" tells Sarvi to start what was agreed in the chat.
          if (canChange && !acting) {
            void act("changes", { text, voice: true });
            return null;
          }
          break;
        case "stop":
        case "cancel":
          if (stoppable) {
            void act("stop");
            return t("ceo.voice.say.stopping");
          }
          if (task.status === "waitingLimit") {
            void act("cancel");
            return t("ceo.voice.say.cancelled");
          }
          if (waitingMsgs.length) {
            unqueue(waitingMsgs[waitingMsgs.length - 1].id);
            return t("ceo.voice.say.cancelled");
          }
          break;
        case "diff": {
          const el = document.getElementById("sarvi-changes");
          if (!el) return t("ceo.voice.say.noDiff");
          el.scrollIntoView({ block: "center", behavior: "smooth" });
          return t("ceo.voice.say.diff");
        }
      }
      return t("ceo.voice.say.nothing");
    },
  });
  const branch = project?.branch ?? "main";
  const showLinks = (task.previewUrl || task.apkUrl) && ["preview", "deployed"].includes(task.status);
  // Release buttons only while there is something not released yet; otherwise show a status line.
  // Old tasks (no pending flag) fall back to "not released yet" = no liveAt / apkAt.
  const deployed = task.status === "deployed";
  const webPending = task.webPending ?? !task.liveAt;
  const apkPending = task.apkPending ?? !task.apkAt;
  // Web live / APK are one button per project (in the list, under "Pending deploy") — not per ticket.
  const waitsForProject = (deployed && !!project?.web && webPending) || (deployed && !!project?.mobile && apkPending);
  const webLiveAt = deployed && project?.web && !webPending ? task.liveAt : null;
  const apkReadyAt = deployed && project?.mobile && !apkPending ? task.apkAt : null;
  const hasActions =
    !busy &&
    (!!headTicket ||
      task.status === "needsProject" ||
      task.status === "waitingLimit" ||
      showLinks ||
      task.status === "preview" ||
      task.status === "approved" ||
      task.status === "failed" ||
      task.status === "waitingYou" ||
      waitsForProject ||
      !!webLiveAt ||
      !!apkReadyAt);

  return (
    <>
      {limit.dialog}
      <ChatTop onHistory={onHistory} desktop more={more}>
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={task.command}>
            {task.command}
          </p>
          <span className="flex shrink-0 items-center gap-1.5">
            {project && (
              <Badge tone="accent">
                <ProjectLogo projectId={project.id} name={project.name} size="xs" />
                {project.name}
              </Badge>
            )}
            {headTicket && task.status !== "waitingLimit" && task.status !== "deploying" ? (
              <TicketStatusBadge status={headTicket.status} cancelled={headTicket.cancelled} holdReason={headTicket.holdReason} release={headTicket.release} apkLater={headTicket.apkLater} hasTask={!!headTicket.ceoTaskId} apkChoice={headTicket.apkChoice} />
            ) : (
              <StatusBadge status={task.status} resetAt={task.limitResetAt} deployCurrent={task.deployCurrent} />
            )}
          </span>
        </div>
      </ChatTop>

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={stick.box} onScroll={stick.onScroll} className="min-h-0 flex-1 overflow-y-auto">
        <ul className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
          <TaskSummary task={task} />
          {!events ? (
            <>
              <li>
                <Skeleton className="ml-auto h-11 w-2/3 rounded-3xl" />
              </li>
              <li className="flex gap-3">
                <Skeleton className="size-8 rounded-full" />
                <div className="flex-1 space-y-2 pt-1">
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              </li>
            </>
          ) : chatOn && thread?.length ? (
            <li>
              <ol className="space-y-4">
                {thread.map((c) => (
                  <ThreadEntry key={c.id} c={c} me={admin.uid} latest={c.id === latestId} />
                ))}
              </ol>
            </li>
          ) : hidden ? (
            <li className="text-center text-sm text-muted-foreground">{t("core.err.sarviChatMaster" as MsgKey)}</li>
          ) : !events.length && !busy && !outgoing.length ? (
            <li className="py-8 text-center text-sm text-muted">{t("ceo.noMessages")}</li>
          ) : (
            events.map((e) => <EventItem key={e.id} e={e} projects={projects} owner={task.byName} />)
          )}
          {/* DEV-000263: sent from this screen, not saved yet — shown at once with a clock. */}
          {outgoing.map((o) => (
            <li key={o.id} className="animate-rise flex flex-col items-end gap-2">
              {o.files.length > 0 && <FileChips files={o.files} />}
              <div className="max-w-[85%] rounded-3xl bg-surface-2 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%]">{o.text}</div>
              <SentMark at={o.at} saved={false} />
            </li>
          ))}
          {(busy || acting === "changes") && (
            <li className="animate-rise flex gap-3">
              <CeoAvatar busy />
              <div className="min-w-0 flex-1 pt-1.5">
                {!busy && taskDraft ? (
                  // DEV-000265: the reply as Sarvi writes it, word by word.
                  <div className="text-sm">
                    <SarviMarkdown text={taskDraft} onApp={(path) => navigate(path)} />
                    <span className="text-xs font-medium text-muted">
                      <Ticking label={t("ceo.replying")} since={replyingSince} />
                    </span>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-sm font-medium">
                    {busy && <span className="text-shine">{statusText(task.status, null, task.deployCurrent)}</span>}
                    <Typing />
                    {!busy && (
                      <span className="text-xs text-muted">
                        <Ticking label={t("ceo.replying")} since={replyingSince} />
                      </span>
                    )}
                  </p>
                )}
                {!hidden && busy && task.steps.length > 0 && <StepChecklist steps={task.steps} className="mt-2" />}
                {!hidden && (task.progress || task.waiting) && busy && (task.steps.length > 0 ? (
                  // DEV-000259: with the checklist, the raw lines stay one tap away.
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-muted">{t("ceo.steps.details")}</summary>
                    <pre className="mt-1.5 max-h-40 overflow-y-auto rounded-xl bg-surface-2/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
                      {task.progress ?? t("ceo.waitingCloud")}
                    </pre>
                  </details>
                ) : (
                  <pre className="mt-2 max-h-40 overflow-y-auto rounded-xl bg-surface-2/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
                    {task.progress ?? t("ceo.waitingCloud")}
                  </pre>
                ))}
                {busy && task.status === "working" && (
                  <div id="sarvi-changes" className="mt-3">
                    <ChangesPanel taskId={task.id} live canDiscard={false} />
                  </div>
                )}
              </div>
            </li>
          )}
          {!busy && !hidden && task.steps.length > 0 && (
            // DEV-000259: what Sarvi did, kept after the run (collapsed under the result).
            <li className="pl-11">
              <details className="rounded-2xl border border-border bg-surface-2/40 px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium">{t("ceo.steps.title", { n: task.steps.length })}</summary>
                <StepChecklist steps={task.steps} className="mt-2 pb-1" />
              </details>
            </li>
          )}
          {!busy && ["preview", "approved", "failed", "deployed", "waitingYou"].includes(task.status) && (
            <li id="sarvi-changes">
              <ChangesPanel taskId={task.id} live={false} canDiscard={task.status === "preview"} summary={hidden ? undefined : (task.changeSummary ?? task.summary)} />
            </li>
          )}
        </ul>
      </div>
      <JumpToLatest visible={stick.away} onClick={() => stick.toEnd()} />
      </div>

      {/* DEV-000263: the live line at the bottom of the chat while Sarvi works ("Working · 2 min"). */}
      {busy && !hidden && (
        <p className="mx-auto flex w-full max-w-3xl items-center gap-2 px-4 pt-1.5 pb-0.5 text-xs font-medium text-muted">
          <Spinner className="size-3 text-accent" />
          <Ticking label={statusText(task.status, null, task.deployCurrent)} since={runStartedAt(task, events, seenBusy)} />
        </p>
      )}

      {hasActions && (
        <div className="mx-auto w-full max-w-3xl space-y-2.5 px-3 pb-2 sm:px-4">
          {answering && (
            <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <CircleHelp className="size-4 shrink-0 text-amber-600" />
                {t("ceo.status.waitingYou")}
              </p>
              <p className="text-sm whitespace-pre-wrap">{task.askCeo}</p>
              <p className="text-xs text-muted">{t("ceo.ask.kept")}</p>
              {masterOnlyAnswer ? (
                <p className="text-xs text-muted">{t("core.err.sarviMasterApproves" as MsgKey)}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="primary" loading={acting === "changes"} disabled={!!acting || hidden} onClick={() => act("changes", { text: "yes" })}>
                    {t("ceo.ask.yes")}
                  </Button>
                  <Button size="sm" variant="secondary" disabled={!!acting || hidden} onClick={() => act("changes", { text: "no" })}>
                    {t("ceo.ask.no")}
                  </Button>
                </div>
              )}
            </div>
          )}
          {task.status === "needsProject" && (
            <div className="space-y-2 rounded-2xl border border-border bg-surface-2/40 p-3">
              <p className="text-sm font-medium">{t("ceo.pickProject")}</p>
              <div className="flex flex-wrap gap-2">
                {(task.match?.candidates ?? []).map((id) => (
                  <Button key={id} size="sm" loading={acting === "pick"} onClick={() => act("pick", { projectId: id })}>
                    <ProjectLogo projectId={id} name={projectName(projects, id) ?? undefined} size="xs" />
                    {projectName(projects, id)}
                  </Button>
                ))}
              </div>
              <div className="flex gap-2">
                <Select value={other} onChange={(e) => setOther(e.target.value)}>
                  <option value="">{t("ceo.otherProject")}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
                <Button variant="primary" disabled={!other} loading={acting === "pick"} onClick={() => act("pick", { projectId: other })}>
                  <Send className="size-4" />
                </Button>
              </div>
            </div>
          )}
          {task.status === "waitingLimit" && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{t("ceo.status.waitingLimit")}</p>
                <p className="text-xs text-muted">
                  {task.limitResetAt ? t("ceo.waitLimit.at", { time: dateTime(task.limitResetAt) }) : t("ceo.waitLimit.unknown")}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button variant="primary" icon={<RefreshCw className="size-4" />} loading={acting === "retryNow"} disabled={!!acting} title={t("ceo.waitLimit.tryNowHelp")} onClick={() => act("retryNow")}>
                  {t("ceo.waitLimit.tryNow")}
                </Button>
                <Button variant="ghost" icon={<X className="size-4" />} loading={acting === "cancel"} disabled={!!acting} title={t("ceo.waitLimit.stopHelp")} onClick={() => act("cancel")}>
                  {t("ceo.waitLimit.cancel")}
                </Button>
              </div>
              <p className="w-full text-xs text-muted">
                {t("ceo.waitLimit.tryNowHelp")} {t("ceo.waitLimit.stopHelp")}
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            {showLinks && task.previewUrl && task.status === "preview" && (
              <LinkButton href={task.previewUrl} icon={<ExternalLink className="size-4" />}>
                {t("ceo.openPreview")}
              </LinkButton>
            )}
            {/* DEV-000220: Download APK whenever the task or its ticket has an APK, in any status. */}
            {(task.apkUrl || headTicket?.apkUrl) && (showLinks || !!headTicket?.apkUrl) && (
              <LinkButton href={(showLinks && task.apkUrl) || headTicket?.apkUrl || task.apkUrl!} icon={<Download className="size-4" />}>
                {t("ceo.downloadApk")}
              </LinkButton>
            )}
            {/* Live / Closed tickets are read-only: no Approve / Discard, whatever state the Sarvi task is in. */}
            {/* DEV-000252: a task with a ticket has the ticket's own buttons (one main button + ⋮), same as the Tickets pages. */}
            {headTicket && (
              <MakeLiveBar
                ticket={headTicket}
                extra={[
                  ...(master && task.status === "failed" && deployHold ? [{ key: "retryDeploy", label: t("ceo.retryDeploy"), disabled: !!acting, run: () => void act("retryDeploy") }] : []),
                  // The ticket's own Discard covers Testing / Review / Approved / Hold; a failed run elsewhere keeps this one.
                  ...(task.status === "failed" && ["open", "inProcess"].includes(headTicket.status) ? [{ key: "reject", label: t("ceo.reject"), danger: true, run: () => setConfirm("reject") }] : []),
                ]}
              />
            )}
            {!headTicket && task.status === "preview" && (
              <>
                {master && (
                  <Button variant="success" icon={<Rocket className="size-4" />} onClick={() => setConfirm("approve")}>
                    {t("ceo.approve")}
                  </Button>
                )}
                <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                  {t("ceo.reject")}
                </Button>
              </>
            )}
            {!headTicket && master && task.status === "failed" && deployHold && !busy && (
              <Button variant="success" icon={<Rocket className="size-4" />} loading={acting === "retryDeploy"} onClick={() => act("retryDeploy")}>
                {t("ceo.retryDeploy")}
              </Button>
            )}
            {!headTicket && (task.status === "failed" || task.status === "waitingYou") && (
              <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                {t("ceo.reject")}
              </Button>
            )}
            {task.status === "approved" && (
              <>
                <Badge tone="green">
                  <Rocket className="mr-1 size-3.5" /> {t("ceo.approvedNote")}
                </Badge>
                {!headTicket && (
                  <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                    {t("ceo.reject")}
                  </Button>
                )}
              </>
            )}
            {waitsForProject && <Badge tone="neutral">{t("ceo.releaseByProject")}</Badge>}
            {webLiveAt && (
              <Badge tone="green">
                <Globe className="mr-1 size-3.5" /> {t("ceo.webIsLive", { time: dateTime(webLiveAt) })}
              </Badge>
            )}
            {apkReadyAt && (
              <Badge tone="green">
                <Smartphone className="mr-1 size-3.5" /> {t("ceo.apkIsReady", { time: dateTime(apkReadyAt) })}
              </Badge>
            )}
          </div>
        </div>
      )}

      {task.kind === "command" && task.agentMs != null && (
        <p className="mx-auto w-full max-w-3xl px-3 pb-1 text-[11px] text-muted sm:px-4">
          {t("ceo.jobStats", { time: jobTime(task.agentMs), runs: task.agentRuns ?? 1 })}
        </p>
      )}

      {waitingMsgs.length > 0 && (
        <div className="mx-auto w-full max-w-3xl space-y-1.5 px-3 pb-2 text-xs sm:px-4">
          <p className="px-1 text-[11px] text-muted">{t(busy ? "ceo.queue.whileWorking" : "ceo.queue.whileReplying")}</p>
          {waitingMsgs.map((m) => (
            <div key={m.id} className="flex items-start gap-2">
              <span className="min-w-0 flex-1 rounded-2xl border border-border bg-surface-2/60 px-3 py-1.5 break-words whitespace-pre-wrap text-muted">
                <span className="font-semibold text-text">{t("ceo.queued")}:</span> {m.text}
              </span>
              <button type="button" onClick={() => unqueue(m.id)} aria-label={t("ceo.queueCancel")} title={t("ceo.queueCancel")} className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-text">
                <X className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <ChatInput
        value={changes}
        onChange={setChanges}
        onSend={() => (waiting ? sendWhileWaiting() : canChange && acting !== "changes" ? act("changes", { text: changes.trim() }) : queue())}
        sending={false}
        min={answering ? 1 : 3}
        drafts={drafts}
        autoFocus
        voice={<VoiceControl voice={voice} />}
        disabled={!typing}
        queueMode={(!canChange || acting === "changes") && !waiting}
        tools={<PickChips pick={pick} onChange={setPick} usedModel={task.modelUsed} />}
        onStop={stoppable ? () => act("stop") : undefined}
        stopping={acting === "stop" || task.stopRequested}
        onFocus={() => stick.toEnd()}
        placeholder={
          hidden
            ? t("core.err.sarviChatMaster" as MsgKey)
            : masterOnlyAnswer
            ? t("core.err.sarviMasterApproves" as MsgKey)
            : waiting
            ? t("ceo.waitLimit.hint")
            : canChange
            ? t("ceo.changesPlaceholder")
            : stoppable
              ? t("ceo.busyQueueHint")
              : busy
                ? t("ceo.busyHint")
                : task.status === "waitingLimit"
                  ? t("ceo.waitLimit.hint")
                  : task.status === "needsProject"
                    ? t("ceo.pickProject")
                    : t("ceo.closedHint")
        }
      />

      <ConfirmDialog
        open={confirm === "approve"}
        onClose={() => setConfirm(null)}
        onConfirm={() => act("approve")}
        title={t("ceo.approve")}
        description={t("ceo.approveBody", { branch })}
        confirmLabel={t("ceo.approve")}
        tone="success"
        loading={acting === "approve"}
      />
      <ConfirmDialog
        open={confirm === "reject"}
        onClose={() => setConfirm(null)}
        onConfirm={() => act("reject")}
        title={t("ceo.reject")}
        description={t("ceo.rejectBody")}
        confirmLabel={t("ceo.reject")}
        tone="danger"
        loading={acting === "reject"}
      />
    </>
  );
}
