import {
  ArrowUp,
  Bot,
  Brain,
  Download,
  ExternalLink,
  FileText,
  Globe,
  ImageIcon,
  KeyRound,
  Layers,
  Monitor,
  MoreHorizontal,
  PanelLeft,
  Paperclip,
  Plus,
  Rocket,
  Send,
  Settings,
  Smartphone,
  Sparkles,
  SquarePen,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import {
  addCeoLesson,
  addCeoProject,
  CEO_BUSY,
  CEO_MAX_FILE,
  CEO_MAX_FILES,
  ceoAction,
  ceoFileUrl,
  deleteCeoLesson,
  listCeoRepos,
  newCeoProject,
  removeCeoClaudeKey,
  sendCeoCommand,
  setCeoClaudeKey,
  uploadCeoFiles,
  useCeoClaude,
  useCeoEvents,
  useCeoLessons,
  useCeoProjects,
  useCeoTasks,
  type CeoAction,
  type CeoEvent,
  type CeoNewKind,
  type CeoProject,
  type CeoRepo,
  type CeoStatus,
  type CeoTask,
} from "@/api/ceo";
import { useWide } from "@/components/layout/PageTitle";
import { PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Input, Select, Skeleton, Spinner, Textarea, type Tone } from "@/components/ui/primitives";
import { t, type MsgKey } from "@/i18n";
import { ago, dateTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<CeoStatus, Tone> = {
  routing: "blue",
  needsProject: "amber",
  working: "blue",
  preview: "violet",
  deploying: "blue",
  deployed: "green",
  releasing: "blue",
  rejected: "neutral",
  failed: "red",
  done: "green",
};

const StatusBadge = ({ status }: { status: CeoStatus }) => (
  <Badge tone={STATUS_TONE[status]} dot>
    {t(`ceo.status.${status}` as MsgKey)}
  </Badge>
);

const isBusy = (task: CeoTask) => task.waiting || CEO_BUSY.includes(task.status);

const usd = (n: number) => `$${n.toFixed(n < 1 ? 3 : 2)}`;

// ── Chat list filters ──
type StatusFilter = "all" | "pending" | "working" | "preview" | "attention" | "webNotLive" | "deployed" | "rejected";
type Bucket = Exclude<StatusFilter, "all" | "pending">;
const STATUS_FILTERS: StatusFilter[] = ["all", "pending", "working", "preview", "attention", "webNotLive", "deployed", "rejected"];
const NO_PROJECT = "__none";
const FILTER_KEY = "sarvi.chatFilters";

/** One bucket per chat. `done` (project added) has none — it shows under "All" only. */
function bucketOf(task: CeoTask, projects: CeoProject[]): Bucket | null {
  switch (task.status) {
    case "rejected":
      return "rejected";
    case "failed":
    case "needsProject":
      return "attention";
    case "preview":
      return "preview";
    case "routing":
    case "working":
    case "deploying":
    case "releasing":
      return "working";
    case "deployed": {
      const web = projects.find((p) => p.id === task.projectId)?.web;
      return web && (task.webPending ?? !task.liveAt) ? "webNotLive" : "deployed";
    }
    default:
      return null;
  }
}

/** "Pending" = still needs an action from you. */
const PENDING: Bucket[] = ["attention", "preview", "webNotLive"];
const matchesStatus = (b: Bucket | null, f: StatusFilter) => f === "all" || (b !== null && (f === "pending" ? PENDING.includes(b) : b === f));

const NEXT_KEY: Record<Bucket, MsgKey> = {
  attention: "ceo.next.fix",
  preview: "ceo.next.review",
  webNotLive: "ceo.next.live",
  working: "ceo.next.wait",
  deployed: "ceo.next.none",
  rejected: "ceo.next.none",
};

/** Backend allows discard only from these statuses (core ALLOWED.reject). */
const canDiscard = (task: CeoTask) => ["needsProject", "preview", "failed"].includes(task.status) && !task.waiting;

function loadFilters(): { project: string; status: StatusFilter } {
  try {
    const v = JSON.parse(localStorage.getItem(FILTER_KEY) ?? "{}");
    return { project: typeof v.project === "string" ? v.project : "", status: STATUS_FILTERS.includes(v.status) ? v.status : "all" };
  } catch {
    return { project: "", status: "all" };
  }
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
  const selected = tasks?.find((x) => x.id === selectedId) ?? null;
  const [open, setOpen] = useState<"add" | "new" | "lessons" | "settings" | null>(null);
  const [history, setHistory] = useState(false);
  const select = (id: string | null) => {
    setHistory(false);
    setParams(id ? { task: id } : {}, { replace: !id });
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
      <Button variant="ghost" size="icon" title={t("ceo.lessons.title")} aria-label={t("ceo.lessons.title")} onClick={() => setOpen("lessons")}>
        <Brain className="size-4" />
      </Button>
      <Button icon={<Plus className="size-4" />} onClick={() => setOpen("add")}>
        {t("ceo.projects.add")}
      </Button>
      <Button variant="primary" icon={<Sparkles className="size-4" />} onClick={() => setOpen("new")}>
        {t("ceo.projects.new")}
      </Button>
      <Button variant="ghost" size="icon" title={t("ceo.settings")} aria-label={t("ceo.settings")} onClick={() => setOpen("settings")} className="relative">
        <Settings className="size-4" />
        {noKey && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-amber-500" />}
      </Button>
    </>
  );
  // Phone var header madhe jaga nahi — chat chya patti madhe "⋯" menu.
  const more = wide ? null : (
    <MoreMenu
      dot={noKey}
      items={[
        { icon: <Sparkles className="size-4" />, label: t("ceo.projects.new"), onClick: () => setOpen("new") },
        { icon: <Plus className="size-4" />, label: t("ceo.projects.add"), onClick: () => setOpen("add") },
        { icon: <Brain className="size-4" />, label: t("ceo.lessons.title"), onClick: () => setOpen("lessons") },
        { icon: <Settings className="size-4" />, label: t("ceo.settings"), onClick: () => setOpen("settings"), dot: noKey },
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
            history ? "translate-x-0 shadow-pop" : "-translate-x-full",
          )}
        >
          <div className="flex items-center gap-2 p-3">
            <Button className="flex-1 justify-start" icon={<SquarePen className="size-4" />} onClick={() => select(null)}>
              {t("ceo.newChat")}
            </Button>
            <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("act.close")} onClick={() => setHistory(false)}>
              <X className="size-4" />
            </Button>
          </div>
          <ChatList
            tasks={tasks}
            projects={projects ?? []}
            selectedId={selectedId}
            onSelect={select}
            filters={filters}
            onFilter={setFilter}
            canMore={!!tasks && tasks.length >= max}
            onMore={() => setMax((m) => m + 300)}
          />
          {claude?.hasKey && claude.kind === "apiKey" && (tasks ?? []).some((x) => x.cost > 0) && (
            <p className="border-t border-border px-4 py-2.5 text-[11px] text-muted">
              {t("ceo.claude.spent", { amount: usd((tasks ?? []).reduce((n, x) => n + x.cost, 0)), n: tasks?.length ?? 0 })}
            </p>
          )}
        </aside>
        <div className={cn("animate-fade absolute inset-0 z-10 bg-black/30 md:hidden", !history && "hidden")} onClick={() => setHistory(false)} />

        <section className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <TaskChat key={selected.id} task={selected} projects={projects ?? []} onHistory={() => setHistory(true)} more={more} />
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
              onHistory={() => setHistory(true)}
              onSettings={() => setOpen("settings")}
              more={more}
            />
          )}
        </section>
      </div>

      {open === "add" && <AddProjectModal onClose={close} onSent={sent} />}
      {open === "new" && <NewProjectModal onClose={close} onSent={sent} />}
      {open === "lessons" && <LessonsModal projects={projects ?? []} onClose={close} />}
      {open === "settings" && <SettingsModal tasks={tasks} claude={claude} onClose={close} />}
    </>
  );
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
function SettingsModal({ tasks, claude, onClose }: { tasks: CeoTask[] | null; claude: ReturnType<typeof useCeoClaude>; onClose: () => void }) {
  const [keyOpen, setKeyOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState<"key" | "remove" | null>(null);
  const spent = (tasks ?? []).reduce((sum, x) => sum + x.cost, 0);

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

  return (
    <>
      <Modal open={!keyOpen && !removeOpen} onClose={onClose} title={t("ceo.settings")} description={t("ceo.settingsBody")}>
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
              {spent > 0 && claude.kind === "apiKey" && (
                <p className="text-xs text-muted">{t("ceo.claude.spent", { amount: usd(spent), n: tasks?.length ?? 0 })}</p>
              )}
            </div>
          )}
        </div>
      </Modal>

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

function AddProjectModal({ onClose, onSent }: { onClose: () => void; onSent: (id: string) => void }) {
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

function LessonsModal({ projects, onClose }: { projects: CeoProject[]; onClose: () => void }) {
  const [scope, setScope] = useState("");
  const pid = scope || null;
  const lessons = useCeoLessons(pid);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal open onClose={onClose} title={t("ceo.lessons.title")} description={t("ceo.lessons.body")}>
      <div className="space-y-3">
        <Select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="">{t("ceo.lessons.all")}</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        {!lessons ? (
          <Skeleton className="h-16" />
        ) : !lessons.length ? (
          <p className="text-sm text-muted">{t("ceo.lessons.empty")}</p>
        ) : (
          <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {lessons.map((l) => (
              <li key={l.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  {l.text}
                  <span className="block text-xs text-muted">
                    {l.source === "manual" ? t("ceo.lessons.manual") : t("ceo.lessons.learned")} · {ago(l.createdAt)}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("ceo.lessons.delete")}
                  title={t("ceo.lessons.delete")}
                  loading={busy === l.id}
                  onClick={() => act(l.id, () => deleteCeoLesson(pid, l.id))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length >= 3) act("add", () => addCeoLesson(pid, text.trim()).then(() => setText("")));
          }}
        >
          <Input value={text} maxLength={300} placeholder={t("ceo.lessons.addPlaceholder")} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="secondary" loading={busy === "add"} disabled={text.trim().length < 3} aria-label={t("ceo.lessons.add")}>
            <Plus className="size-4" />
          </Button>
        </form>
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
}: {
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
  const ok = !disabled && value.trim().length >= 3;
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
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (ok && !sending) onSend();
            }
          }}
          className="block max-h-[220px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-relaxed outline-none placeholder:text-muted/70 pointer-coarse:text-base"
        />
        <div className="flex items-center gap-1.5 px-2.5 pb-2.5">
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
          <button
            type="button"
            aria-label={t("ceo.send")}
            title={t("ceo.send")}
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
      <Button variant="ghost" size="icon" className="-ml-1 md:hidden" aria-label={t("ceo.chats")} onClick={onHistory}>
        <PanelLeft className="size-4" />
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

  const send = async () => {
    const text = command.trim();
    setSending(text);
    try {
      const files = drafts.drafts.length ? await uploadCeoFiles(drafts.drafts.map((d) => d.file)) : [];
      const r = await sendCeoCommand(text, projectId || null, files);
      setCommand("");
      drafts.clear();
      onSent(r.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(null);
    }
  };

  return (
    <>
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
        onSend={send}
        sending={!!sending}
        drafts={drafts}
        autoFocus
        placeholder={t("ceo.placeholder")}
        left={
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label={t("ceo.projects.title")}
            className="h-8 max-w-full cursor-pointer truncate rounded-full border border-border bg-surface-2/60 pr-7 pl-3 text-xs font-medium text-muted transition outline-none hover:text-text focus:border-accent"
          >
            <option value="">{t("ceo.selectProject")}</option>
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
}: {
  tasks: CeoTask[] | null;
  projects: CeoProject[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  filters: { project: string; status: StatusFilter };
  onFilter: (patch: Partial<{ project: string; status: StatusFilter }>) => void;
  canMore: boolean;
  onMore: () => void;
}) {
  const [discard, setDiscard] = useState<CeoTask | null>(null);
  const [discarding, setDiscarding] = useState(false);

  if (!tasks)
    return (
      <div className="space-y-1.5 p-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    );

  const rows = tasks.map((task) => ({ task, bucket: bucketOf(task, projects) }));
  const inProject = (task: CeoTask) => !filters.project || (filters.project === NO_PROJECT ? !task.projectId : task.projectId === filters.project);
  // Counts of one filter respect the other, so the numbers match what the list will show.
  const statusCount = (f: StatusFilter) => rows.filter((r) => inProject(r.task) && matchesStatus(r.bucket, f)).length;
  const projectCount = (id: string) =>
    rows.filter((r) => matchesStatus(r.bucket, filters.status) && (!id || (id === NO_PROJECT ? !r.task.projectId : r.task.projectId === id))).length;
  const projectIds = [...new Set(tasks.map((x) => x.projectId).filter((x): x is string => !!x))];
  const options = projectIds.map((id) => ({ id, name: projectName(projects, id) ?? id })).sort((a, b) => a.name.localeCompare(b.name));
  if (tasks.some((x) => !x.projectId)) options.push({ id: NO_PROJECT, name: t("ceo.f.noProject") });
  const shown = rows.filter((r) => inProject(r.task) && matchesStatus(r.bucket, filters.status));

  const confirmDiscard = async () => {
    if (!discard) return;
    setDiscarding(true);
    try {
      await ceoAction(discard.id, "reject");
      setDiscard(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDiscarding(false);
    }
  };

  const selectCls =
    "h-9 w-full cursor-pointer rounded-lg border border-border bg-surface px-2.5 text-xs font-medium outline-none focus:border-accent pointer-coarse:h-10 pointer-coarse:text-sm";
  return (
    <>
      <div className="space-y-1.5 px-3 pb-2">
        <select value={filters.project} onChange={(e) => onFilter({ project: e.target.value })} aria-label={t("ceo.f.project")} className={selectCls}>
          <option value="">
            {t("ceo.f.allProjects")} ({projectCount("")})
          </option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name} ({projectCount(o.id)})
            </option>
          ))}
        </select>
        <select value={filters.status} onChange={(e) => onFilter({ status: e.target.value as StatusFilter })} aria-label={t("ceo.f.status")} className={selectCls}>
          {STATUS_FILTERS.map((f) => (
            <option key={f} value={f}>
              {t(`ceo.f.${f}` as MsgKey)} ({statusCount(f)})
            </option>
          ))}
        </select>
      </div>
      <p className="px-4 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("ceo.chats")}</p>
      {!tasks.length ? (
        <p className="px-4 py-3 text-xs text-muted">{t("ceo.empty")}</p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {!shown.length && <li className="px-2 py-3 text-xs text-muted">{t("ceo.f.noMatch")}</li>}
          {shown.map(({ task, bucket }) => (
            <li key={task.id} className="group relative">
              <button
                className={cn("w-full rounded-lg px-2.5 py-2 text-left transition hover:bg-surface", task.id === selectedId ? "bg-surface shadow-card" : "", canDiscard(task) && "pr-9")}
                onClick={() => onSelect(task.id)}
                title={task.command}
              >
                <p className="truncate text-sm">{task.command}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                  <span className={cn("size-1.5 shrink-0 rounded-full", DOT[STATUS_TONE[task.status]])} />
                  <span className="truncate">{t(`ceo.status.${task.status}` as MsgKey)}</span>
                  {task.projectId && <span className="truncate">· {projectName(projects, task.projectId)}</span>}
                  <span className="ml-auto shrink-0">{ago(task.createdAt)}</span>
                </p>
                {bucket && PENDING.concat("working").includes(bucket) && (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-accent">→ {t(NEXT_KEY[bucket])}</p>
                )}
              </button>
              {canDiscard(task) && (
                <button
                  type="button"
                  title={t("ceo.reject")}
                  aria-label={t("ceo.reject")}
                  onClick={() => setDiscard(task)}
                  className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md text-muted hover:bg-rose-500/10 hover:text-rose-600 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
                >
                  <Trash2 className="size-4" />
                </button>
              )}
            </li>
          ))}
          {canMore && (
            <li className="p-1">
              <Button size="sm" variant="ghost" className="w-full" onClick={onMore}>
                {t("ceo.f.older")}
              </Button>
            </li>
          )}
        </ul>
      )}
      <ConfirmDialog
        open={!!discard}
        onClose={() => setDiscard(null)}
        onConfirm={confirmDiscard}
        title={t("ceo.reject")}
        description={t("ceo.rejectBody")}
        confirmLabel={t("ceo.reject")}
        tone="danger"
        loading={discarding}
      />
    </>
  );
}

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

function EventItem({ e, projects }: { e: CeoEvent; projects: CeoProject[] }) {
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

function TaskChat({ task, projects, onHistory, more }: { task: CeoTask; projects: CeoProject[]; onHistory: () => void; more?: ReactNode }) {
  const events = useCeoEvents(task.id);
  const project = projects.find((p) => p.id === task.projectId) ?? null;
  const busy = isBusy(task);
  const [acting, setActing] = useState<CeoAction | null>(null);
  const [confirm, setConfirm] = useState<"approve" | "reject" | "live" | null>(null);
  const [changes, setChanges] = useState("");
  const [other, setOther] = useState("");
  const drafts = useDrafts();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [events?.length, task.progress]);

  const act = async (action: CeoAction, extra: { text?: string; projectId?: string } = {}) => {
    setActing(action);
    try {
      const files = action === "changes" && drafts.drafts.length ? await uploadCeoFiles(drafts.drafts.map((d) => d.file)) : [];
      await ceoAction(task.id, action, { ...extra, ...(files.length && { files }) });
      setConfirm(null);
      if (action === "changes") {
        setChanges("");
        drafts.clear();
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setActing(null);
    }
  };

  const canChange = !busy && ["preview", "failed", "deployed"].includes(task.status);
  const branch = project?.branch ?? "main";
  const showLinks = (task.previewUrl || task.apkUrl) && ["preview", "deployed"].includes(task.status);
  // Release buttons only while there is something not released yet; otherwise show a status line.
  // Old tasks (no pending flag) fall back to "not released yet" = no liveAt / apkAt.
  const deployed = task.status === "deployed";
  const webPending = task.webPending ?? !task.liveAt;
  const apkPending = task.apkPending ?? !task.apkAt;
  const showLiveBtn = deployed && !!project?.web && webPending;
  const showApkBtn = deployed && !!project?.mobile && apkPending;
  const webLiveAt = deployed && project?.web && !webPending ? task.liveAt : null;
  const apkReadyAt = deployed && project?.mobile && !apkPending ? task.apkAt : null;
  const hasActions =
    !busy &&
    (task.status === "needsProject" ||
      showLinks ||
      task.status === "preview" ||
      task.status === "failed" ||
      showLiveBtn ||
      showApkBtn ||
      !!webLiveAt ||
      !!apkReadyAt);

  return (
    <>
      <ChatTop onHistory={onHistory} desktop more={more}>
        <div className="flex min-w-0 items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold" title={task.command}>
            {task.command}
          </p>
          <span className="flex shrink-0 items-center gap-1.5">
            {project && <Badge tone="accent">{project.name}</Badge>}
            <StatusBadge status={task.status} />
            {task.cost > 0 && (
              <span title={t("ceo.claude.taskCost")} className="hidden sm:inline">
                <Badge>{usd(task.cost)}</Badge>
              </span>
            )}
          </span>
        </div>
      </ChatTop>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <ul className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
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
            events.map((e) => <EventItem key={e.id} e={e} projects={projects} />)
          )}
          {(busy || acting === "changes") && (
            <li className="animate-rise flex gap-3">
              <CeoAvatar busy />
              <div className="min-w-0 flex-1 pt-1.5">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <span className="text-shine">{t(`ceo.status.${busy ? task.status : "working"}` as MsgKey)}</span>
                  <Typing />
                </p>
                {(task.progress || task.waiting) && busy && (
                  <pre className="mt-2 max-h-40 overflow-y-auto rounded-xl bg-surface-2/60 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
                    {task.progress ?? t("ceo.waitingCloud")}
                  </pre>
                )}
              </div>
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
            {task.status === "failed" && (
              <Button variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => setConfirm("reject")}>
                {t("ceo.reject")}
              </Button>
            )}
            {showLiveBtn && (
              <Button variant="primary" icon={<Globe className="size-4" />} onClick={() => setConfirm("live")}>
                {t("ceo.live")}
              </Button>
            )}
            {webLiveAt && (
              <Badge tone="green">
                <Globe className="mr-1 size-3.5" /> {t("ceo.webIsLive", { time: dateTime(webLiveAt) })}
              </Badge>
            )}
            {showApkBtn && (
              <Button icon={<Smartphone className="size-4" />} loading={acting === "apk"} onClick={() => act("apk")}>
                {t("ceo.apk")}
              </Button>
            )}
            {apkReadyAt && (
              <Badge tone="green">
                <Smartphone className="mr-1 size-3.5" /> {t("ceo.apkIsReady", { time: dateTime(apkReadyAt) })}
              </Badge>
            )}
          </div>
        </div>
      )}

      <ChatInput
        value={changes}
        onChange={setChanges}
        onSend={() => act("changes", { text: changes.trim() })}
        sending={acting === "changes"}
        drafts={drafts}
        autoFocus
        disabled={!canChange}
        placeholder={
          canChange ? t("ceo.changesPlaceholder") : busy ? t("ceo.busyHint") : task.status === "needsProject" ? t("ceo.pickProject") : t("ceo.closedHint")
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
      <ConfirmDialog
        open={confirm === "live"}
        onClose={() => setConfirm(null)}
        onConfirm={() => act("live")}
        title={t("ceo.live")}
        description={t("ceo.liveBody", { branch })}
        confirmLabel={t("ceo.live")}
        loading={acting === "live"}
      />
    </>
  );
}
