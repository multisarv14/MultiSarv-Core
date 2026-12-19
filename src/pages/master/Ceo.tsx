import {
  ArrowLeft,
  ArrowUp,
  Bot,
  Brain,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  FileText,
  FolderKanban,
  Globe,
  ImageIcon,
  KeyRound,
  Layers,
  Monitor,
  MoreHorizontal,
  Paperclip,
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
  X,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  addCeoProject,
  CEO_BUSY,
  CEO_TICKET_STATUS,
  CEO_MAX_FILE,
  CEO_MAX_FILES,
  ceoAction,
  ceoDeployApproved,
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
  sendCeoCommand,
  setCeoClaudeKey,
  uploadCeoFiles,
  useCeoClaude,
  useCeoEvents,
  useCeoProjects,
  useCeoTask,
  useCeoTasks,
  useCeoUsage,
  taskTab,
  type CeoAction,
  type CeoEvent,
  type CeoNewKind,
  type CeoProject,
  type CeoRepo,
  type CeoStatus,
  type CeoUsage,
  type CeoUsageWindow,
  type CeoTask,
} from "@/api/ceo";
import { useWide } from "@/components/layout/PageTitle";
import { ProjectLogo } from "@/components/ProjectMark";
import { PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { PickTabs } from "@/pages/master/tickets/PickTabs";
import { StatusBadge as TicketStatusBadge, pickLabel, statusLabel as ticketStatusLabel, statusTone as ticketStatusTone } from "@/pages/master/tickets/shared";
import { ChangesPanel } from "@/pages/master/CeoChanges";
import { MicButton, PickChips, usePick } from "@/pages/master/SarviBox";
import { markVoiceHandoff, useSarviVoice, VoiceControl } from "@/pages/master/SarviVoice";
import type { VoiceIntent } from "@/lib/voice";
import { Badge, Button, Card, Input, Select, Skeleton, Spinner, Textarea, type Tone } from "@/components/ui/primitives";
import { t, type MsgKey } from "@/i18n";
import { ago, clockIst, clockOrDayIst, dateTime, jobTime, limitTime, stamp } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { isMaster, useAdmin } from "@/context/session";
import { PICK_TABS, TICKET_PICKS, firstPick, useTicket, useTickets, type Ticket, type TicketPick, type TicketTab } from "@/api/tickets";
import { cn } from "@/lib/utils";

/** Sarvi tasks show the same statuses (label + colour) as Dev / Client tickets. */
/** `waitingLimit` reads "Waiting for limit reset · 10:10 pm" (the reset time Claude reported); the rest use the ticket wording. */
const statusText = (s: CeoStatus, resetAt?: Date | null, deployCurrent = true) =>
  s === "waitingLimit"
    ? `${t("ceo.status.waitingLimit")}${resetAt ? ` · ${limitTime(resetAt)}` : ""}`
    : s === "deploying"
      ? t(deployCurrent ? "ceo.status.deploying" : "ceo.queue.waitingShort") // DEV-000193: only the ticket whose turn it is reads "Deploying"
      : ticketStatusLabel(CEO_TICKET_STATUS[s]);

const StatusBadge = ({ status, resetAt, deployCurrent }: { status: CeoStatus; resetAt?: Date | null; deployCurrent?: boolean }) =>
  status === "waitingLimit" || status === "deploying" ? (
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
      {refreshButton}
      {(stale || detailed) && <p>{t("ceo.usage.staleNote")}</p>}
      {detailed && <p>{t("ceo.usage.separate")}</p>}
    </div>
  );
}

// ── Chat list: same tabs as the Dev Tickets page (DEV-000192) ──
const NO_PROJECT = "__none";
/** Stable empty chat for the new-chat screen (voice hook watches `events`). */
const NO_EVENTS: CeoEvent[] = [];
const FILTER_KEY = "sarvi.chatFilters";

// ── Deploy controls on the Approved tab (top to bottom). Each task is in ONE section only. ──
type Section = "ready" | "pending";
const SECTIONS: Section[] = ["ready", "pending"];
const SECTION_KEY = "sarvi.listSections";
const loadSections = (): Record<Section, boolean> => {
  const def = { ready: true, pending: true };
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(SECTION_KEY) ?? "{}") };
  } catch {
    return def;
  }
};

/**
 * Approved tab only: the section of a task (null = a plain row) and which release buttons it needs. Approved after UAT
 * waits for the project's "Deploy approved" button; merged but not yet released waits for Web live / APK.
 */
