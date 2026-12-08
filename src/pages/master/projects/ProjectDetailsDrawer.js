import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Check, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog, Drawer } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { PROJECT_STATUSES, PROJECT_TEMPLATES, PROJECT_TYPES, templateOf, } from "@/config/projects";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { useAdmins } from "../admins";
import { LogoPicker } from "./LogoPicker";
import { projectStatusLabel, projectTypeLabel } from "./meta";
const REGIONS = ["asia-south1", "asia-south2", "asia-southeast1", "us-central1", "europe-west1"];
const COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#14b8a6"];
const slug = (s) => s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 30);
const fromProject = (p) => ({
    id: p?.id ?? "",
    name: p?.name ?? "",
    client: p?.client ?? "",
    tagline: p?.tagline ?? "",
    description: p?.description ?? "",
    status: p?.status ?? "active",
    projectType: p?.projectType ?? "marketplace",
    template: templateOf(p),
    startDate: p?.startDate ?? "",
    endDate: p?.endDate ?? "",
    manager: p?.manager?.uid ?? "",
    team: p?.team?.map((m) => m.uid) ?? [],
    accent: p?.accent ?? COLORS[0],
    region: p?.region ?? REGIONS[0],
    vapidKey: p?.vapidKey ?? "",
    apiUrl: p?.apiUrl ?? "",
    logo: p?.logo ?? null,
});
function Section({ title, hint, children, i }) {
    return (_jsxs("section", { className: "animate-rise rounded-2xl border border-border bg-surface p-4", style: { ["--i"]: i }, children: [_jsxs("div", { className: "mb-3 flex items-baseline justify-between gap-3", children: [_jsx("p", { className: "text-sm font-semibold", children: title }), hint && _jsx("p", { className: "text-[11px] text-muted", children: hint })] }), children] }));
}
function Field({ label, hint, error, children, className }) {
    return (_jsxs("div", { className: className, children: [_jsx(Label, { hint: error ? _jsx("span", { className: "text-rose-500", children: error }) : hint, children: label }), children] }));
}
/**
 * Add project ani Project Overview → Edit — ekach form. Logo, mahiti, status, type,
 * tarkha, manager / team (saddhyache Users madhun). Save → core `createProject` / `updateProject`.
 */
