import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowLeft, Lock, RefreshCw, Settings2 } from "lucide-react";
import { Fragment } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { Backdrop } from "@/components/layout/Backdrop";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { Button, Card, EmptyState } from "@/components/ui/primitives";
import { projectBase, templateOf } from "@/config/projects";
import { useProjects } from "@/context/projects";
import { useProjectAuth } from "@/context/auth";
import { ProjectContext } from "@/context/project";
import { t } from "@/i18n";
import { EverMindShell } from "./evermind/EverMindShell";
import { GarageShell } from "./garage/GarageShell";
import { SocietyShell } from "./society/SocietyShell";
const Code = ({ children }) => _jsx("code", { className: "rounded bg-surface-2 px-1", children: children });
/** Translated vakyat `{name}` jagi code snippet (JSX) bhara. */
const fill = (text, nodes) => text.split(/\{(\w+)\}/).map((part, i) => _jsx(Fragment, { children: i % 2 ? nodes[part] : part }, i));
const back = (_jsx(Link, { to: "/projects", children: _jsx(Button, { size: "sm", icon: _jsx(ArrowLeft, { className: "size-3.5" }), children: t("shell.allProjects") }) }));
/**
 * `/p/:projectId/*` (NOAI sarkhe), `/s/:projectId/*` (SocietySarv sarkhe), `/e/:projectId/*` (EverMind sarkhe) ani
 * `/g/:projectId/*` (Garage Guru sarkhe) — core access
 * tapasun project madhe silent login, mag tya template cha shell.
 */
export function ProjectGate({ template = "marketplace" }) {
    const { projectId } = useParams();
    const project = useProjects().find((p) => p.id === projectId);
    const auth = useProjectAuth(project);
    if (!project)
        return _jsx(Navigate, { to: "/", replace: true });
    // Juna / chukicha link (`/p/societysarv/...`) → project chya template cha URL.
    if (templateOf(project) !== template)
        return _jsx(Navigate, { to: projectBase(project), replace: true });
    switch (auth.status) {
        case "unconfigured":
            return (_jsx(Centered, { project: project, children: _jsx(EmptyState, { icon: _jsx(Settings2, { className: "size-5" }), title: t("gate.unconfigured", { name: project.name }), description: fill(t("gate.unconfiguredDesc"), {
                        env: _jsx(Code, { children: ".env.local" }),
                        key: _jsxs(Code, { children: ["VITE_", project.id.toUpperCase(), "_API_KEY"] }),
                    }), action: back }) }));
        case "loading":
            return _jsx(Connecting, { project: project });
        case "noAccess":
            return (_jsx(Centered, { project: project, children: _jsx(EmptyState, { icon: _jsx(Lock, { className: "size-5 text-rose-500" }), title: t("gate.accessDenied"), description: t("access.gate.noAccess", { name: project.name }), action: back }) }));
        case "error":
            return (_jsx(Centered, { project: project, children: _jsx(EmptyState, { icon: _jsx(RefreshCw, { className: "size-5 text-amber-500" }), title: t("access.gate.failed", { name: project.name }), description: auth.message, action: _jsxs("div", { className: "flex gap-2", children: [back, _jsx(Button, { size: "sm", variant: "primary", icon: _jsx(RefreshCw, { className: "size-3.5" }), onClick: auth.retry, children: t("act.retry") })] }) }) }));
        case "admin":
            return (_jsx(ProjectContext.Provider, { value: { project, admin: auth.user, menus: auth.menus }, children: template === "society" ? (_jsx(SocietyShell, {}, project.id)) : template === "evermind" ? (_jsx(EverMindShell, {}, project.id)) : template === "garage" ? (_jsx(GarageShell, {}, project.id)) : (_jsx(AppShell, {})) }));
    }
}
/** Token gheun project madhe jatana — project mark bhovti pulse. */
function Connecting({ project }) {
    return (_jsxs("div", { className: "relative flex h-full items-center justify-center", style: { ["--accent"]: project.accent }, children: [_jsx(Backdrop, {}), _jsxs("div", { className: "animate-pop relative flex flex-col items-center text-center", children: [_jsxs("div", { className: "relative", children: [_jsx("span", { className: "animate-pulse-ring absolute inset-0 rounded-2xl bg-accent/40" }), _jsx("span", { className: "animate-pulse-ring absolute inset-0 rounded-2xl bg-accent/30", style: { animationDelay: "0.6s" } }), _jsx("div", { className: "relative", children: _jsx(ProjectMark, { project: project, size: "lg" }) })] }), _jsx("p", { className: "mt-6 text-sm font-semibold", children: t("access.gate.connecting", { name: project.name }) }), _jsx("p", { className: "mt-1 text-xs text-muted", children: t("access.gate.connectingHint") })] })] }));
}
function Centered({ project, children }) {
    return (_jsxs("div", { className: "relative flex min-h-full items-center justify-center p-4", style: { ["--accent"]: project.accent }, children: [_jsx(Backdrop, {}), _jsx(Card, { className: "animate-pop relative w-full max-w-md", children: children })] }));
}
