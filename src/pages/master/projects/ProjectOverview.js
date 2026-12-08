import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowRight, CalendarDays, Check, ChevronRight, Copy, Crown, FileText, ImagePlus, Info, Pencil, Plug, ShieldCheck, Users as UsersIcon, } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { rise } from "@/components/ui/motion";
import { Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, KV } from "@/components/ui/primitives";
import { projectBase, templateOf } from "@/config/projects";
import { useProjects } from "@/context/projects";
import { isSuper, projectMenus, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { date, dateTime } from "@/lib/format";
import { callCore, errorMessage } from "@/lib/firebase";
import { copyText } from "@/lib/utils";
import { LogoPicker } from "./LogoPicker";
import { ConnectDrawer } from "./ProjectForms";
import { ProjectDetailsDrawer } from "./ProjectDetailsDrawer";
import { projectTypeLabel, ProjectStatusBadge } from "./meta";
const STRUCTURE_LABEL = {
    marketplace: "projects.typeMarketplace",
    society: "projects.typeSociety",
    evermind: "projects.typeEvermind",
    garage: "projects.typeGarage",
};
const DAY = 86_400_000;
const parse = (d) => (d ? new Date(`${d}T00:00:00`) : null);
/** Start → End madhe kiti gele — progress bar ani "X divas baki". */
function Timeline({ project }) {
    const start = parse(project.startDate);
    const end = parse(project.endDate);
    if (!start && !end)
        return _jsx("p", { className: "text-sm text-muted", children: t("projects.overview.noDates") });
    const now = Date.now();
    const pct = start && end ? Math.min(100, Math.max(0, ((now - +start) / Math.max(DAY, +end - +start)) * 100)) : null;
    const left = end ? Math.ceil((+end - now) / DAY) : null;
    return (_jsxs("div", { children: [_jsxs("div", { className: "flex items-center justify-between gap-3 text-sm", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[11px] text-muted", children: t("projects.field.start") }), _jsx("p", { className: "font-medium", children: start ? date(start) : "—" })] }), _jsx(ArrowRight, { className: "size-4 text-muted" }), _jsxs("div", { className: "text-right", children: [_jsx("p", { className: "text-[11px] text-muted", children: t("projects.field.end") }), _jsx("p", { className: "font-medium", children: end ? date(end) : "—" })] })] }), pct !== null && (_jsxs("div", { className: "mt-4", children: [_jsx("div", { className: "h-2 overflow-hidden rounded-full bg-surface-2", children: _jsx("div", { className: "h-full rounded-full bg-accent transition-all duration-700", style: { width: `${pct}%` } }) }), _jsx("p", { className: "mt-1.5 text-[11px] text-muted", children: left !== null && left >= 0
                            ? t("projects.overview.daysLeft", { n: left, pct: Math.round(pct) })
                            : t("projects.overview.overdue", { n: Math.abs(left ?? 0) }) })] }))] }));
}
function Person({ p, badge }) {
    return (_jsxs("div", { className: "flex items-center gap-3 rounded-xl px-2 py-1.5", children: [_jsx(Avatar, { name: p.name, seed: p.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-medium", children: p.name }), _jsx("p", { className: "truncate text-[11px] text-muted", children: p.email })] }), badge] }));
}
/** Fakt logo badalnyasathi chhota modal — preview, Save, loading. */
function LogoModal({ project, open, onClose }) {
    const [logo, setLogo] = useState(project.logo ?? null);
    const [busy, setBusy] = useState(false);
    const changed = logo !== (project.logo ?? null);
    const save = async () => {
        setBusy(true);
        try {
            await callCore("updateProject", { id: project.id, logo });
            toast.success(logo ? t("projects.logo.saved") : t("projects.logo.removed"));
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: busy ? () => { } : onClose, title: t("projects.logo.title"), description: project.name, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !changed, onClick: save, icon: _jsx(Check, { className: "size-4" }), children: t("projects.saveChanges") })] }), children: _jsx(LogoPicker, { project: project, value: logo, original: project.logo ?? null, onChange: setLogo, disabled: busy }) }));
}
/** Projects → Project Overview: sagli mahiti, logo, team; super admin la Edit. */
export function ProjectOverview() {
    const { projectId } = useParams();
    const me = useAdmin();
    const sup = isSuper(me);
    const project = useProjects().find((p) => p.id === projectId);
    const [editing, setEditing] = useState(false);
    const [logoOpen, setLogoOpen] = useState(false);
    const [connecting, setConnecting] = useState(false);
    // Access nasel kinva project nahi (kadhla) — Projects var parat.
    if (!project || (!sup && !projectMenus(me, project.id)))
        return _jsx(Navigate, { to: "/projects", replace: true });
    const connected = !!project.firebase;
    const team = project.team ?? [];
    const people = new Set([...(project.manager ? [project.manager.uid] : []), ...team.map((m) => m.uid)]).size;
    return (_jsxs("div", { style: { ["--accent"]: project.accent }, children: [_jsxs("nav", { className: "mb-4 flex items-center gap-1.5 text-xs text-muted", children: [_jsx(Link, { to: "/projects", className: "hover:text-text", children: t("master.nav.projects") }), _jsx(ChevronRight, { className: "size-3.5" }), _jsx("span", { className: "text-text", children: project.name })] }), _jsxs(Card, { className: "animate-rise relative mb-4 overflow-hidden", children: [_jsx("div", { className: "pointer-events-none absolute -top-28 -right-20 size-72 rounded-full bg-accent/15 blur-3xl" }), _jsxs("div", { className: "relative flex flex-col gap-5 p-5 sm:flex-row sm:items-center", children: [_jsxs("div", { className: "group relative self-start", children: [_jsx(ProjectMark, { project: project, size: "xl" }), sup && (_jsx("button", { type: "button", onClick: () => setLogoOpen(true), title: t("projects.logo.change"), className: "absolute -right-2 -bottom-2 flex size-7 items-center justify-center rounded-full border border-border bg-surface text-muted shadow-card transition hover:text-accent", children: _jsx(ImagePlus, { className: "size-3.5" }) }))] }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("h1", { className: "truncate text-2xl font-semibold tracking-tight", children: project.name }), _jsx(ProjectStatusBadge, { status: project.status }), project.builtIn && _jsx(Badge, { tone: "violet", children: t("projects.builtIn") })] }), _jsxs("div", { className: "mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted", children: [_jsxs("button", { type: "button", className: "inline-flex items-center gap-1 font-mono text-xs hover:text-accent", onClick: async () => (await copyText(project.id)) && toast.success(t("act.copied")), children: [project.id, " ", _jsx(Copy, { className: "size-3" })] }), project.client && (_jsxs("span", { className: "inline-flex items-center gap-1", title: t("projects.field.client"), children: [_jsx(Info, { className: "size-3.5" }), " ", project.client] })), project.projectType && _jsx("span", { children: projectTypeLabel(project.projectType) })] }), project.tagline && _jsx("p", { className: "mt-1 text-sm text-muted", children: project.tagline })] }), _jsxs("div", { className: "flex flex-wrap gap-2", children: [sup && (_jsx(Button, { variant: "primary", icon: _jsx(Pencil, { className: "size-3.5" }), onClick: () => setEditing(true), children: t("tickets.edit") })), connected ? (_jsx(Link, { to: projectBase(project), children: _jsx(Button, { icon: _jsx(ArrowRight, { className: "size-3.5" }), children: t("home.openPanel") }) })) : (sup &&
                                        !project.builtIn && (_jsx(Button, { icon: _jsx(Plug, { className: "size-3.5" }), onClick: () => setConnecting(true), children: t("projects.connect.cta") })))] })] })] }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[1fr_340px]", children: [_jsxs("div", { className: "space-y-4", children: [_jsxs(Card, { className: "animate-rise", style: rise(1), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(FileText, { className: "size-4" }), " ", t("projects.field.description")] }) }), _jsx("div", { className: "px-5 pb-5", children: project.description ? (_jsx("p", { className: "text-sm leading-relaxed whitespace-pre-wrap", children: project.description })) : (_jsxs("p", { className: "text-sm text-muted", children: [t("projects.overview.noDescription"), " ", sup && (_jsx("button", { type: "button", className: "text-accent hover:underline", onClick: () => setEditing(true), children: t("projects.overview.addNow") }))] })) })] }), _jsxs(Card, { className: "animate-rise", style: rise(2), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(CalendarDays, { className: "size-4" }), " ", t("projects.overview.timeline")] }) }), _jsx("div", { className: "px-5 pb-5", children: _jsx(Timeline, { project: project }) })] }), _jsxs(Card, { className: "animate-rise", style: rise(3), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(UsersIcon, { className: "size-4" }), " ", t("projects.section.team")] }), subtitle: t("projects.teamCount", { n: people }) }), _jsx("div", { className: "px-3 pb-4", children: project.manager || team.length ? (_jsxs("div", { className: "grid gap-x-4 sm:grid-cols-2", children: [project.manager && (_jsx(Person, { p: project.manager, badge: _jsxs(Badge, { tone: "violet", children: [_jsx(Crown, { className: "size-3" }), " ", t("projects.field.manager")] }) })), team
                                                    .filter((m) => m.uid !== project.manager?.uid)
                                                    .map((m) => (_jsx(Person, { p: m }, m.uid)))] })) : (_jsx(EmptyState, { className: "py-8", icon: _jsx(UsersIcon, { className: "size-5" }), title: t("projects.overview.noTeam") })) })] })] }), _jsxs("div", { className: "space-y-4 lg:sticky lg:top-20", children: [_jsx(Card, { className: "animate-rise p-5", style: rise(2), children: _jsxs("div", { className: "divide-y divide-border", children: [_jsx(KV, { label: t("projects.field.id"), children: _jsx("span", { className: "font-mono", children: project.id }) }), _jsx(KV, { label: t("projects.field.client"), children: project.client || "—" }), _jsx(KV, { label: t("projects.field.status"), children: project.status ? _jsx(ProjectStatusBadge, { status: project.status }) : "—" }), _jsx(KV, { label: t("projects.field.type"), children: project.projectType ? projectTypeLabel(project.projectType) : "—" }), _jsx(KV, { label: t("projects.field.manager"), children: project.manager?.name ?? "—" }), _jsx(KV, { label: t("projects.overview.created"), children: project.createdAt ? dateTime(project.createdAt) : "—" }), _jsx(KV, { label: t("projects.overview.updated"), children: project.updatedAt ? dateTime(project.updatedAt) : "—" }), project.createdBy && _jsx(KV, { label: t("projects.overview.createdBy"), children: project.createdBy.name })] }) }), _jsxs(Card, { className: "animate-rise p-5", style: rise(3), children: [_jsxs("p", { className: "mb-2 inline-flex items-center gap-2 text-sm font-semibold", children: [_jsx(ShieldCheck, { className: "size-4" }), " ", t("projects.overview.connection")] }), _jsxs("div", { className: "divide-y divide-border", children: [_jsx(KV, { label: t("projects.overview.firebase"), children: connected ? _jsx("span", { className: "font-mono text-xs", children: project.firebase.projectId }) : _jsx(Badge, { tone: "amber", children: t("projects.notConnected") }) }), _jsx(KV, { label: t("projects.field.region"), children: project.region }), _jsx(KV, { label: t("projects.overview.structure"), children: t(STRUCTURE_LABEL[templateOf(project)]) }), project.apiUrl && (_jsx(KV, { label: t("projects.field.apiUrl"), children: _jsx("span", { className: "font-mono text-xs", children: project.apiUrl.replace(/^https?:\/\//, "") }) })), _jsx(KV, { label: t("projects.overview.push"), children: project.vapidKey ? t("word.yes") : t("word.no") })] })] })] })] }), sup && (_jsxs(_Fragment, { children: [_jsx(ProjectDetailsDrawer, { project: project, open: editing, onClose: () => setEditing(false) }), logoOpen && _jsx(LogoModal, { project: project, open: true, onClose: () => setLogoOpen(false) }), _jsx(ConnectDrawer, { project: connecting ? project : null, onClose: () => setConnecting(false) })] }))] }));
}
