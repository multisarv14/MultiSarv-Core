import {
  ArrowUp,
  Bot,
  Brain,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Layers,
  Monitor,
  PanelLeft,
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
  ceoAction,
  deleteCeoLesson,
  listCeoRepos,
  newCeoProject,
  removeCeoClaudeKey,
  sendCeoCommand,
  setCeoClaudeKey,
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

/**
 * Super Admin → CEO agent — ChatGPT sarkha: davikade chats (commands), madhe chat, khali message box.
 * New project / Add repo / shiklele niyam header madhe; Claude key Settings madhe (samor nahi).
 */
export function Ceo() {
  const projects = useCeoProjects();
  const tasks = useCeoTasks();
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
        actions={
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
            <Button
              variant="ghost"
              size="icon"
              title={t("ceo.settings")}
              aria-label={t("ceo.settings")}
              onClick={() => setOpen("settings")}
              className="relative"
            >
              <Settings className="size-4" />
              {noKey && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-amber-500" />}
            </Button>
          </>
        }
      />

      <div className="relative flex h-[calc(100dvh-9.5rem-var(--dock-space,0px))] min-h-[480px] overflow-hidden rounded-xl border border-border bg-surface shadow-card">
        {/* Chats (history) — desktop var nehami, phone var button ne. */}
        <aside
          className={cn(
            "absolute inset-y-0 left-0 z-20 flex w-72 max-w-[85%] flex-col border-r border-border bg-surface-2/95 backdrop-blur transition-transform md:static md:translate-x-0 md:bg-surface-2/40",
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
          <p className="px-4 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase">{t("ceo.chats")}</p>
          <ChatList tasks={tasks} projects={projects ?? []} selectedId={selectedId} onSelect={select} />
          {claude?.hasKey && claude.kind === "apiKey" && (tasks ?? []).some((x) => x.cost > 0) && (
            <p className="border-t border-border px-4 py-2.5 text-[11px] text-muted">
              {t("ceo.claude.spent", { amount: usd((tasks ?? []).reduce((n, x) => n + x.cost, 0)), n: tasks?.length ?? 0 })}
            </p>
          )}
        </aside>
        {history && <div className="absolute inset-0 z-10 bg-black/30 md:hidden" onClick={() => setHistory(false)} />}

        <section className="flex min-w-0 flex-1 flex-col">
          {selected ? (
            <TaskChat key={selected.id} task={selected} projects={projects ?? []} onHistory={() => setHistory(true)} />
          ) : (
            <NewChat projects={projects ?? []} noKey={noKey} onSent={select} onHistory={() => setHistory(true)} onSettings={() => setOpen("settings")} />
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

/** ChatGPT sarkha message box — Enter = pathva, Shift+Enter = navin oli; ucchi majkurasobat vadhte. */
function ChatInput({
  value,
  onChange,
  onSend,
  sending,
  disabled,
  placeholder,
  left,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  disabled?: boolean;
  placeholder: string;
  left?: ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const ok = !disabled && value.trim().length >= 3;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);
  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-3 sm:px-4 sm:pb-4">
      <div className={cn("rounded-2xl border border-border bg-surface shadow-card transition focus-within:border-accent/60", disabled && "opacity-60")}>
        <textarea
          ref={ref}
          rows={1}
          value={value}
          maxLength={4000}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (ok && !sending) onSend();
            }
          }}
          className="block max-h-[200px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-sm leading-relaxed outline-none placeholder:text-muted/70 pointer-coarse:text-base"
        />
        <div className="flex items-center gap-2 px-2.5 pb-2.5">
          <div className="min-w-0 flex-1">{left}</div>
          <button
            type="button"
            aria-label={t("ceo.send")}
            title={t("ceo.send")}
            disabled={!ok || sending}
            onClick={onSend}
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg transition hover:opacity-90 disabled:bg-surface-2 disabled:text-muted"
          >
            {sending ? <Spinner className="size-4" /> : <ArrowUp className="size-4" />}
          </button>
        </div>
      </div>
      <p className="mt-1.5 hidden text-center text-[11px] text-muted sm:block">{t("ceo.enterHint")}</p>
    </div>
  );
}

/** Chat chya varchi patti — phone var chats ughadnyacha button; `desktop` asel tar motha screen var pan. */
function ChatTop({ onHistory, desktop, children }: { onHistory: () => void; desktop?: boolean; children?: ReactNode }) {
  return (
    <div className={cn("flex min-h-12 shrink-0 items-center gap-2 border-b border-border px-3 py-2 sm:px-4", !desktop && "md:hidden")}>
      <Button variant="ghost" size="icon" className="-ml-1 md:hidden" aria-label={t("ceo.chats")} onClick={onHistory}>
        <PanelLeft className="size-4" />
      </Button>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Navin chat — swagat ani khali message box (project nivad kinva auto). */
function NewChat({
  projects,
  noKey,
  onSent,
  onHistory,
  onSettings,
}: {
  projects: CeoProject[];
  noKey: boolean;
  onSent: (id: string) => void;
  onHistory: () => void;
  onSettings: () => void;
}) {
  const [command, setCommand] = useState("");
  const [projectId, setProjectId] = useState("");
  const [sending, setSending] = useState(false);

  const send = async () => {
    setSending(true);
    try {
      const r = await sendCeoCommand(command.trim(), projectId || null);
      setCommand("");
      onSent(r.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <ChatTop onHistory={onHistory}>
        <p className="truncate text-sm font-semibold">{t("ceo.newChat")}</p>
      </ChatTop>
      <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
          <Bot className="size-6" />
        </span>
        <h2 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">{t("ceo.welcome")}</h2>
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
      <ChatInput
        value={command}
        onChange={setCommand}
        onSend={send}
        sending={sending}
        placeholder={t("ceo.placeholder")}
        left={
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            aria-label={t("ceo.projects.title")}
            className="h-8 max-w-full cursor-pointer truncate rounded-full border border-border bg-surface-2/60 pr-7 pl-3 text-xs font-medium text-muted outline-none hover:text-text"
          >
            <option value="">{t("ceo.autoProject")}</option>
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

const projectName = (projects: CeoProject[], id: string | null) => (id ? (projects.find((p) => p.id === id)?.name ?? id) : null);

/** Davikadchi chats list — command chi pahili oli, status cha thipka, vel. */
function ChatList({
  tasks,
  projects,
  selectedId,
  onSelect,
}: {
  tasks: CeoTask[] | null;
  projects: CeoProject[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (!tasks)
    return (
      <div className="space-y-1.5 p-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
    );
  if (!tasks.length) return <p className="px-4 py-3 text-xs text-muted">{t("ceo.empty")}</p>;
  return (
    <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
      {tasks.map((task) => (
        <li key={task.id}>
          <button
            className={cn("group w-full rounded-lg px-2.5 py-2 text-left transition hover:bg-surface", task.id === selectedId ? "bg-surface shadow-card" : "")}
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
          </button>
        </li>
      ))}
    </ul>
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
      <li className="flex justify-end">
        <div className="max-w-[85%] rounded-3xl bg-surface-2 px-4 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap sm:max-w-[75%]">{text}</div>
      </li>
    );
  }
  if (e.role === "system") {
    return (
      <li
        className={cn(
          "rounded-xl px-3 py-2 text-xs break-words",
          e.error ? "border border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-300" : "text-center text-muted",
        )}
      >
        <Rich text={e.text ?? ""} />
      </li>
    );
  }
  return (
    <li className="flex gap-3">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-accent">
        <Bot className="size-4" />
      </div>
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

function TaskChat({ task, projects, onHistory }: { task: CeoTask; projects: CeoProject[]; onHistory: () => void }) {
  const events = useCeoEvents(task.id);
  const project = projects.find((p) => p.id === task.projectId) ?? null;
  const busy = isBusy(task);
  const [acting, setActing] = useState<CeoAction | null>(null);
  const [confirm, setConfirm] = useState<"approve" | "reject" | "live" | null>(null);
  const [changes, setChanges] = useState("");
  const [other, setOther] = useState("");
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [events?.length, task.progress]);

  const act = async (action: CeoAction, extra: { text?: string; projectId?: string } = {}) => {
    setActing(action);
    try {
      await ceoAction(task.id, action, extra);
      setConfirm(null);
      if (action === "changes") setChanges("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setActing(null);
    }
  };

  const canChange = !busy && ["preview", "failed", "deployed"].includes(task.status);
  const branch = project?.branch ?? "main";
  const showLinks = (task.previewUrl || task.apkUrl) && ["preview", "deployed"].includes(task.status);
  const hasActions =
    !busy &&
    (task.status === "needsProject" ||
      showLinks ||
      task.status === "preview" ||
      task.status === "failed" ||
      (task.status === "deployed" && (project?.web || project?.mobile)));

  return (
    <>
      <ChatTop onHistory={onHistory} desktop>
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
            <li>
              <Skeleton className="ml-auto h-10 w-2/3 rounded-3xl" />
            </li>
          ) : (
            events.map((e) => <EventItem key={e.id} e={e} projects={projects} />)
          )}
          {busy && (
            <li className="flex gap-3">
              <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-accent">
                <Spinner className="size-4" />
              </div>
              <pre className="min-w-0 flex-1 overflow-x-auto pt-1.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted">
                {task.progress ?? (task.waiting ? t("ceo.waitingCloud") : t(`ceo.status.${task.status}` as MsgKey))}
              </pre>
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
            {task.status === "deployed" && project?.web && (
              <Button variant="primary" icon={<Globe className="size-4" />} onClick={() => setConfirm("live")}>
                {t("ceo.live")}
              </Button>
            )}
            {task.status === "deployed" && project?.mobile && (
              <Button icon={<Smartphone className="size-4" />} loading={acting === "apk"} onClick={() => act("apk")}>
                {t("ceo.apk")}
              </Button>
            )}
          </div>
        </div>
      )}

      <ChatInput
        value={changes}
        onChange={setChanges}
        onSend={() => act("changes", { text: changes.trim() })}
        sending={acting === "changes"}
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