function sectionOf(task: CeoTask, projects: CeoProject[]): { sec: Section | null; web: boolean; apk: boolean } {
  const none = { sec: null, web: false, apk: false } as const;
  if (task.kind !== "command") return none;
  if (task.status === "approved") return { sec: "ready", web: false, apk: false };
  if (task.status === "deployed") {
    const p = projects.find((pr) => pr.id === task.projectId);
    const web = !!p?.web && (task.webPending ?? !task.liveAt);
    const apk = !!p?.mobile && (task.apkPending ?? !task.apkAt);
    if (web || apk) return { sec: "pending", web, apk };
  }
  return none;
}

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
  const usage = useCeoUsage();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("task");
  // A chat older than the loaded list (or opened from a link) is read by id, so a click always opens its chat.
  const inList = tasks?.find((x) => x.id === selectedId) ?? null;
  const direct = useCeoTask(selectedId && tasks && !inList ? selectedId : null);
  const selected = inList ?? direct ?? null;
  const navigate = useNavigate();
  const [open, setOpen] = useState<"new" | null>(null);
  const [history, setHistory] = useState(false);
  // Phone: the task list is the first screen; a task (or a new chat) opens on tap and "Back" returns to the list.
  const phone = usePhone();
  const [composing, setComposing] = useState(false);
  const listFirst = phone && !selectedId && !composing;
  const select = (id: string | null) => {
    setHistory(false);
    setComposing(false);
    setParams(id ? { task: id } : {}, { replace: !id });
  };
  const backToList = () => {
    setComposing(false);
    setHistory(false);
    setParams({});
  };
  const close = () => setOpen(null);
  const sent = (id: string) => {
    close();
    select(id);
  };
  const noKey = !!claude && !claude.hasKey;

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
  const more = wide ? null : (
    <MoreMenu
      dot={noKey}
      items={[
        { icon: <Brain className="size-4" />, label: t("ceo.lessons.title"), onClick: () => navigate("/ceo/learned") },
        { icon: <Settings className="size-4" />, label: t("ceo.settings"), onClick: () => navigate("/settings/sarvi"), dot: noKey },
      ]}
    />
  );

  return (
    <>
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
            onNew={() => {
              select(null);
              setComposing(true);
            }}
            onClose={backToList}
            tasks={tasks}
            projects={projects ?? []}
            selectedId={selectedId}
            onSelect={select}
            filters={filters}
            onFilter={setFilter}
            canMore={!!tasks && tasks.length >= max}
            onMore={() => setMax((m) => m + 300)}
          />
          <div className="border-t border-border px-4 py-2.5">
            <p className="mb-1 text-[11px] font-semibold">{t("ceo.usage.title")}</p>
            <UsageRows usage={usage ?? null} />
          </div>
        </aside>
        <div className={cn("animate-fade absolute inset-0 z-10 bg-black/30 md:hidden", !history && "hidden")} onClick={() => setHistory(false)} />

        <section className={cn("flex min-w-0 flex-1 flex-col", listFirst && "hidden")}>
          {selected ? (
            <TaskChat key={selected.id} task={selected} projects={projects ?? []} onHistory={backToList} more={more} />
          ) : selectedId && !tasks ? (
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          ) : (
            <NewChat
              projects={projects ?? []}
              defaultProject={filters.project && filters.project !== NO_PROJECT ? filters.project : ""}
              noKey={noKey}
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
  return { drafts, add, remove, clear };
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
}: {
  /** Voice conversation button + status. */
  voice?: ReactNode;
  /** Model + effort chips (second line on a phone). */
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
  const ok = !disabled && !blocked && value.trim().length >= 3;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);
  useEffect(() => {
    if (autoFocus && !disabled && matchMedia("(pointer: fine)").matches) ref.current?.focus();
  }, [autoFocus, disabled]);

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-3 sm:px-4 sm:pb-4">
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
          "relative rounded-3xl border bg-surface shadow-card transition-all duration-200",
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
        <textarea
          ref={ref}
          rows={1}
          value={value}
          maxLength={4000}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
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
          className="block max-h-[220px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-relaxed outline-none placeholder:text-muted/70 pointer-coarse:text-base"
        />
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1.5 px-2.5 pb-2.5">
          <input ref={picker} type="file" multiple hidden onChange={(e) => (drafts.add(e.target.files), (e.target.value = ""))} />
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
          <div className="min-w-0 flex-1">{left}</div>
          {tools && <div className="order-last w-full min-w-0 sm:order-none sm:w-auto">{tools}</div>}
          {voice}
          <MicButton value={value} onChange={onChange} disabled={disabled || sending} />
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
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-3xl text-sm font-medium text-accent">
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
        <ArrowLeft className="size-4" />
      </Button>
      <div className="min-w-0 flex-1">{children}</div>
      {more}
    </div>
  );
}