export function ProjectDetailsDrawer({ project, open, onClose, onSaved, }) {
    const editing = !!project;
    const [f, setF] = useState(fromProject(project));
    const [idTouched, setIdTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [teamQ, setTeamQ] = useState("");
    const { admins } = useAdmins(open);
    const active = useMemo(() => (admins ?? []).filter((a) => a.active), [admins]);
    useEffect(() => {
        if (!open)
            return;
        setF(fromProject(project));
        setIdTouched(false);
        setTeamQ("");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, project?.id]);
    const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
    const errors = {
        name: f.name.trim().length < 2 ? t("core.err.badProjectName") : null,
        id: !editing && !/^[a-z][a-z0-9-]{1,29}$/.test(f.id) ? t("core.err.badProjectId") : null,
        endDate: f.startDate && f.endDate && f.endDate < f.startDate ? t("core.err.endBeforeStart") : null,
    };
    const [touched, setTouched] = useState(false);
    const valid = !errors.name && !errors.id && !errors.endDate;
    const dirty = JSON.stringify(f) !== JSON.stringify(fromProject(project));
    const save = async () => {
        setTouched(true);
        if (!valid)
            return;
        setBusy(true);
        try {
            const body = {
                id: f.id,
                name: f.name.trim(),
                client: f.client.trim(),
                tagline: f.tagline.trim(),
                description: f.description.trim(),
                status: f.status,
                projectType: f.projectType,
                startDate: f.startDate || null,
                endDate: f.endDate || null,
                manager: f.manager || null,
                team: f.team,
                accent: f.accent,
                ...(project?.builtIn ? {} : { region: f.region }),
                ...(editing ? { vapidKey: f.vapidKey } : {}),
                ...(!editing || (!project?.builtIn && f.template !== templateOf(project)) ? { template: f.template } : {}),
                ...(f.template === "evermind" || project?.apiUrl ? { apiUrl: f.apiUrl.trim() } : {}),
                ...(f.logo !== (project?.logo ?? null) ? { logo: f.logo } : {}),
            };
            await callCore(editing ? "updateProject" : "createProject", body);
            toast.success(editing ? t("projects.toast.saved", { name: body.name }) : t("projects.toast.created", { name: body.name }));
            onSaved?.(f.id, !editing);
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const remove = async () => {
        if (!project)
            return;
        setBusy(true);
        try {
            await callCore("removeProject", { id: project.id });
            toast.success(t("projects.toast.removed", { name: project.name }));
            setRemoving(false);
            onSaved?.(project.id, false);
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const preview = { ...(project ?? {}), id: f.id || "new", name: f.name || "P", accent: f.accent };
    const shown = touched ? errors : { name: null, id: null, endDate: errors.endDate };
    const teamList = active.filter((a) => !teamQ || a.name.toLowerCase().includes(teamQ.toLowerCase()) || a.email.includes(teamQ.toLowerCase()));
    return (_jsxs(_Fragment, { children: [_jsxs(Drawer, { open: open, onClose: busy ? () => { } : onClose, width: "max-w-2xl", title: editing ? t("projects.editTitle", { name: project.name }) : t("projects.add"), subtitle: editing ? (project.builtIn ? t("projects.builtInHint") : f.id) : t("projects.addHint"), children: [_jsxs("div", { className: "space-y-4 pb-24", children: [_jsx(Section, { title: t("projects.logo.title"), i: 0, children: _jsx(LogoPicker, { project: preview, value: f.logo, original: project?.logo ?? null, onChange: (v) => set("logo", v), disabled: busy }) }), _jsx(Section, { title: t("projects.section.basic"), i: 1, children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: t("projects.field.name"), error: shown.name, children: _jsx(Input, { autoFocus: !editing, value: f.name, maxLength: 40, placeholder: t("projects.field.namePlaceholder"), onChange: (e) => {
                                                    set("name", e.target.value);
                                                    if (!editing && !idTouched)
                                                        set("id", slug(e.target.value));
                                                } }) }), _jsx(Field, { label: t("projects.field.id"), hint: editing ? t("projects.field.idLocked") : t("projects.field.idHint"), error: shown.id, children: _jsx(Input, { className: "font-mono", value: f.id, disabled: editing, maxLength: 30, placeholder: "vijaydhara", onChange: (e) => {
                                                    setIdTouched(true);
                                                    set("id", slug(e.target.value));
                                                } }) }), _jsx(Field, { label: t("projects.field.client"), hint: t("word.optional"), children: _jsx(Input, { value: f.client, maxLength: 80, placeholder: t("projects.field.clientPlaceholder"), onChange: (e) => set("client", e.target.value) }) }), _jsx(Field, { label: t("projects.field.tagline"), hint: t("word.optional"), children: _jsx(Input, { value: f.tagline, maxLength: 80, placeholder: t("projects.field.taglinePlaceholder"), onChange: (e) => set("tagline", e.target.value) }) }), _jsx(Field, { label: t("projects.field.description"), hint: `${f.description.length}/2000`, className: "sm:col-span-2", children: _jsx(Textarea, { className: "min-h-24", value: f.description, maxLength: 2000, placeholder: t("projects.field.descriptionPlaceholder"), onChange: (e) => set("description", e.target.value) }) })] }) }), _jsx(Section, { title: t("projects.section.details"), i: 2, children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: t("projects.field.status"), children: _jsx(Select, { value: f.status, onChange: (e) => set("status", e.target.value), children: PROJECT_STATUSES.map((s) => (_jsx("option", { value: s, children: projectStatusLabel(s) }, s))) }) }), _jsx(Field, { label: t("projects.field.type"), children: _jsx(Select, { value: f.projectType, onChange: (e) => set("projectType", e.target.value), children: PROJECT_TYPES.map((s) => (_jsx("option", { value: s, children: projectTypeLabel(s) }, s))) }) }), _jsx(Field, { label: t("projects.field.template"), hint: editing ? t(project?.builtIn ? "projects.field.idLocked" : "projects.field.templateChange") : t("projects.field.templateHint"), className: "sm:col-span-2", children: _jsx(Select, { value: f.template, disabled: !!project?.builtIn, onChange: (e) => set("template", e.target.value), children: PROJECT_TEMPLATES.map((s) => (_jsx("option", { value: s, children: t(`projects.template.${s}`) }, s))) }) }), f.template === "evermind" && (_jsx(Field, { label: t("projects.field.apiUrl"), hint: t("projects.field.apiUrlHint"), className: "sm:col-span-2", children: _jsx(Input, { className: "font-mono text-xs", value: f.apiUrl, placeholder: "https://evermind.multisarv.com", onChange: (e) => set("apiUrl", e.target.value) }) })), _jsx(Field, { label: t("projects.field.start"), hint: t("word.optional"), children: _jsx(Input, { type: "date", value: f.startDate, onChange: (e) => set("startDate", e.target.value) }) }), _jsx(Field, { label: t("projects.field.end"), hint: t("word.optional"), error: shown.endDate, children: _jsx(Input, { type: "date", value: f.endDate, min: f.startDate || undefined, onChange: (e) => set("endDate", e.target.value) }) })] }) }), _jsxs(Section, { title: t("projects.section.team"), hint: t("projects.teamHint"), i: 3, children: [_jsx(Field, { label: t("projects.field.manager"), className: "mb-4", children: _jsxs(Select, { value: f.manager, onChange: (e) => set("manager", e.target.value), disabled: !admins, children: [_jsx("option", { value: "", children: t("projects.noManager") }), active.map((a) => (_jsxs("option", { value: a.uid, children: [a.name, " \u00B7 ", a.email] }, a.uid)))] }) }), _jsx(Label, { hint: t("projects.teamCount", { n: f.team.length }), children: t("projects.field.team") }), _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("access.admins.search"), value: teamQ, onChange: (e) => setTeamQ(e.target.value) }), _jsxs("ul", { className: "mt-2 max-h-56 space-y-0.5 overflow-y-auto rounded-xl border border-border p-1", children: [teamList.length === 0 && _jsx("li", { className: "px-3 py-4 text-center text-xs text-muted", children: t("access.admins.empty") }), teamList.map((a) => {
                                                const on = f.team.includes(a.uid);
                                                return (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => set("team", on ? f.team.filter((x) => x !== a.uid) : [...f.team, a.uid]), className: cn("flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left transition", on ? "bg-accent/10" : "hover:bg-surface-2"), children: [_jsx("span", { className: cn("flex size-4 shrink-0 items-center justify-center rounded border transition", on ? "border-accent bg-accent text-white" : "border-border"), children: on && _jsx(Check, { className: "size-3" }) }), _jsx(Avatar, { name: a.name, seed: a.uid, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm", children: a.name }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: a.email })] }), f.manager === a.uid && _jsx(Badge, { tone: "violet", children: t("projects.field.manager") })] }) }, a.uid));
                                            })] })] }), _jsx(Section, { title: t("projects.section.appearance"), i: 4, children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsx(Field, { label: t("projects.field.color"), children: _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [COLORS.map((c) => (_jsx("button", { type: "button", onClick: () => set("accent", c), className: cn("size-7 rounded-full ring-offset-2 ring-offset-surface transition", f.accent === c ? "ring-2 ring-text" : "hover:scale-110"), style: { background: c }, "aria-label": c }, c))), _jsx("input", { type: "color", value: f.accent, onChange: (e) => set("accent", e.target.value), className: "size-7 cursor-pointer rounded-full border border-border bg-transparent" })] }) }), !project?.builtIn && (_jsx(Field, { label: t("projects.field.region"), children: _jsx(Select, { value: f.region, onChange: (e) => set("region", e.target.value), children: REGIONS.map((r) => (_jsx("option", { value: r, children: r }, r))) }) })), editing && (_jsx(Field, { label: t("projects.field.vapid"), hint: t("word.optional"), className: "sm:col-span-2", children: _jsx(Input, { className: "font-mono text-xs", value: f.vapidKey, onChange: (e) => set("vapidKey", e.target.value), placeholder: "BEyf\u2026" }) }))] }) })] }), _jsxs("div", { className: "absolute inset-x-0 bottom-0 flex items-center justify-end gap-2 border-t border-border bg-surface/90 px-5 py-3 backdrop-blur", children: [editing && !project.builtIn && (_jsx(Button, { variant: "ghost", className: "mr-auto text-rose-500", icon: _jsx(Trash2, { className: "size-4" }), onClick: () => setRemoving(true), disabled: busy, children: t("projects.remove") })), _jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: editing && !dirty, onClick: save, icon: _jsx(Check, { className: "size-4" }), children: editing ? t("projects.saveChanges") : t("projects.add") })] })] }), _jsx(ConfirmDialog, { open: removing, onClose: () => setRemoving(false), onConfirm: remove, tone: "danger", loading: busy, title: t("projects.removeTitle", { name: project?.name ?? "" }), description: t("projects.removeDesc"), confirmLabel: t("projects.remove") })] }));
}
