import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { sendPasswordResetEmail } from "firebase/auth";
import { Activity, Check, Copy, Crown, KeyRound, Layers, Link2, LockKeyhole, Lock, Mail, Pencil, Search, ShieldCheck, Sparkles, Trash2, UserPlus, Users as UsersIcon, UserX, } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useRoles } from "@/api/core";
import { navFor } from "@/components/layout/nav";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { CountUp, rise } from "@/components/ui/motion";
import { PageHeader, StatCard } from "@/components/ui/data";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Card, EmptyState, Input, Label, Segmented, Select, Skeleton, Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { useAdmin } from "@/context/session";
import { getLang, t } from "@/i18n";
import { ago, dateTime, num } from "@/lib/format";
import { callCore, core, errorMessage } from "@/lib/firebase";
import { cn, copyText } from "@/lib/utils";
import { useAdmins, useAudit } from "./admins";
/** Settings → Users: admins add / edit / disable / remove, ani activity. Access → Module Access. */
export function Users() {
    const me = useAdmin();
    const navigate = useNavigate();
    const projects = useProjects();
    const { admins, error } = useAdmins();
    const [tab, setTab] = useState("admins");
    const [filter, setFilter] = useState("all");
    const [q, setQ] = useState("");
    const [editing, setEditing] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [resetting, setResetting] = useState(null);
    const [busy, setBusy] = useState(null);
    const audit = useAudit(tab === "activity");
    const { roles } = useRoles();
    const list = useMemo(() => {
        const term = q.trim().toLowerCase();
        return (admins ?? []).filter((a) => (filter === "all" || (filter === "active" ? a.active : !a.active)) &&
            (!term || a.name.toLowerCase().includes(term) || a.email.includes(term)));
    }, [admins, filter, q]);
    const stats = {
        total: admins?.length ?? 0,
        active: admins?.filter((a) => a.active).length ?? 0,
        supers: admins?.filter((a) => a.role === "superAdmin").length ?? 0,
    };
    const setActive = async (a, active) => {
        setBusy(a.uid);
        try {
            await callCore("updateAdmin", { uid: a.uid, active });
            toast.success(active ? t("access.admins.enabled", { name: a.name }) : t("access.admins.disabled", { name: a.name }));
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    const remove = async () => {
        if (!removing)
            return;
        setBusy(removing.uid);
        try {
            await callCore("deleteAdmin", { uid: removing.uid });
            toast.success(t("access.admins.deleted", { name: removing.name }));
            setRemoving(null);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.users"), description: t("master.users.subtitle"), actions: _jsx(Button, { variant: "primary", icon: _jsx(UserPlus, { className: "size-4" }), onClick: () => setEditing("new"), children: t("access.admins.add") }) }), _jsxs("div", { className: "mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4", children: [_jsx(StatCard, { index: 0, label: t("access.stat.total"), icon: _jsx(UsersIcon, { className: "size-4" }), loading: !admins, value: _jsx(CountUp, { value: stats.total, format: num }) }), _jsx(StatCard, { index: 1, tone: "green", label: t("access.stat.active"), icon: _jsx(Check, { className: "size-4" }), loading: !admins, value: _jsx(CountUp, { value: stats.active, format: num }) }), _jsx(StatCard, { index: 2, tone: "violet", label: t("access.stat.supers"), icon: _jsx(Crown, { className: "size-4" }), loading: !admins, value: _jsx(CountUp, { value: stats.supers, format: num }) }), _jsx(StatCard, { index: 3, tone: "blue", label: t("access.stat.projects"), icon: _jsx(Layers, { className: "size-4" }), value: _jsx(CountUp, { value: projects.length, format: num }) })] }), _jsxs("div", { className: "mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between", children: [_jsx(Segmented, { value: tab, onChange: setTab, options: [
                            { value: "admins", label: t("access.admins.tab"), count: stats.total },
                            { value: "activity", label: t("access.activity.tab") },
                        ] }), tab === "admins" && (_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(Segmented, { value: filter, onChange: setFilter, options: [
                                    { value: "all", label: t("access.filter.all") },
                                    { value: "active", label: t("access.filter.active") },
                                    { value: "disabled", label: t("access.filter.disabled") },
                                ] }), _jsx("div", { className: "w-full sm:w-56", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("access.admins.search"), value: q, onChange: (e) => setQ(e.target.value) }) })] }))] }), tab === "activity" ? (_jsx(ActivityList, { rows: audit })) : error ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Lock, { className: "size-5" }), title: t("err.generic"), description: error }) })) : !admins ? (_jsx("div", { className: "space-y-3", children: [0, 1, 2].map((i) => (_jsx(Skeleton, { className: "h-20 rounded-2xl" }, i))) })) : list.length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(UsersIcon, { className: "size-5" }), title: t("access.admins.empty") }) })) : (_jsx("div", { className: "space-y-3", children: list.map((a, i) => (_jsx(AdminRow, { admin: a, roleName: roles?.find((r) => r.id === a.roleId)?.name, index: i, self: a.uid === me.uid, busy: busy === a.uid, onEdit: () => setEditing(a), onAccess: () => navigate(`/settings/access?admin=${a.uid}`), onToggle: (v) => setActive(a, v), onDelete: () => setRemoving(a), onReset: () => setResetting(a) }, a.uid))) })), _jsx(ResetPasswordDialog, { target: resetting, onClose: () => setResetting(null) }), _jsx(AdminEditor, { target: editing, onClose: () => setEditing(null), self: me.uid, roles: roles }), _jsx(ConfirmDialog, { open: !!removing, onClose: () => setRemoving(null), onConfirm: remove, tone: "danger", loading: !!removing && busy === removing.uid, title: t("access.admins.deleteTitle", { name: removing?.name ?? "" }), description: t("access.admins.deleteDesc"), confirmLabel: t("access.admins.delete") })] }));
}
function AdminRow({ admin: a, roleName, index, self, busy, onEdit, onAccess, onToggle, onDelete, onReset, }) {
    const all = useProjects();
    const projects = Object.entries(a.projects).filter(([, m]) => m.length);
    return (_jsxs(Card, { className: cn("group animate-rise flex flex-col gap-4 p-4 transition hover:border-accent/30 hover:shadow-pop sm:flex-row sm:items-center", !a.active && "opacity-60"), style: rise(index), children: [_jsxs("div", { className: "flex min-w-0 flex-1 items-center gap-3", children: [_jsxs("div", { className: "relative", children: [_jsx(Avatar, { name: a.name || a.email, seed: a.uid }), _jsx("span", { className: cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface", a.active ? "bg-emerald-500" : "bg-zinc-400") })] }), _jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("p", { className: "truncate text-sm font-semibold", children: a.name }), a.role === "superAdmin" ? (_jsxs(Badge, { tone: "violet", children: [_jsx(Crown, { className: "size-3" }), " ", t("access.role.superAdmin")] })) : (_jsx(Badge, { tone: "blue", children: t("access.role.admin") })), roleName && _jsx(Badge, { tone: "cyan", children: roleName }), self && _jsx(Badge, { tone: "accent", children: t("access.admins.you") })] }), _jsxs("p", { className: "truncate text-xs text-muted", children: [a.email, " \u00B7 ", t("access.admins.lastSeen", { time: ago(a.lastSeenAt) })] })] })] }), _jsx("div", { className: "flex flex-wrap items-center gap-1.5 sm:max-w-sm", children: a.role === "superAdmin" ? (_jsxs("span", { className: "inline-flex items-center gap-1.5 text-xs text-muted", children: [_jsx(Sparkles, { className: "size-3.5 text-violet-500" }), " ", t("access.admins.everything")] })) : projects.length === 0 ? (_jsx("span", { className: "text-xs text-muted", children: t("access.admins.noProjects") })) : (projects.map(([id, menus]) => {
                    const p = all.find((x) => x.id === id);
                    return (_jsxs("span", { className: "inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2/60 py-0.5 pr-2 pl-0.5 text-[11px]", children: [p && _jsx(ProjectMark, { project: p, size: "sm" }), _jsx("span", { className: "font-medium", children: p?.name ?? id }), _jsxs("span", { className: "text-muted tabular", children: [menus.length, "/", navFor(p).length] })] }, id));
                })) }), _jsxs("div", { className: "flex items-center gap-2 sm:justify-end", children: [_jsx(Toggle, { checked: a.active, disabled: self || busy, onChange: onToggle, size: "sm" }), _jsx(Button, { size: "sm", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: onAccess, children: t("master.nav.access") }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("reset.title"), "aria-label": t("reset.title"), disabled: !a.active, onClick: onReset, children: _jsx(LockKeyhole, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("master.users.edit"), onClick: onEdit, children: _jsx(Pencil, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8 text-rose-500 hover:text-rose-600", disabled: self, title: t("access.admins.delete"), onClick: onDelete, children: _jsx(Trash2, { className: "size-4" }) })] })] }));
}
const ACTION_ICON = { create: UserPlus, update: Pencil, delete: UserX, passwordReset: LockKeyhole };
/**
 * Super admin → password reset: reset email (Firebase Auth) pathavto ani
 * share karnyasathi link pan deto (admin / super admin donhi sathi).
 */
function ResetPasswordDialog({ target, onClose }) {
    const [busy, setBusy] = useState(null);
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (target)
            setResult(null);
    }, [target]);
    const run = async (mode) => {
        if (!target)
            return;
        setBusy(mode);
        try {
            const { email, link } = await callCore("adminResetPassword", { uid: target.uid });
            if (mode === "email") {
                const { auth } = core();
                auth.languageCode = getLang();
                await sendPasswordResetEmail(auth, email, { url: `${location.origin}${import.meta.env.BASE_URL}login` }).catch(() => sendPasswordResetEmail(auth, email));
                toast.success(t("reset.sent", { email }));
            }
            setResult({ link, emailed: mode === "email" });
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    return (_jsx(Modal, { open: !!target, onClose: busy ? () => { } : onClose, size: "md", title: t("reset.title"), description: target ? `${target.name} · ${target.email}` : undefined, footer: result ? (_jsx(Button, { variant: "primary", onClick: onClose, children: t("act.close") })) : (_jsxs(_Fragment, { children: [_jsx(Button, { icon: _jsx(Link2, { className: "size-3.5" }), loading: busy === "link", disabled: !!busy, onClick: () => run("link"), children: t("reset.linkOnly") }), _jsx(Button, { variant: "primary", icon: _jsx(Mail, { className: "size-3.5" }), loading: busy === "email", disabled: !!busy, onClick: () => run("email"), children: t("reset.sendEmail") })] })), children: result ? (_jsxs("div", { className: "animate-pop space-y-3", children: [result.emailed && _jsx("p", { className: "text-sm text-emerald-600 dark:text-emerald-400", children: t("reset.sent", { email: target?.email ?? "" }) }), _jsxs("div", { children: [_jsx(Label, { hint: t("reset.linkHint"), children: t("reset.link") }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Input, { readOnly: true, value: result.link, className: "font-mono text-xs", onFocus: (e) => e.currentTarget.select() }), _jsx(Button, { icon: _jsx(Copy, { className: "size-3.5" }), onClick: async () => {
                                        if (await copyText(result.link))
                                            toast.success(t("act.copied"));
                                    }, children: t("access.created.copy") })] })] })] })) : (_jsx("p", { className: "text-sm leading-relaxed text-muted", children: t("reset.desc") })) }));
}
function ActivityList({ rows }) {
    if (!rows)
        return _jsx(Skeleton, { className: "h-64 rounded-2xl" });
    if (rows.length === 0) {
        return (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Activity, { className: "size-5" }), title: t("access.activity.empty") }) }));
    }
    return (_jsx(Card, { className: "p-2", children: _jsx("ol", { children: rows.map((r, i) => {
                const Icon = ACTION_ICON[r.action] ?? Activity;
                return (_jsxs("li", { className: "animate-rise flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2/60", style: rise(i), children: [_jsx("span", { className: "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent", children: _jsx(Icon, { className: "size-3.5" }) }), _jsxs("div", { className: "min-w-0 flex-1 text-sm", children: [_jsxs("p", { children: [_jsx("span", { className: "font-medium", children: r.byEmail }), " ", _jsx("span", { className: "text-muted", children: t(`access.activity.${r.action}`) }), " ", _jsx("span", { className: "font-medium", children: r.targetEmail ?? "—" })] }), _jsx("p", { className: "text-[11px] text-muted", title: dateTime(r.at), children: ago(r.at) })] })] }, r.id));
            }) }) }));
}
const genPassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#$%";
    const bytes = crypto.getRandomValues(new Uint32Array(12));
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
};
/** Naav, email, password ani role. Project / menu access Module Access madhe. */
function AdminEditor({ target, onClose, self, roles, }) {
    const navigate = useNavigate();
    const isNew = target === "new";
    const existing = target && target !== "new" ? target : null;
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [role, setRole] = useState("admin");
    const [roleId, setRoleId] = useState("");
    const [saving, setSaving] = useState(false);
    const [created, setCreated] = useState(null);
    useEffect(() => {
        if (!target)
            return;
        setName(existing?.name ?? "");
        setEmail(existing?.email ?? "");
        setPassword(isNew ? genPassword() : "");
        setRole(existing?.role ?? "admin");
        setRoleId(existing?.roleId ?? "");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target]);
    const save = async () => {
        setSaving(true);
        try {
            if (isNew) {
                const { uid } = await callCore("createAdmin", { name, email, password, role, roleId: roleId || null, projects: {} });
                setCreated({ uid, email: email.trim().toLowerCase(), password, role });
                toast.success(t("access.admins.created", { name }));
            }
            else if (existing) {
                await callCore("updateAdmin", { uid: existing.uid, name, role, roleId: roleId || null });
                toast.success(t("access.admins.saved", { name }));
            }
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSaving(false);
        }
    };
    const canSave = name.trim().length >= 2 && (!isNew || (/^\S+@\S+\.\S+$/.test(email) && password.length >= 8));
    return (_jsxs(_Fragment, { children: [_jsxs(Drawer, { open: !!target, onClose: saving ? () => { } : onClose, width: "max-w-xl", title: isNew ? t("access.admins.add") : t("master.users.editTitle", { name: existing?.name ?? "" }), subtitle: isNew ? t("access.editor.newHint") : existing?.email, children: [_jsxs("div", { className: "space-y-6 pb-20", children: [_jsxs("section", { className: "animate-rise grid gap-4 sm:grid-cols-2", children: [_jsxs("div", { children: [_jsx(Label, { children: t("access.editor.name") }), _jsx(Input, { autoFocus: true, value: name, onChange: (e) => setName(e.target.value), placeholder: "Rahul Patil", maxLength: 60 })] }), _jsxs("div", { children: [_jsx(Label, { children: t("access.login.email") }), _jsx(Input, { type: "email", icon: _jsx(Mail, { className: "size-4" }), value: email, disabled: !isNew, onChange: (e) => setEmail(e.target.value), placeholder: "admin@company.com" })] }), isNew && (_jsxs("div", { className: "sm:col-span-2", children: [_jsx(Label, { hint: t("access.editor.passwordHint"), children: t("access.editor.tempPassword") }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Input, { icon: _jsx(KeyRound, { className: "size-4" }), value: password, onChange: (e) => setPassword(e.target.value), className: "font-mono" }), _jsx(Button, { type: "button", onClick: () => setPassword(genPassword()), icon: _jsx(Sparkles, { className: "size-3.5" }), children: t("access.editor.generate") })] })] }))] }), _jsxs("section", { className: "animate-rise", style: rise(1), children: [_jsx(Label, { hint: _jsx(Link, { to: "/settings/roles", onClick: onClose, className: "text-accent hover:underline", children: t("roles.manage") }), children: t("access.editor.role") }), _jsxs(Select, { value: roleId, onChange: (e) => setRoleId(e.target.value), disabled: !roles, children: [_jsx("option", { value: "", children: t("roles.none") }), roles?.map((r) => (_jsx("option", { value: r.id, children: r.name }, r.id))), roleId && roles && !roles.some((r) => r.id === roleId) && _jsx("option", { value: roleId, children: "\u2014" })] }), roles?.length === 0 && _jsx("p", { className: "mt-1.5 text-[11px] text-muted", children: t("cn.noRoles") })] }), _jsxs("section", { className: "animate-rise", style: rise(2), children: [_jsx(Label, { children: t("access.editor.level") }), _jsx("div", { className: "grid gap-2 sm:grid-cols-2", children: ["admin", "superAdmin"].map((r) => {
                                            const lock = existing?.uid === self && r === "admin";
                                            return (_jsxs("button", { type: "button", disabled: lock, onClick: () => setRole(r), className: cn("flex items-start gap-3 rounded-xl border p-3 text-left transition disabled:opacity-50", role === r ? "border-accent bg-accent/5 ring-3 ring-[var(--ring)]" : "border-border hover:bg-surface-2"), children: [_jsx("span", { className: cn("flex size-8 shrink-0 items-center justify-center rounded-lg", r === "superAdmin" ? "bg-violet-500/10 text-violet-500" : "bg-sky-500/10 text-sky-500"), children: r === "superAdmin" ? _jsx(Crown, { className: "size-4" }) : _jsx(ShieldCheck, { className: "size-4" }) }), _jsxs("span", { children: [_jsx("span", { className: "block text-sm font-semibold", children: t(`access.role.${r}`) }), _jsx("span", { className: "block text-[11px] text-muted", children: t(`access.role.${r}Hint`) })] })] }, r));
                                        }) }), role === "admin" && _jsx("p", { className: "mt-3 text-[11px] text-muted", children: t("master.users.accessHint") })] })] }), _jsxs("div", { className: "absolute inset-x-0 bottom-0 flex justify-end gap-2 border-t border-border bg-surface/90 px-5 py-3 backdrop-blur", children: [_jsx(Button, { onClick: onClose, disabled: saving, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: saving, disabled: !canSave, onClick: save, icon: isNew ? _jsx(UserPlus, { className: "size-4" }) : _jsx(Check, { className: "size-4" }), children: isNew ? t("access.admins.add") : t("act.save") })] })] }), _jsx(Modal, { open: !!created, onClose: () => setCreated(null), size: "sm", title: t("access.created.title"), description: t("access.created.desc"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { icon: _jsx(Copy, { className: "size-3.5" }), onClick: async () => {
                                if (created && (await copyText(`${location.origin}${import.meta.env.BASE_URL}\n${created.email}\n${created.password}`))) {
                                    toast.success(t("act.copied"));
                                }
                            }, children: t("access.created.copy") }), created?.role === "admin" && (_jsx(Button, { variant: "primary", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: () => navigate(`/settings/access?admin=${created.uid}`), children: t("master.users.giveAccess") }))] }), children: created && (_jsxs("div", { className: "animate-pop space-y-2 rounded-xl border border-border bg-surface-2/60 p-4 font-mono text-sm", children: [_jsx("p", { className: "truncate", children: location.origin + import.meta.env.BASE_URL }), _jsx("p", { className: "truncate", children: created.email }), _jsx("p", { className: "truncate", children: created.password })] })) })] }));
}