/** Navin chat — swagat ani khali message box (project nivad kinva auto). Pathavtana lagech tumcha message disto. */
function NewChat({
  projects,
  defaultProject,
  noKey,
  onSent,
  onHistory,
  onSettings,
  more,
}: {
  projects: CeoProject[];
  defaultProject: string;
  noKey: boolean;
  onSent: (id: string) => void;
  onHistory: () => void;
  onSettings: () => void;
  more?: ReactNode;
}) {
  const [command, setCommand] = useState("");
  const [projectId, setProjectId] = useState(defaultProject);
  // "New chat" keeps the project picked in the list filter.
  useEffect(() => setProjectId(defaultProject), [defaultProject]);
  const [sending, setSending] = useState<string | null>(null);
  const drafts = useDrafts();
  const [pick, setPick] = usePick();
  const voice = useSarviVoice({
    events: NO_EVENTS,
    busy: !!sending,
    onText: (text) => {
      if (text.length < 3) return;
      if (!projectId) return voice.say(t("ceo.voice.say.needProject"));
      setCommand(text);
      void send(text);
    },
    onIntent: (intent) => {
      if (intent === "run" && command.trim().length >= 3 && projectId) {
        void send();
        return null;
      }
      return intent === "run" && !projectId ? t("ceo.voice.say.needProject") : t("ceo.voice.say.nothing");
    },
  });

  const limit = useLimitGate();
  // 5-hour limit nearly full → ask first (Start after reset / Start anyway), never start silently.
  const send = (spoken?: string) => limit.gate((afterReset) => void start(spoken, afterReset));
  const start = async (spoken: string | undefined, afterReset: boolean) => {
    const text = (spoken ?? command).trim();
    setSending(text);
    try {
      const files = drafts.drafts.length ? await uploadCeoFiles(drafts.drafts.map((d) => d.file)) : [];
      const viaVoice = voice.on;
      const r = await sendCeoCommand(text, projectId || null, files, pick, viaVoice, afterReset);
      setCommand("");
      drafts.clear();
      if (viaVoice) markVoiceHandoff();
      onSent(r.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(null);
    }
  };

  return (
    <>
      {limit.dialog}
      <ChatTop onHistory={onHistory} more={more}>
        <p className="truncate text-sm font-semibold md:hidden">{t("ceo.newChat")}</p>
      </ChatTop>
      {sending ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
            <li className="animate-rise flex flex-col items-end gap-2">
              <FileChips files={drafts.drafts.map((d) => ({ name: d.file.name, size: d.file.size, type: d.file.type, preview: d.preview }))} />
              <div className="max-w-[85%] rounded-3xl bg-surface-2 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%]">
                {sending}
              </div>
            </li>
            <li className="animate-rise flex items-center gap-3">
              <CeoAvatar />
              <Typing />
            </li>
          </ul>
        </div>
      ) : (
        <div className="animate-fade flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-accent/15 to-cyan-400/15 text-accent">
            <Bot className="size-7" />
          </span>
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
        </div>
      )}
      <ChatInput
        value={command}
        onChange={setCommand}
        onSend={() => send()}
        sending={!!sending}
        drafts={drafts}
        autoFocus
        voice={<VoiceControl voice={voice} disabled={!!sending} />}
        blocked={!projectId}
        placeholder={t("ceo.placeholder")}
        tools={<PickChips pick={pick} onChange={setPick} />}
        left={
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label={t("ceo.projects.title")}
            required
            className={cn(
              "h-8 max-w-full cursor-pointer truncate rounded-full border bg-surface-2/60 pr-7 pl-3 text-xs font-medium transition outline-none focus:border-accent",
              projectId ? "border-border text-muted hover:text-text" : "border-amber-500/60 text-amber-700 dark:text-amber-300",
            )}
          >
            <option value="" disabled>
              {t("ceo.selectProject")}
            </option>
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

const CeoAvatar = ({ busy }: { busy?: boolean }) => (
  <div className="relative flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-accent">
    <Bot className="size-4" />
    {busy && <span className="absolute -inset-0.5 animate-spin rounded-full border-2 border-transparent border-t-accent" />}
  </div>
);

const projectName = (projects: CeoProject[], id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? id) : null);

/** Davikadchi chats list — command chi pahili oli, status cha thipka, vel. */
function ChatList({
  tasks,
  projects,
  selectedId,
  onSelect,
  filters,
  onFilter,
  canMore,
  onMore,
  onNew,
  onClose,
}: {
  onNew: () => void;
  onClose: () => void;
  tasks: CeoTask[] | null;
  projects: CeoProject[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  filters: { project: string };
  onFilter: (patch: Partial<{ project: string }>) => void;
  canMore: boolean;
  onMore: () => void;
}) {
  // The owner's own button; null = not chosen yet, so the first button that has chats is shown (never an empty one).
  const [chosen, setChosen] = useState<TicketPick | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [liveTask, setLiveTask] = useState<CeoTask | null>(null);
  const [releasing, setReleasing] = useState<string | null>(null);
  /** Task being moved in the deploy queue (its arrows are disabled until the server answers). */
  const [moving, setMoving] = useState<string | null>(null);
  const [deployFor, setDeployFor] = useState<{ id: string; name: string; n: number } | null>(null);
  const [search, setSearch] = useState("");
  const [pickOpen, setPickOpen] = useState(false);
  const [pickQ, setPickQ] = useState("");
  const [secOpen, setSecOpen] = useState(loadSections);
  const toggleSec = (k: Section) =>
    setSecOpen((o) => {
      const next = { ...o, [k]: !o[k] };
      localStorage.setItem(SECTION_KEY, JSON.stringify(next));
      return next;
    });
  const me = useAdmin();
  // Dev tickets by id: the ONE status source of every row (DEV-000192) and the short title (the task's own text is the whole prompt).
  const ticketById = new Map((useTickets("dev", !isMaster(me)).data ?? []).map((tk) => [tk.id, tk]));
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

  if (!tasks)
    return (
      <div className="space-y-1.5 p-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    );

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
  type Row = ReturnType<typeof sectionOf> & { task: CeoTask; ticket: Ticket | null; tab: TicketTab };
  // ONE function decides what each tab lists for a project; tab counts and the list both use it (and the search), so a
  // number always equals the rows shown. The tab of a row is its ticket's tab — the same as on the Dev Tickets page.
  const rowsFor = (v: TicketPick, id: string): Row[] =>
    tasks
      .filter((x) => (!x.ticketId || newest.get(x.ticketId) === x) && matchesSearch(x) && inProject(x, id))
      .map((x) => {
        const ticket = (x.ticketId && ticketById.get(x.ticketId)) || null;
        // Deploy controls (Ready to deploy / Pending deploy) exist on the Approved tab only; any other task is a plain row.
        const tab = taskTab(x, ticket);
        return { task: x, ticket, tab, ...(tab === "approved" ? sectionOf(x, projects) : { sec: null, web: false, apk: false }) };
      })
      .filter((r) => PICK_TABS[v].includes(r.tab))
      .sort((a, b) => (b.task.updatedAt?.getTime() ?? 0) - (a.task.updatedAt?.getTime() ?? 0));
  const countIn = (v: TicketPick, id: string) => rowsFor(v, id).length;
  const projectIds = [...new Set(tasks.map((x) => x.projectId).filter((x): x is string => !!x))];
  const options = projectIds.map((id) => ({ id, name: projectName(projects, id) ?? id })).sort((a, b) => a.name.localeCompare(b.name));
  if (tasks.some((x) => !x.projectId)) options.push({ id: NO_PROJECT, name: t("ceo.f.noProject") });
  const allOptions = [{ id: "", name: t("ceo.f.allProjects") }, ...options];
  const current = allOptions.find((o) => o.id === filters.project) ?? allOptions[0];
  const pickList = allOptions.filter((o) => !pickQ.trim() || o.name.toLowerCase().includes(pickQ.trim().toLowerCase()));
  const tabCount = Object.fromEntries(TICKET_PICKS.map((v) => [v, countIn(v, filters.project)])) as Record<TicketPick, number>;
  const view = chosen ?? firstPick((p) => tabCount[p]);
  const setView = setChosen;
  const tabRows = rowsFor(view, filters.project);

  // Approved tab only: each task is in ONE section (see sectionOf); every other row is plain. Section counts are the lengths of what is listed.
  const inSec = tabRows;
  const bySec = (k: Section) => inSec.filter((r) => r.sec === k);
  const secRows: Record<Section, typeof inSec> = { ready: bySec("ready"), pending: bySec("pending") };
  const plainRows = inSec.filter((r) => r.sec === null);
  const groupByProject = (list: typeof inSec) =>
    [...new Set(list.map((r) => r.task.projectId ?? NO_PROJECT))]
      .map((id) => ({ id, name: id === NO_PROJECT ? t("ceo.f.noProject") : (projectName(projects, id) ?? id), list: list.filter((r) => (r.task.projectId ?? NO_PROJECT) === id) }))
      .sort((x, y) => x.name.localeCompare(y.name));
  // Deploy queue: number of every approved / deploying task in its project's queue (1..N), in the order they deploy.
  const queue = queuePositions(tasks);
  const byQueue = (a: { task: CeoTask }, b: { task: CeoTask }) => (queue.get(a.task.id)?.pos ?? Infinity) - (queue.get(b.task.id)?.pos ?? Infinity);
  const readyByProject = groupByProject(secRows.ready).map((g) => ({ ...g, list: [...g.list].sort(byQueue) }));
  const deployingIn = (id: string) => tasks.some((x) => x.kind === "command" && x.status === "deploying" && x.projectId === id);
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
  const pendingByProject = groupByProject(secRows.pending);
  // "Deploy approved (N)": N counts every approved task of the project, whatever the search box hides.
  // A ticket on Hold is never deployed (the server skips it too), so it is not counted.
  const queued = (x: CeoTask) => x.kind === "command" && x.status === "approved" && ticketById.get(x.ticketId ?? "")?.status !== "hold";
  const approvedCount = (id: string) => tasks.filter((x) => queued(x) && x.projectId === id).length;

  /** Web live / APK are ONE action per project: the first pending task carries it and the runner clears every pending task. */
  const release = async (task: CeoTask, action: "live" | "apk") => {
    setReleasing(`${task.projectId}:${action}`);
    try {
      await ceoAction(task.id, action);
      setLiveTask(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setReleasing(null);
    }
  };
  // DEV-000168: the manual steps of every approved task of the project; the dialog lists them and confirming sends them.
  const stepsFor = (id: string) => tasks.filter((x) => queued(x) && x.projectId === id).flatMap((x) => x.manualSteps.map((m) => ({ m, title: shortTitle(x, ticketTitles) })));
  const heldFor = (id: string | null | undefined) => [...new Set(tasks.filter((x) => x.status === "deployed" && x.projectId === id).flatMap((x) => x.heldDeploy))];
  const deployApproved = async (projectId: string) => {
    setReleasing(`${projectId}:deploy`);
    try {
      await ceoDeployApproved(projectId, stepsFor(projectId).length > 0);
      setDeployFor(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setReleasing(null);
    }
  };

  const renderRow = ({ task, ticket, tab }: Row) => {
    // No buttons on rows (Web live / APK sit on the project header). The status is the ticket's own — "Hold - Fix Error"
    // included — so this page and the Tickets page always agree; only the two Sarvi-only waiting states keep their wording.
    const own = task.status === "waitingLimit" || task.status === "deploying";
    const statusName = own ? statusText(task.status, task.limitResetAt, task.deployCurrent) : ticketStatusLabel(tab, ticket?.holdReason);
    const tone = own ? "amber" : ticketStatusTone(tab);
    // Merged but not released yet: the ticket stays Approved and says what is pending (never "Live" early).
    const pendingRelease = !own && tab === "approved" && ticket ? (["web", "apk"] as const).filter((k) => ticket.release[k] === "pending").map((k) => t(`tickets.release.${k}.pending` as MsgKey)) : [];
    const title = shortTitle(task, ticketTitles);
    // Deploy queue: "#2 of 5" + Sarvi's one-line reason; the waiting ones get arrows to change the order.
    const q = queue.get(task.id);
    const running = task.status === "deploying" && task.deployCurrent;
    const movable = task.status === "approved" && !!q && q.total > 1;
    const runningN = tasks.filter((x) => x.kind === "command" && x.projectId === task.projectId && x.status === "deploying").length;
    return (
      <li key={task.id} className="group relative flex items-center">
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
          <span className="ml-0.5 flex shrink-0 flex-col">
            <button
              type="button"
              disabled={moving === task.id || q.pos <= runningN + 1}
              onClick={() => move(task, q.pos - 1)}
              title={t("ceo.queue.up")}
              aria-label={t("ceo.queue.up")}
              className="rounded p-0.5 text-muted hover:bg-surface hover:text-fg disabled:opacity-30"
            >
              <ChevronUp className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={moving === task.id || q.pos >= q.total}
              onClick={() => move(task, q.pos + 1)}
              title={t("ceo.queue.down")}
              aria-label={t("ceo.queue.down")}
              className="rounded p-0.5 text-muted hover:bg-surface hover:text-fg disabled:opacity-30"
            >
              <ChevronDown className="size-3.5" />
            </button>
          </span>
        )}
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
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white transition hover:opacity-90"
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
          <div className="absolute top-[3.25rem] right-3 left-3 z-30rounded-xl border border-border bg-surface p-2 shadow-pop">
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
        <PickTabs value={view} counts={tabCount} onChange={setView} />
      </div>
      {!tasks.length ? (
        <p className="px-4 py-3 text-xs text-muted">{t("ceo.empty")}</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {!tabRows.length ? (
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
            <>
            {/* Deploy controls (Approved tab only), then every other row of the tab. */}
            {SECTIONS.filter((k) => secRows[k].length > 0).map((k) => {
                const items = secRows[k];
                // A search opens every section, so a match is never hidden in a collapsed one.
                const open = secOpen[k] || !!q;
                return (
                  <section key={k} className="mb-1">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => toggleSec(k)}
                      className="flex w-full items-center gap-1 px-2 py-1 text-left text-[11px] font-semibold tracking-wide text-muted uppercase hover:text-fg"
                    >
                      {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                      {k === "pending" && <Rocket className="size-3.5" />}
                      <span>{t(`ceo.sec.${k}` as MsgKey)}</span>
                      <span className="tabular-nums">{items.length}</span>
                    </button>
                    {open &&
                      (k === "ready" ? (
                        readyByProject.map(({ id, name, list }) => (
                          <div key={id} className="mt-0.5">
                            <div className="flex items-center gap-1.5 px-2.5">
                              <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-fg">{name}</p>
                              {id !== NO_PROJECT && (
                                <button type="button" disabled={!!releasing || deployingIn(id)} onClick={() => setDeployFor({ id, name, n: approvedCount(id) })} className={projectBtn} title={deployingIn(id) ? t("ceo.queue.busy") : undefined}>
                                  {releasing === `${id}:deploy` || deployingIn(id) ? "…" : t("ceo.deployApproved", { n: approvedCount(id) })}
                                </button>
                              )}
                            </div>
                            <ul className="space-y-0.5">{list.map(renderRow)}</ul>
                          </div>
                        ))
                      ) : k === "pending" ? (
                        pendingByProject.map(({ id, name, list }) => {
                          const webTask = list.find((r) => r.web)?.task;
                          const apkTask = list.find((r) => r.apk)?.task;
                          return (
                            <div key={id} className="mt-0.5">
                              <div className="flex items-center gap-1.5 px-2.5">
                                <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-fg">
                                  {name} <span className="tabular-nums text-muted">({list.length})</span>
                                </p>
                                {webTask && (
                                  <button type="button" disabled={!!releasing} onClick={() => setLiveTask(webTask)} className={projectBtn}>
                                    {releasing === `${id}:live` ? "…" : t("ceo.pd.web")}
                                  </button>
                                )}
                                {apkTask && (
                                  <button type="button" disabled={!!releasing} onClick={() => release(apkTask, "apk")} className={projectBtn}>
                                    {releasing === `${id}:apk` ? "…" : t("ceo.pd.apk")}
                                  </button>
                                )}
                              </div>
                              <ul className="space-y-0.5">{list.map(renderRow)}</ul>
                            </div>
                          );
                        })
                      ) : (
                        <ul className="space-y-0.5">{items.map(renderRow)}</ul>
                      ))}
                  </section>
                );
              })}
            {plainRows.length > 0 && <ul className="space-y-0.5">{plainRows.map(renderRow)}</ul>}
            </>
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
      <ConfirmDialog
        open={!!deployFor}
        onClose={() => setDeployFor(null)}
        onConfirm={() => deployFor && deployApproved(deployFor.id)}
        title={t("ceo.deployApproved", { n: deployFor?.n ?? 0 })}
        description={
          <div className="space-y-2">
            <p>{t("ceo.deployApprovedBody", { project: deployFor?.name ?? "", branch: projects.find((p) => p.id === deployFor?.id)?.branch ?? "main" })}</p>
            {deployFor && stepsFor(deployFor.id).length > 0 && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-amber-700 dark:text-amber-300">
                <p className="font-semibold">{t("ceo.manualSteps")}</p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {stepsFor(deployFor.id).map((s, i) => (
                    <li key={i}>
                      <span className="text-muted">{s.title}: </span>
                      {s.m}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        }
        confirmLabel={deployFor && stepsFor(deployFor.id).length > 0 ? t("ceo.manualStepsConfirm") : t("ceo.deployApproved", { n: deployFor?.n ?? 0 })}
        tone="success"
        loading={!!releasing}
      />
      <ConfirmDialog
        open={!!liveTask}
        onClose={() => setLiveTask(null)}
        onConfirm={() => liveTask && release(liveTask, "live")}
        title={t("ceo.live")}
        description={
          <div className="space-y-2">
            <p>{t("ceo.liveBody", { branch: projects.find((p) => p.id === liveTask?.projectId)?.branch ?? "main" })}</p>
            {heldFor(liveTask?.projectId).length > 0 && (
              <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-amber-700 dark:text-amber-300">{t("ceo.liveWithRules")}</p>
            )}
          </div>
        }
        confirmLabel={t("ceo.live")}
        loading={!!releasing}
      />
    </>
  );
}

const projectBtn = "h-6 shrink-0 rounded-md bg-accent/10 px-2 text-[11px] font-semibold whitespace-nowrap text-accent hover:bg-accent/20 disabled:opacity-50";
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

/** "Ramshree · 18 Dec, 10:06 AM" — author and time of a message. */
const Byline = ({ name, at, className }: { name: string; at: Date | null; className?: string }) => (
  <p className={cn("text-[11px] text-muted", className)} title={dateTime(at)}>
    <span className="font-medium">{name}</span> · {stamp(at)}
  </p>
);

function EventItem({ e, projects, owner }: { e: CeoEvent; projects: CeoProject[]; owner: string | null }) {
  if (e.role === "you") {
    const text =
      !e.action || e.action === "changes"
        ? e.text
        : e.action === "pick"
          ? t("ceo.act.pick", { name: projectName(projects, e.projectId) ?? "" })
          : t(`ceo.act.${e.action}` as MsgKey);
    return (
      <li className="animate-rise flex flex-col items-end gap-2">
        {e.files.length > 0 && <FileChips files={e.files} onOpen={(i) => openFile(e.files[i].path)} />}
        {text && (
          <div className="max-w-[85%] rounded-3xl bg-surface-2 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%]">{text}</div>
        )}
        <Byline name={e.byName ?? owner ?? "—"} at={e.at} className="px-2" />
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
        <Byline name="Sarvi" at={e.at} className="mb-0.5" />
        <Rich text={e.text ?? ""} />
        {e.link && (
          <a href={e.link} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-accent">
            <Download className="size-4" /> {t("ceo.downloadApk")}
          </a>
        )}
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
        {!edit && (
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

function TaskChat({ task, projects, onHistory, more }: { task: CeoTask; projects: CeoProject[]; onHistory: () => void; more?: ReactNode }) {
  const events = useCeoEvents(task.id);
  const project = projects.find((p) => p.id === task.projectId) ?? null;
  // The header status is the ticket's own (same as the list and the Dev Tickets page).
  const headTicket = useTicket(task.ticketId ?? undefined).data;
  const busy = isBusy(task);
  const [acting, setActing] = useState<CeoAction | null>(null);
  const [confirm, setConfirm] = useState<"approve" | "reject" | null>(null);
  const [changes, setChanges] = useState("");
  const [other, setOther] = useState("");
  const drafts = useDrafts();
  const [pick, setPick] = usePick();
  // Next message typed while Sarvi works — kept here (this tab) and sent when the run finishes.
  const [queued, setQueued] = useState<{ text: string; files: File[]; voice?: boolean; afterReset?: boolean } | null>(null);
  const limit = useLimitGate();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [events?.length, task.progress]);

  const act = async (action: CeoAction, extra: { text?: string; projectId?: string; voice?: boolean; startAfterReset?: boolean } = {}, queuedFiles?: File[]) => {
    // A change message starts work: with the 5-hour limit nearly full, ask first (unless already decided when it was queued).
    if (action === "changes" && extra.startAfterReset === undefined) {
      limit.gate((afterReset) => void act(action, { ...extra, startAfterReset: afterReset }, queuedFiles));
      return;
    }
    setActing(action);
    try {
      const picked = queuedFiles ?? drafts.drafts.map((d) => d.file);
      const files = action === "changes" && picked.length ? await uploadCeoFiles(picked) : [];
      await ceoAction(task.id, action, {
        ...extra,
        ...(files.length && { files }),
        ...(action === "changes" && { ...(pick.model && { model: pick.model }), ...(pick.effort && { effort: pick.effort }) }),
      });
      setConfirm(null);
      if (action === "changes" && !queuedFiles) {
        setChanges("");
        drafts.clear();
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setActing(null);
    }
  };

  // Stop only exists for a normal command that is routing / working (the server checks the same).
  const stoppable = task.kind === "command" && ["routing", "working"].includes(task.status);
  // A finished / discarded chat whose ticket is still open (not Closed, Live or Discarded) can be answered: the reply starts new work on the ticket.
  const reopenable = !busy && !!headTicket && !["closed", "live"].includes(headTicket.status) && ["rejected", "done"].includes(task.status);
  const typing = stoppable || (!busy && ["preview", "approved", "failed", "deployed"].includes(task.status)) || reopenable;
  // Queueing also counts as starting work later, so the 5-hour warning is shown here once and remembered.
  const queue = () =>
    limit.gate((afterReset) => {
      setQueued({ text: changes.trim(), files: drafts.drafts.map((d) => d.file), afterReset });
      setChanges("");
      drafts.clear();
    });

  const canChange = !busy && (["preview", "approved", "failed", "deployed"].includes(task.status) || reopenable);
  // Hold that came from "Deploy approved" (same test as the server): the latest error line is the batch's Hold line.
  const deployHold = (events ?? []).findLast((e) => e.error)?.text?.includes("Not deployed — Hold") === true;

  // Run finished → send the queued message once.
  useEffect(() => {
    if (!queued || !canChange || acting) return;
    const q = queued;
    setQueued(null);
    void act("changes", { text: q.text, ...(q.voice && { voice: true }), startAfterReset: q.afterReset ?? false }, q.files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, canChange, acting]);

  // Voice conversation: spoken messages are normal chat messages; short commands drive the same buttons as taps.
  const voice = useSarviVoice({
    events: events ?? undefined,
    busy,
    onText: (text) => {
      if (text.length < 3) return;
      if (canChange && !acting) void act("changes", { text, voice: true });
      else if (stoppable) {
        setQueued({ text, files: [], voice: true });
        voice.say(t("ceo.voice.say.queued"));
      } else voice.say(t("ceo.voice.say.nothing"));
    },
    onIntent: (intent: VoiceIntent) => {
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
          if (task.status !== "preview" || busy) break;
          setConfirm("approve");
          return t("ceo.voice.say.confirmApprove");
        case "reject":
          if (!["preview", "failed"].includes(task.status) || busy) break;
          setConfirm("reject");
          return t("ceo.voice.say.confirmReject");
        case "run":
          if (canChange && !acting && changes.trim().length >= 3) {
            void act("changes", { text: changes.trim(), voice: true });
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
          if (queued) {
            setQueued(null);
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
    (task.status === "needsProject" ||
      task.status === "waitingLimit" ||
      showLinks ||
      task.status === "preview" ||
      task.status === "approved" ||
      task.status === "failed" ||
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
              <TicketStatusBadge status={headTicket.status} cancelled={headTicket.cancelled} holdReason={headTicket.holdReason} release={headTicket.release} />
            ) : (
              <StatusBadge status={task.status} resetAt={task.limitResetAt} deployCurrent={task.deployCurrent} />
            )}
          </span>
        </div>
      </ChatTop>

      <div className="min-h-0 flex-1 overflow-y-auto">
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
          ) : (
            events.map((e) => <EventItem key={e.id} e={e} projects={projects} owner={task.byName} />)
          )}
          {(busy || acting === "changes") && (
            <li className="animate-rise flex gap-3">
              <CeoAvatar busy />
              <div className="min-w-0 flex-1 pt-1.5">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <span className="text-shine">{statusText(busy ? task.status : "working", null, task.deployCurrent)}</span>
                  <Typing />
                </p>
                {(task.progress || task.waiting) && busy && (
                  <pre className="mt-2 max-h-40 overflow-y-auto rounded-xl bg-surface-2/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
                    {task.progress ?? t("ceo.waitingCloud")}
                  </pre>
                )}
                {busy && task.status === "working" && (
                  <div id="sarvi-changes" className="mt-3">
                    <ChangesPanel taskId={task.id} live canDiscard={false} />
                  </div>
                )}
              </div>
            </li>
          )}
          {!busy && ["preview", "approved", "failed", "deployed"].includes(task.status) && (
            <li id="sarvi-changes">
              <ChangesPanel taskId={task.id} live={false} canDiscard={task.status === "preview"} />
            </li>
          )}
          <div ref={end} />
        </ul>
      </div>

      {hasActions && (
        <div className="mx-auto w-full max-w-3xl space-y-2.5 px-3 pb-2 sm:px-4">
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
              <Button variant="ghost" icon={<X className="size-4" />} loading={acting === "cancel"} onClick={() => act("cancel")}>
                {t("ceo.waitLimit.cancel")}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 empty:hidden">
            {showLinks && task.previewUrl && task.status === "preview" && (
              <LinkButton href={task.previewUrl} icon={<ExternalLink className="size-4" />}>
                {t("ceo.openPreview")}
              </LinkButton>
            )}
            {showLinks && task.apkUrl && (
              <LinkButton href={task.apkUrl} icon={<Download className="size-4" />}>
                {t("ceo.downloadApk")}
              </LinkButton>
            )}
            {task.status === "preview" && (
              <>
                <Button variant="success" icon={<Rocket className="size-4" />} onClick={() => setConfirm("approve")}>
                  {t("ceo.approve")}
                </Button>
                <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                  {t("ceo.reject")}
                </Button>
              </>
            )}
            {task.status === "failed" && deployHold && !busy && (
              <Button variant="success" icon={<Rocket className="size-4" />} loading={acting === "retryDeploy"} onClick={() => act("retryDeploy")}>
                {t("ceo.retryDeploy")}
              </Button>
            )}
            {task.status === "failed" && (
              <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                {t("ceo.reject")}
              </Button>
            )}
            {task.status === "approved" && (
              <>
                <Badge tone="green">
                  <Rocket className="mr-1 size-3.5" /> {t("ceo.approvedNote")}
                </Badge>
                <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                  {t("ceo.reject")}
                </Button>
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
          {t("ceo.jobStats", {
            time: jobTime(task.agentMs),
            cost: task.costUsd != null ? `$${task.costUsd.toFixed(2)}` : t("ceo.jobCostNotReported"),
            runs: task.agentRuns ?? 1,
          })}
        </p>
      )}

      {queued && (
        <div className="mx-auto flex w-full max-w-3xl items-center gap-2 px-3 pb-2 text-xs sm:px-4">
          <span className="min-w-0 flex-1 truncate rounded-full border border-border bg-surface-2/60 px-3 py-1.5 text-muted" title={queued.text}>
            <span className="font-semibold text-text">{t("ceo.queued")}:</span> {queued.text}
          </span>
          <button type="button" onClick={() => setQueued(null)} aria-label={t("ceo.queueCancel")} title={t("ceo.queueCancel")} className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-text">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <ChatInput
        value={changes}
        onChange={setChanges}
        onSend={() => (canChange ? act("changes", { text: changes.trim() }) : queue())}
        sending={acting === "changes"}
        drafts={drafts}
        autoFocus
        voice={<VoiceControl voice={voice} />}
        disabled={!typing}
        queueMode={!canChange}
        tools={<PickChips pick={pick} onChange={setPick} usedModel={task.modelUsed} />}
        onStop={stoppable ? () => act("stop") : undefined}
        stopping={acting === "stop" || task.stopRequested}
        placeholder={
          canChange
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
