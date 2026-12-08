import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { History, IdCard, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { listResidents, listRoleHistory, listRoles, deleteRole, normaliseRoleMenus, ROLE_MENU_KEYS, saveRole, STAFF_ROLES, } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Label, Select, Skeleton, Toggle } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { dateTime } from "@/lib/format";
import { useSociety, useSocietyQuery, enumLabel } from "./state";
const screenLabel = (k) => t(`soc.screen.${k}`);
/** Built-in role kinva society role che naav (history / lists sathi). */
export const roleName = (role, custom) => (custom.trim() ? custom.trim() : enumLabel(role));
const blank = () => ({ id: "", name: "", description: "", baseRole: "MANAGER", menus: ["DASHBOARD", "ACCOUNTS", "MAINTENANCE", "COMMUNITY"], isActive: true });
function RoleEditor({ role, roles, onClose }) {
    const { project } = useProject();
    const { current } = useSociety();
    const residents = useSocietyQuery("residents", listResidents);
    const qc = useQueryClient();
    const [form, setForm] = useState(blank());
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (role)
            setForm(role.id ? role : blank());
    }, [role]);
    const name = form.name.trim();
    const clash = roles.some((r) => r.id !== form.id && r.name.trim().toLowerCase() === name.toLowerCase());
    const toggle = (k) => setForm((f) => ({ ...f, menus: f.menus.includes(k) ? f.menus.filter((m) => m !== k) : [...f.menus, k] }));
    const save = async () => {
        if (!current || !name || clash)
            return;
        setBusy(true);
        try {
            const holders = form.id ? (residents.data ?? []).filter((r) => r.customRoleId === form.id) : [];
            await saveRole(project, current.code, { ...form, menus: normaliseRoleMenus(form.menus) }, holders);
            toast.success(t("soc.roles.saved"));
            qc.invalidateQueries({ queryKey: [project.id, "soc", current.code] });
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: !!role, onClose: busy ? () => { } : onClose, title: form.id ? t("soc.roles.edit") : t("soc.roles.new"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !name || clash, onClick: save, children: t("act.save") })] }), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx(Label, { hint: clash ? _jsx("span", { className: "text-rose-600", children: t("soc.roles.nameClash") }) : undefined, children: t("soc.roles.name") }), _jsx(Input, { autoFocus: true, maxLength: 60, value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.roles.description") }), _jsx(Input, { maxLength: 200, value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.roles.base") }), _jsx(Select, { value: form.baseRole, onChange: (e) => setForm({ ...form, baseRole: e.target.value }), children: STAFF_ROLES.map((r) => (_jsx("option", { value: r, children: enumLabel(r) }, r))) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.roles.screens") }), _jsx("div", { className: "flex flex-wrap gap-2", children: ROLE_MENU_KEYS.map((k) => (_jsxs("label", { className: "flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm", children: [_jsx("input", { type: "checkbox", checked: form.menus.includes(k), onChange: () => toggle(k) }), screenLabel(k)] }, k))) }), _jsx("p", { className: "mt-2 text-xs text-muted", children: t("soc.roles.screensNote") })] }), form.id && (_jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("span", { className: "text-sm", children: t("soc.roles.active") }), _jsx(Toggle, { checked: form.isActive, onChange: (v) => setForm({ ...form, isActive: v }) })] }))] }) }));
}
export function SocietyRoles() {
    const { project, menus } = useProject();
    const { current } = useSociety();
    const qc = useQueryClient();
    const roles = useSocietyQuery("roles", listRoles);
    const residents = useSocietyQuery("residents", listResidents);
    const history = useSocietyQuery("role_history", listRoleHistory);
    const [editing, setEditing] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [busy, setBusy] = useState(false);
    const canEdit = allows(menus, "roles");
    const holders = (id) => (residents.data ?? []).filter((r) => r.customRoleId === id).length;
    const remove = async () => {
        if (!removing || !current)
            return;
        const held = holders(removing.id);
        if (held > 0) {
            toast.error(t("soc.roles.deleteBlocked", { n: held }));
            setRemoving(null);
            return;
        }
        setBusy(true);
        try {
            await deleteRole(project, current.code, removing.id);
            toast.success(t("soc.roles.deleted"));
            qc.invalidateQueries({ queryKey: [project.id, "soc", current.code] });
            setRemoving(null);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const columns = [
        { key: "when", header: t("soc.roles.col.when"), cell: (c) => _jsx("span", { className: "text-xs whitespace-nowrap", children: dateTime(c.at) }) },
        {
            key: "who",
            header: t("soc.col.name"),
            cell: (c) => (_jsxs("div", { children: [_jsx("p", { className: "font-medium", children: c.memberName || "—" }), _jsx("p", { className: "font-mono text-[11px] text-muted", children: c.flatNumber })] })),
        },
        {
            key: "change",
            header: t("soc.roles.col.change"),
            cell: (c) => (_jsxs("span", { className: "text-sm", children: [roleName(c.fromRole, c.fromCustomRoleName), " \u2192 ", _jsx("span", { className: "font-semibold", children: roleName(c.toRole, c.toCustomRoleName) })] })),
        },
        {
            key: "by",
            header: t("soc.roles.col.by"),
            hideSm: true,
            cell: (c) => (_jsxs("div", { className: "flex flex-wrap items-center gap-1.5 text-xs", children: [c.source === "core" && _jsx(Badge, { tone: "violet", children: t("soc.roles.fromCore") }), _jsx("span", { children: c.changedBy || "—" })] })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.roles"), description: t("soc.roles.desc"), actions: canEdit && (_jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setEditing(blank()), children: t("soc.roles.add") })) }), roles.error ? (_jsx(ErrorState, { error: roles.error, onRetry: roles.refetch })) : roles.isLoading ? (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3", children: [0, 1, 2].map((i) => (_jsx(Skeleton, { className: "h-28 rounded-2xl" }, i))) })) : (roles.data ?? []).length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(IdCard, { className: "size-5" }), title: t("soc.roles.empty") }) })) : (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3", children: (roles.data ?? []).map((r) => (_jsxs(Card, { className: "p-4", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-semibold", children: r.name }), _jsxs("p", { className: "text-xs text-muted", children: [t("soc.roles.base"), ": ", enumLabel(r.baseRole), " \u00B7 ", t("soc.roles.holders", { n: holders(r.id) })] })] }), _jsxs("div", { className: "flex shrink-0 items-center gap-1", children: [!r.isActive && _jsx(Badge, { tone: "red", children: t("soc.roles.retired") }), canEdit && (_jsxs(_Fragment, { children: [_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Pencil, { className: "size-3.5" }), onClick: () => setEditing(r), "aria-label": t("soc.roles.edit") }), _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Trash2, { className: "size-3.5" }), onClick: () => setRemoving(r), "aria-label": t("soc.roles.delete") })] }))] })] }), r.description && _jsx("p", { className: "mt-2 text-xs text-muted", children: r.description }), _jsx("div", { className: "mt-3 flex flex-wrap gap-1", children: r.menus.map((m) => (_jsx(Badge, { tone: "cyan", children: screenLabel(m) }, m))) })] }, r.id))) })), _jsxs(Card, { className: "mt-6", children: [_jsx(CardHeader, { title: t("soc.roles.history"), action: _jsx(History, { className: "size-4 text-muted" }) }), _jsx("div", { className: "px-2 pb-2", children: history.error ? (_jsx(ErrorState, { error: history.error, onRetry: history.refetch })) : (_jsx(DataTable, { columns: columns, rows: history.data ?? [], rowKey: (c) => c.id, loading: history.isLoading, empty: _jsx(EmptyState, { icon: _jsx(History, { className: "size-5" }), title: t("soc.roles.historyEmpty") }) })) })] }), _jsx(RoleEditor, { role: editing, roles: roles.data ?? [], onClose: () => setEditing(null) }), _jsx(ConfirmDialog, { open: !!removing, onClose: () => setRemoving(null), onConfirm: remove, loading: busy, tone: "danger", title: t("soc.roles.deleteTitle"), description: removing?.name, confirmLabel: t("soc.roles.delete") })] }));
}
