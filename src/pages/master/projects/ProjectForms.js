import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, Check, CheckCircle2, FileJson, KeyRound, Link2, Plug, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { Drawer } from "@/components/ui/overlay";
import { Button, Input, Label, Textarea } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
// ── Connect ──────────────────────────────────────────────────────────
/** `const firebaseConfig = { apiKey: "…", … }` kinva JSON — donhi chaltat. */
function parseWebConfig(text) {
    const out = {};
    for (const m of text.matchAll(/["']?(\w+)["']?\s*:\s*["'`]([^"'`]+)["'`]/g))
        out[m[1]] = m[2].trim();
    return out.apiKey && out.projectId ? out : null;
}
function Step({ n, title, done, children }) {
    return (_jsxs("section", { className: "animate-rise relative pl-10", style: { ["--i"]: n }, children: [_jsx("span", { className: cn("absolute top-0 left-0 flex size-7 items-center justify-center rounded-full text-xs font-bold transition", done ? "bg-emerald-500 text-white" : "bg-accent/15 text-accent"), children: done ? _jsx(Check, { className: "size-4" }) : n }), _jsx("p", { className: "mb-2 text-sm font-semibold", children: title }), children] }));
}
/** Firebase web config + service account JSON — NOAI sarkhach project jodne. */
export function ConnectDrawer({ project, onClose }) {
    const [configText, setConfigText] = useState("");
    const [key, setKey] = useState(null);
    const [keyError, setKeyError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [databaseId, setDatabaseId] = useState("");
    const file = useRef(null);
    useEffect(() => {
        // Key memory madhe jast vel nako — drawer band zala ki visra.
        setConfigText("");
        setKey(null);
        setKeyError(null);
        // SocietySarv cha data named DB madhe; NOAI sarkhe `(default)` (rikama).
        setDatabaseId(project?.databaseId ?? (project?.template === "society" ? "societysarv-app-db" : ""));
    }, [project?.id, project?.databaseId, project?.template]);
    const dbValid = !databaseId.trim() || databaseId.trim() === "(default)" || /^[a-z][a-z0-9-]{3,62}$/.test(databaseId.trim());
    const config = parseWebConfig(configText);
    const mismatch = !!config && !!key && config.projectId !== key.projectId;
    const ready = !!config && !!key && !mismatch && dbValid;
    const readKey = async (f) => {
        setKeyError(null);
        setKey(null);
        if (!f)
            return;
        try {
            const raw = await f.text();
            const j = JSON.parse(raw);
            if (j.type !== "service_account" || !j.private_key || !j.project_id)
                throw new Error();
            setKey({ raw, projectId: j.project_id, email: j.client_email });
        }
        catch {
            setKeyError(t("projects.connect.badKeyFile"));
        }
        finally {
            if (file.current)
                file.current.value = "";
        }
    };
    const connect = async () => {
        if (!project || !config || !key)
            return;
        setBusy(true);
        try {
            await callCore("connectProject", { id: project.id, firebase: config, serviceAccount: key.raw, databaseId: databaseId.trim() });
            toast.success(t("projects.toast.connected", { name: project.name }));
            setKey(null);
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(Drawer, { open: !!project, onClose: busy ? () => { } : onClose, width: "max-w-2xl", title: _jsxs("span", { className: "inline-flex items-center gap-2", style: { ["--accent"]: project?.accent }, children: [project && _jsx(ProjectMark, { project: project, size: "sm" }), t("projects.connect.title", { name: project?.name ?? "" })] }), subtitle: t("projects.connect.subtitle"), children: [_jsxs("div", { className: "space-y-7 pb-24", children: [_jsxs(Step, { n: 1, title: t("projects.connect.step1"), done: !!config, children: [_jsx("p", { className: "mb-2 text-xs leading-relaxed text-muted", children: t("projects.connect.step1Hint") }), _jsx(Textarea, { className: "min-h-40 font-mono text-xs", value: configText, onChange: (e) => setConfigText(e.target.value), placeholder: 'const firebaseConfig = {\n  apiKey: "AIza…",\n  authDomain: "…firebaseapp.com",\n  projectId: "…",\n  storageBucket: "…",\n  messagingSenderId: "…",\n  appId: "1:…:web:…"\n};' }), configText && !config && _jsx("p", { className: "mt-1.5 text-xs text-rose-500", children: t("projects.connect.badConfig") }), config && (_jsxs("p", { className: "mt-1.5 inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400", children: [_jsx(CheckCircle2, { className: "size-3.5" }), " ", t("projects.connect.configOk", { id: config.projectId })] })), _jsxs("div", { className: "mt-4", children: [_jsx(Label, { hint: dbValid ? t("projects.connect.databaseHint") : _jsx("span", { className: "text-rose-500", children: t("core.err.badDatabaseId") }), children: t("projects.connect.database") }), _jsx(Input, { className: "font-mono", value: databaseId, placeholder: "(default)", onChange: (e) => setDatabaseId(e.target.value) })] })] }), _jsxs(Step, { n: 2, title: t("projects.connect.step2"), done: !!key && !mismatch, children: [_jsx("p", { className: "mb-2 text-xs leading-relaxed text-muted", children: t("projects.connect.step2Hint") }), _jsx("input", { ref: file, type: "file", accept: "application/json,.json", hidden: true, onChange: (e) => readKey(e.target.files?.[0]) }), key ? (_jsxs("div", { className: cn("flex items-center gap-3 rounded-xl border p-3", mismatch ? "border-rose-500/40 bg-rose-500/5" : "border-emerald-500/40 bg-emerald-500/5"), children: [_jsx(FileJson, { className: cn("size-5 shrink-0", mismatch ? "text-rose-500" : "text-emerald-500") }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate font-mono text-xs font-semibold", children: key.projectId }), _jsx("p", { className: "truncate text-[11px] text-muted", children: key.email })] }), _jsx(Button, { size: "sm", variant: "ghost", onClick: () => file.current?.click(), children: t("projects.connect.change") })] })) : (_jsxs("button", { type: "button", onClick: () => file.current?.click(), className: "group flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-surface-2/40 px-4 py-6 text-sm text-muted transition hover:border-accent/50 hover:text-text", children: [_jsx(Upload, { className: "size-6 transition group-hover:-translate-y-0.5 group-hover:text-accent" }), t("projects.connect.pickKey")] })), keyError && _jsx("p", { className: "mt-1.5 text-xs text-rose-500", children: keyError }), mismatch && (_jsxs("p", { className: "mt-1.5 inline-flex items-center gap-1.5 text-xs text-rose-500", children: [_jsx(AlertTriangle, { className: "size-3.5" }), " ", t("projects.connect.mismatch", { a: config.projectId, b: key.projectId })] })), _jsxs("p", { className: "mt-2 inline-flex items-center gap-1.5 text-[11px] text-muted", children: [_jsx(KeyRound, { className: "size-3" }), " ", t("projects.connect.keySafe")] })] }), _jsx(Step, { n: 3, title: t("projects.connect.step3"), done: false, children: _jsxs("ul", { className: "space-y-1.5 text-xs leading-relaxed text-muted", children: [_jsxs("li", { children: ["\u2022 ", t("projects.connect.check1")] }), _jsxs("li", { children: ["\u2022 ", t("projects.connect.check2")] }), _jsxs("li", { children: ["\u2022 ", t("projects.connect.check3")] })] }) })] }), _jsxs("div", { className: "absolute inset-x-0 bottom-0 flex items-center justify-end gap-2 border-t border-border bg-surface/90 px-5 py-3 backdrop-blur", children: [_jsxs("span", { className: "mr-auto inline-flex items-center gap-1.5 text-[11px] text-muted", children: [_jsx(Link2, { className: "size-3.5" }), " ", t("projects.connect.footer")] }), _jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !ready, onClick: connect, icon: _jsx(Plug, { className: "size-4" }), children: t("projects.connect.submit") })] })] }));
}
