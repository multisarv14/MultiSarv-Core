import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowLeft, Bot, Brain, Cloud, Download, ExternalLink, FolderGit2, Globe, KeyRound, Layers, Monitor, Plus, Rocket, Send, Smartphone, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { addCeoLesson, addCeoProject, CEO_BUSY, ceoAction, deleteCeoLesson, listCeoRepos, newCeoProject, removeCeoClaudeKey, sendCeoCommand, setCeoClaudeKey, useCeoClaude, useCeoEvents, useCeoLessons, useCeoProjects, useCeoTasks, } from "@/api/ceo";
import { PageHeader } from "@/components/ui/data";
import { rise } from "@/components/ui/motion";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton, Spinner, Textarea } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { ago, dateTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
const STATUS_TONE = {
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
const StatusBadge = ({ status }) => (_jsx(Badge, { tone: STATUS_TONE[status], dot: true, children: t(`ceo.status.${status}`) }));
const isBusy = (task) => task.waiting || CEO_BUSY.includes(task.status);
const usd = (n) => `$${n.toFixed(n < 1 ? 3 : 2)}`;
/** Super Admin → CEO agent: command dya, preview bagha, deploy / web live / APK; projects joda / banva. Phone var pan. */
export function Ceo() {
    const projects = useCeoProjects();
    const tasks = useCeoTasks();
    const claude = useCeoClaude();
    const [params, setParams] = useSearchParams();
    const selectedId = params.get("task");
    const selected = tasks?.find((x) => x.id === selectedId) ?? null;
    const select = (id) => setParams(id ? { task: id } : {}, { replace: !id });
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [t("master.nav.ceo"), _jsx(Badge, { tone: "violet", children: t("ceo.beta") })] }), description: t("ceo.subtitle"), actions: claude?.hasKey && (_jsxs(Badge, { tone: "green", dot: true, children: [_jsx(Cloud, { className: "size-3.5" }), " ", t("ceo.cloudOn")] })) }), claude && !claude.hasKey && (_jsx("div", { className: "mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300", children: t("ceo.needKey") })), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]", children: [_jsxs("div", { className: cn("space-y-4", selected && "hidden lg:block"), children: [_jsx(ClaudeCard, { tasks: tasks, claude: claude }), _jsx(ProjectsCard, { projects: projects, onSent: select }), _jsx(Composer, { projects: projects ?? [], onSent: select }), _jsx(TaskList, { tasks: tasks, projects: projects ?? [], selectedId: selectedId, onSelect: select })] }), _jsx("div", { className: cn(!selected && "hidden lg:block"), children: selected ? (_jsx(TaskDetail, { task: selected, projects: projects ?? [], onBack: () => select(null) }, selected.id)) : (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Bot, { className: "size-5" }), title: t("ceo.select") }) })) })] })] }));
}
/** Agent cha Claude API key. Key fakt lihita yete, parat disat nahi. */
function ClaudeCard({ tasks, claude }) {
    const [keyOpen, setKeyOpen] = useState(false);
    const [removeOpen, setRemoveOpen] = useState(false);
    const [key, setKey] = useState("");
    const [busy, setBusy] = useState(null);
    const spent = (tasks ?? []).reduce((sum, x) => sum + x.cost, 0);
    const run = async (kind, fn, done) => {
        setBusy(kind);
        try {
            await fn();
            done?.();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    const closeKey = () => {
        setKeyOpen(false);
        setKey("");
    };
    const saveKey = () => run("key", () => setCeoClaudeKey(key.trim()), () => {
        closeKey();
        toast.success(t("ceo.claude.saved"));
    });
    return (_jsxs(Card, { className: "animate-rise space-y-3 p-4", children: [_jsxs("p", { className: "flex items-center gap-2 text-sm font-semibold", children: [_jsx(KeyRound, { className: "size-4 text-muted" }), " ", t("ceo.claude.title")] }), !claude ? (_jsx(Skeleton, { className: "h-10" })) : (_jsxs(_Fragment, { children: [_jsx("p", { className: "text-xs text-muted", children: t("ceo.claude.apiKeyHint") }), claude.hasKey ? (_jsxs("div", { className: "flex flex-wrap items-center gap-2 text-xs", children: [_jsx(Badge, { tone: "green", dot: true, children: _jsxs("span", { className: "font-mono", children: ["sk-ant-\u2026", claude.last4] }) }), _jsx("span", { className: "text-muted", title: dateTime(claude.setAt), children: t("ceo.claude.setBy", { name: claude.setByName ?? "—", when: ago(claude.setAt) }) }), _jsxs("span", { className: "ml-auto flex gap-1", children: [_jsx(Button, { size: "sm", variant: "ghost", onClick: () => setKeyOpen(true), children: t("ceo.claude.replace") }), _jsx(Button, { size: "sm", variant: "ghost", "aria-label": t("ceo.claude.remove"), title: t("ceo.claude.remove"), onClick: () => setRemoveOpen(true), children: _jsx(Trash2, { className: "size-4" }) })] })] })) : (_jsx(Button, { size: "sm", icon: _jsx(KeyRound, { className: "size-4" }), onClick: () => setKeyOpen(true), children: t("ceo.claude.add") })), spent > 0 && _jsx("p", { className: "text-xs text-muted", children: t("ceo.claude.spent", { amount: usd(spent), n: tasks?.length ?? 0 }) })] })), _jsx(Modal, { open: keyOpen, onClose: closeKey, title: t("ceo.claude.addTitle"), description: t("ceo.claude.addBody"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", onClick: closeKey, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy === "key", disabled: !key.trim().startsWith("sk-ant-"), onClick: saveKey, children: t("ceo.claude.save") })] }), children: _jsxs("form", { onSubmit: (e) => {
                        e.preventDefault();
                        if (key.trim().startsWith("sk-ant-"))
                            saveKey();
                    }, className: "space-y-2", children: [_jsx(Input, { type: "password", autoComplete: "off", spellCheck: false, placeholder: "sk-ant-\u2026", value: key, onChange: (e) => setKey(e.target.value), "aria-label": t("ceo.claude.apiKey"), autoFocus: true }), _jsxs("p", { className: "text-xs text-muted", children: [t("ceo.claude.where"), " ", _jsx("a", { href: "https://console.anthropic.com/settings/keys", target: "_blank", rel: "noreferrer", className: "text-accent", children: "console.anthropic.com" })] })] }) }), _jsx(ConfirmDialog, { open: removeOpen, onClose: () => setRemoveOpen(false), onConfirm: () => run("remove", removeCeoClaudeKey, () => setRemoveOpen(false)), title: t("ceo.claude.remove"), description: t("ceo.claude.removeBody"), confirmLabel: t("ceo.claude.remove"), tone: "danger", loading: busy === "remove" })] }));
}
const KIND_ICON = {
    website: _jsx(Globe, { className: "size-5" }),
    webapp: _jsx(Monitor, { className: "size-5" }),
    mobile: _jsx(Smartphone, { className: "size-5" }),
    webMobile: _jsx(Layers, { className: "size-5" }),
};
/** Projects — juna GitHub repo joda, navin project banva, agent ne shiklele niyam. */
function ProjectsCard({ projects, onSent }) {
    const [open, setOpen] = useState(null);
    const close = () => setOpen(null);
    const sent = (id) => {
        close();
        onSent(id);
    };
    return (_jsxs(Card, { className: "animate-rise space-y-3 p-4", children: [_jsxs("p", { className: "flex items-center gap-2 text-sm font-semibold", children: [_jsx(FolderGit2, { className: "size-4 text-muted" }), " ", t("ceo.projects.title"), projects && _jsx(Badge, { children: projects.length })] }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { size: "sm", icon: _jsx(Sparkles, { className: "size-4" }), variant: "primary", onClick: () => setOpen("new"), children: t("ceo.projects.new") }), _jsx(Button, { size: "sm", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setOpen("add"), children: t("ceo.projects.add") }), _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Brain, { className: "size-4" }), onClick: () => setOpen("lessons"), children: t("ceo.lessons.title") })] }), open === "add" && _jsx(AddProjectModal, { onClose: close, onSent: sent }), open === "new" && _jsx(NewProjectModal, { onClose: close, onSent: sent }), open === "lessons" && _jsx(LessonsModal, { projects: projects ?? [], onClose: close })] }));
}
function AddProjectModal({ onClose, onSent }) {
    const [repos, setRepos] = useState(null);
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
    const choose = (name) => {
        setGithub(name);
        setBranch(repos?.find((r) => r.github === name)?.branch ?? "");
    };
    const submit = async () => {
        setBusy(true);
        try {
            onSent((await addCeoProject(github, branch.trim() || null)).id);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: true, onClose: onClose, title: t("ceo.projects.add"), description: t("ceo.projects.addBody"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", onClick: onClose, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !github, onClick: submit, children: t("ceo.projects.addGo") })] }), children: !repos ? (_jsx(Skeleton, { className: "h-10" })) : !repos.length ? (_jsx("p", { className: "text-sm text-muted", children: t("ceo.projects.noRepos") })) : (_jsxs("div", { className: "space-y-3", children: [_jsxs(Select, { value: github, onChange: (e) => choose(e.target.value), "aria-label": t("ceo.projects.repo"), children: [_jsx("option", { value: "", children: t("ceo.projects.repo") }), repos.map((r) => (_jsxs("option", { value: r.github, disabled: r.empty, children: [r.github, r.empty ? ` — ${t("ceo.projects.empty")}` : ""] }, r.github)))] }), github && (_jsxs("label", { className: "block space-y-1 text-xs text-muted", children: [t("ceo.projects.branch"), _jsx(Input, { value: branch, onChange: (e) => setBranch(e.target.value), spellCheck: false })] }))] })) }));
}
function NewProjectModal({ onClose, onSent }) {
    const [kind, setKind] = useState(null);
    const [name, setName] = useState("");
    const [idea, setIdea] = useState("");
    const [busy, setBusy] = useState(false);
    const ok = !!kind && name.replace(/[^A-Za-z0-9]/g, "").length >= 3 && idea.trim().length >= 10;
    const submit = async () => {
        if (!kind)
            return;
        setBusy(true);
        try {
            onSent((await newCeoProject(name.trim(), kind, idea.trim())).id);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: true, onClose: onClose, title: t("ceo.projects.new"), description: t("ceo.projects.newBody"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", onClick: onClose, children: t("act.cancel") }), _jsx(Button, { variant: "primary", icon: _jsx(Sparkles, { className: "size-4" }), loading: busy, disabled: !ok, onClick: submit, children: t("ceo.projects.newGo") })] }), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx("p", { className: "mb-2 text-sm font-medium", children: t("ceo.projects.kindQ") }), _jsx("div", { className: "grid grid-cols-2 gap-2", children: ["website", "webapp", "mobile", "webMobile"].map((k) => (_jsxs("button", { type: "button", onClick: () => setKind(k), className: cn("flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition hover:bg-surface-2", kind === k ? "border-accent bg-accent/5 text-accent" : "border-border"), children: [KIND_ICON[k], _jsx("span", { className: "text-sm font-medium", children: t(`ceo.kind.${k}`) }), _jsx("span", { className: "text-xs text-muted", children: t(`ceo.kind.${k}.hint`) })] }, k))) })] }), _jsxs("label", { className: "block space-y-1 text-sm font-medium", children: [t("ceo.projects.name"), _jsx(Input, { value: name, maxLength: 40, placeholder: "Garage Pro", onChange: (e) => setName(e.target.value) })] }), _jsxs("label", { className: "block space-y-1 text-sm font-medium", children: [t("ceo.projects.idea"), _jsx(Textarea, { rows: 5, value: idea, maxLength: 4000, placeholder: t("ceo.projects.ideaPlaceholder"), onChange: (e) => setIdea(e.target.value) })] })] }) }));
}
function LessonsModal({ projects, onClose }) {
    const [scope, setScope] = useState("");
    const pid = scope || null;
    const lessons = useCeoLessons(pid);
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(null);
    const act = async (id, fn) => {
        setBusy(id);
        try {
            await fn();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    return (_jsx(Modal, { open: true, onClose: onClose, title: t("ceo.lessons.title"), description: t("ceo.lessons.body"), children: _jsxs("div", { className: "space-y-3", children: [_jsxs(Select, { value: scope, onChange: (e) => setScope(e.target.value), children: [_jsx("option", { value: "", children: t("ceo.lessons.all") }), projects.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] }), !lessons ? (_jsx(Skeleton, { className: "h-16" })) : !lessons.length ? (_jsx("p", { className: "text-sm text-muted", children: t("ceo.lessons.empty") })) : (_jsx("ul", { className: "max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border", children: lessons.map((l) => (_jsxs("li", { className: "flex items-start gap-2 px-3 py-2 text-sm", children: [_jsxs("span", { className: "min-w-0 flex-1", children: [l.text, _jsxs("span", { className: "block text-xs text-muted", children: [l.source === "manual" ? t("ceo.lessons.manual") : t("ceo.lessons.learned"), " \u00B7 ", ago(l.createdAt)] })] }), _jsx(Button, { size: "sm", variant: "ghost", "aria-label": t("ceo.lessons.delete"), title: t("ceo.lessons.delete"), loading: busy === l.id, onClick: () => act(l.id, () => deleteCeoLesson(pid, l.id)), children: _jsx(Trash2, { className: "size-4" }) })] }, l.id))) })), _jsxs("form", { className: "flex gap-2", onSubmit: (e) => {
                        e.preventDefault();
                        if (text.trim().length >= 3)
                            act("add", () => addCeoLesson(pid, text.trim()).then(() => setText("")));
                    }, children: [_jsx(Input, { value: text, maxLength: 300, placeholder: t("ceo.lessons.addPlaceholder"), onChange: (e) => setText(e.target.value) }), _jsx(Button, { type: "submit", variant: "secondary", loading: busy === "add", disabled: text.trim().length < 3, "aria-label": t("ceo.lessons.add"), children: _jsx(Plus, { className: "size-4" }) })] })] }) }));
}
function Composer({ projects, onSent }) {
    const [command, setCommand] = useState("");
    const [projectId, setProjectId] = useState("");
    const [sending, setSending] = useState(false);
    const send = async () => {
        setSending(true);
        try {
            const r = await sendCeoCommand(command.trim(), projectId || null);
            setCommand("");
            onSent(r.id);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSending(false);
        }
    };
    return (_jsxs(Card, { className: "animate-rise space-y-3 p-4", children: [_jsxs(Select, { value: projectId, onChange: (e) => setProjectId(e.target.value), children: [_jsx("option", { value: "", children: t("ceo.autoProject") }), projects.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] }), _jsx(Textarea, { rows: 4, value: command, maxLength: 4000, placeholder: t("ceo.placeholder"), onChange: (e) => setCommand(e.target.value), onKeyDown: (e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && command.trim().length >= 3)
                        send();
                } }), _jsx(Button, { variant: "primary", className: "w-full justify-center", icon: _jsx(Send, { className: "size-4" }), loading: sending, disabled: command.trim().length < 3, onClick: send, children: t("ceo.send") })] }));
}
const projectName = (projects, id) => (id ? (projects.find((p) => p.id === id)?.name ?? id) : null);
function TaskList({ tasks, projects, selectedId, onSelect, }) {
    return (_jsxs(Card, { className: "overflow-hidden", children: [_jsx("p", { className: "border-b border-border px-4 py-3 text-sm font-semibold", children: t("ceo.tasks") }), !tasks ? (_jsx("div", { className: "space-y-2 p-4", children: [0, 1, 2].map((i) => (_jsx(Skeleton, { className: "h-14" }, i))) })) : !tasks.length ? (_jsx(EmptyState, { title: t("ceo.empty") })) : (_jsx("ul", { className: "max-h-[60vh] divide-y divide-border overflow-y-auto", children: tasks.map((task, i) => (_jsx("li", { className: "animate-rise", style: rise(i), children: _jsxs("button", { className: cn("w-full px-4 py-3 text-left transition hover:bg-surface-2", task.id === selectedId && "bg-surface-2"), onClick: () => onSelect(task.id), children: [_jsx("p", { className: "line-clamp-2 text-sm", children: task.command }), _jsxs("div", { className: "mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted", children: [_jsx(StatusBadge, { status: task.status }), task.projectId && _jsx(Badge, { children: projectName(projects, task.projectId) }), _jsx("span", { title: dateTime(task.createdAt), children: ago(task.createdAt) })] })] }) }, task.id))) }))] }));
}
/** Agent che uttar — ``` blocks (diff stat, errors) monospace madhe. */
function Rich({ text }) {
    return (_jsx(_Fragment, { children: text.split("```").map((part, i) => i % 2 ? (_jsx("pre", { className: "my-2 overflow-x-auto rounded-lg bg-surface-2 p-2 font-mono text-[11px] leading-relaxed", children: part.replace(/^\w*\n/, "").trim() }, i)) : (_jsx("span", { className: "whitespace-pre-wrap", children: part.trim() }, i))) }));
}
function EventItem({ e, projects }) {
    if (e.role === "you") {
        const text = !e.action || e.action === "changes"
            ? e.text
            : e.action === "pick"
                ? t("ceo.act.pick", { name: projectName(projects, e.projectId) ?? "" })
                : t(`ceo.act.${e.action}`);
        return (_jsx("li", { className: "flex justify-end", children: _jsx("div", { className: "max-w-[85%] rounded-2xl rounded-br-sm bg-accent px-3 py-2 text-sm break-words whitespace-pre-wrap text-accent-fg", children: text }) }));
    }
    if (e.role === "system") {
        return (_jsx("li", { className: cn("rounded-lg px-3 py-2 text-xs break-words", e.error ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" : "text-center text-muted"), children: _jsx(Rich, { text: e.text ?? "" }) }));
    }
    return (_jsxs("li", { className: "flex gap-2", children: [_jsx("div", { className: "flex size-7 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent", children: _jsx(Bot, { className: "size-4" }) }), _jsxs("div", { className: "max-w-[85%] min-w-0 rounded-2xl rounded-tl-sm border border-border bg-surface-2/50 px-3 py-2 text-sm break-words", children: [_jsx(Rich, { text: e.text ?? "" }), e.link && (_jsxs("a", { href: e.link, className: "mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-accent", children: [_jsx(Download, { className: "size-4" }), " ", t("ceo.downloadApk")] }))] })] }));
}
const LinkButton = ({ href, icon, children }) => (_jsxs("a", { href: href, target: "_blank", rel: "noreferrer", className: "inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3.5 text-sm font-medium hover:bg-surface-2 pointer-coarse:h-10", children: [icon, children] }));
function TaskDetail({ task, projects, onBack }) {
    const events = useCeoEvents(task.id);
    const project = projects.find((p) => p.id === task.projectId) ?? null;
    const busy = isBusy(task);
    const [acting, setActing] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [changes, setChanges] = useState("");
    const [other, setOther] = useState("");
    const end = useRef(null);
    useEffect(() => {
        end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
    }, [events?.length, task.progress]);
    const act = async (action, extra = {}) => {
        setActing(action);
        try {
            await ceoAction(task.id, action, extra);
            setConfirm(null);
            if (action === "changes")
                setChanges("");
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setActing(null);
        }
    };
    const canChange = !busy && ["preview", "failed", "deployed"].includes(task.status);
    const branch = project?.branch ?? "main";
    return (_jsxs(Card, { className: "animate-rise flex flex-col", children: [_jsxs("div", { className: "flex items-start gap-2 border-b border-border p-4", children: [_jsx(Button, { variant: "ghost", size: "icon", className: "-ml-2 lg:hidden", onClick: onBack, "aria-label": t("ceo.back"), children: _jsx(ArrowLeft, { className: "size-4" }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-1.5", children: [_jsx(StatusBadge, { status: task.status }), project && _jsx(Badge, { tone: "accent", children: project.name }), task.cost > 0 && (_jsx("span", { title: t("ceo.claude.taskCost"), children: _jsx(Badge, { children: usd(task.cost) }) }))] }), _jsx("p", { className: "mt-1.5 line-clamp-3 text-sm font-medium", children: task.command })] })] }), _jsxs("ul", { className: "max-h-[55vh] min-h-40 space-y-3 overflow-y-auto p-4", children: [events?.map((e) => _jsx(EventItem, { e: e, projects: projects }, e.id)), busy && (_jsxs("li", { className: "flex gap-2 rounded-xl border border-dashed border-border p-3", children: [_jsx(Spinner, { className: "size-4 shrink-0" }), _jsx("pre", { className: "min-w-0 flex-1 overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-muted", children: task.progress ?? (task.waiting ? t("ceo.waitingCloud") : t(`ceo.status.${task.status}`)) })] })), _jsx("div", { ref: end })] }), !busy && (_jsxs("div", { className: "space-y-3 border-t border-border p-4", children: [task.status === "needsProject" && (_jsxs("div", { className: "space-y-2", children: [_jsx("p", { className: "text-sm font-medium", children: t("ceo.pickProject") }), _jsx("div", { className: "flex flex-wrap gap-2", children: (task.match?.candidates ?? []).map((id) => (_jsx(Button, { loading: acting === "pick", onClick: () => act("pick", { projectId: id }), children: projectName(projects, id) }, id))) }), _jsxs("div", { className: "flex gap-2", children: [_jsxs(Select, { value: other, onChange: (e) => setOther(e.target.value), children: [_jsx("option", { value: "", children: t("ceo.otherProject") }), projects.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] }), _jsx(Button, { variant: "primary", disabled: !other, loading: acting === "pick", onClick: () => act("pick", { projectId: other }), children: _jsx(Send, { className: "size-4" }) })] })] })), (task.previewUrl || task.apkUrl) && ["preview", "deployed"].includes(task.status) && (_jsxs("div", { className: "flex flex-wrap gap-2", children: [task.previewUrl && task.status === "preview" && (_jsx(LinkButton, { href: task.previewUrl, icon: _jsx(ExternalLink, { className: "size-4" }), children: t("ceo.openPreview") })), task.apkUrl && (_jsx(LinkButton, { href: task.apkUrl, icon: _jsx(Download, { className: "size-4" }), children: t("ceo.downloadApk") }))] })), task.status === "preview" && (_jsxs("div", { className: "flex flex-wrap gap-2", children: [_jsx(Button, { variant: "success", icon: _jsx(Rocket, { className: "size-4" }), onClick: () => setConfirm("approve"), children: t("ceo.approve") }), _jsx(Button, { variant: "ghost", icon: _jsx(Trash2, { className: "size-4" }), onClick: () => setConfirm("reject"), children: t("ceo.reject") })] })), task.status === "failed" && (_jsx(Button, { variant: "ghost", icon: _jsx(Trash2, { className: "size-4" }), onClick: () => setConfirm("reject"), children: t("ceo.reject") })), task.status === "deployed" && (project?.web || project?.mobile) && (_jsxs("div", { className: "flex flex-wrap gap-2", children: [project.web && (_jsx(Button, { variant: "primary", icon: _jsx(Globe, { className: "size-4" }), onClick: () => setConfirm("live"), children: t("ceo.live") })), project.mobile && (_jsx(Button, { icon: _jsx(Smartphone, { className: "size-4" }), loading: acting === "apk", onClick: () => act("apk"), children: t("ceo.apk") }))] })), canChange && (_jsxs("div", { className: "flex items-end gap-2", children: [_jsx(Textarea, { rows: 2, value: changes, maxLength: 4000, placeholder: t("ceo.changesPlaceholder"), onChange: (e) => setChanges(e.target.value) }), _jsx(Button, { variant: "secondary", className: "shrink-0", "aria-label": t("ceo.changes"), title: t("ceo.changes"), loading: acting === "changes", disabled: changes.trim().length < 3, onClick: () => act("changes", { text: changes.trim() }), children: _jsx(Send, { className: "size-4" }) })] }))] })), _jsx(ConfirmDialog, { open: confirm === "approve", onClose: () => setConfirm(null), onConfirm: () => act("approve"), title: t("ceo.approve"), description: t("ceo.approveBody", { branch }), confirmLabel: t("ceo.approve"), tone: "success", loading: acting === "approve" }), _jsx(ConfirmDialog, { open: confirm === "reject", onClose: () => setConfirm(null), onConfirm: () => act("reject"), title: t("ceo.reject"), description: t("ceo.rejectBody"), confirmLabel: t("ceo.reject"), tone: "danger", loading: acting === "reject" }), _jsx(ConfirmDialog, { open: confirm === "live", onClose: () => setConfirm(null), onConfirm: () => act("live"), title: t("ceo.live"), description: t("ceo.liveBody", { branch }), confirmLabel: t("ceo.live"), loading: acting === "live" })] }));
}
