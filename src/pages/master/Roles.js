import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useRoles } from "@/api/core";
import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, EmptyState, Input, Label, Skeleton, Textarea } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";
import { useAdmins } from "./admins";
/** Settings → Roles: Core Users che roles banavne / badalne / kadhne. */
export function Roles() {
    const { roles, error } = useRoles();
    const { admins } = useAdmins();
    const [editing, setEditing] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [busy, setBusy] = useState(false);
    const usage = (id) => admins?.filter((a) => a.roleId === id).length ?? 0;
    const remove = async () => {
        if (!removing)
            return;
        setBusy(true);
        try {
            await callCore("deleteRole", { id: removing.id });
            toast.success(t("roles.deleted"));
            setRemoving(null);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.roles"), description: t("roles.subtitle"), actions: _jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setEditing("new"), children: t("roles.add") }) }), error ? (_jsx(Card, { children: _jsx(EmptyState, { title: t("err.generic"), description: error }) })) : !roles ? (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3", children: [0, 1, 2].map((i) => (_jsx(Skeleton, { className: "h-24 rounded-2xl" }, i))) })) : roles.length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Tag, { className: "size-5" }), title: t("roles.empty"), description: t("roles.emptyHint"), action: _jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setEditing("new"), children: t("roles.add") }) }) })) : (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3", children: roles.map((r, i) => (_jsxs(Card, { className: "animate-rise flex items-start gap-3 p-4", style: rise(i), children: [_jsx("span", { className: "flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent", children: _jsx(Tag, { className: "size-4" }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("p", { className: "truncate text-sm font-semibold", children: r.name }), _jsx(Badge, { tone: "neutral", children: t("roles.users", { n: usage(r.id) }) })] }), r.description && _jsx("p", { className: "mt-1 line-clamp-2 text-xs text-muted", children: r.description })] }), _jsxs("div", { className: "flex shrink-0 items-center", children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("roles.edit"), onClick: () => setEditing(r), children: _jsx(Pencil, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8 text-rose-500 hover:text-rose-600", title: t("access.admins.delete"), disabled: usage(r.id) > 0, onClick: () => setRemoving(r), children: _jsx(Trash2, { className: "size-4" }) })] })] }, r.id))) })), _jsx(RoleEditor, { target: editing, onClose: () => setEditing(null) }), _jsx(ConfirmDialog, { open: !!removing, onClose: () => setRemoving(null), onConfirm: remove, tone: "danger", loading: busy, title: t("roles.deleteTitle", { name: removing?.name ?? "" }), description: t("roles.deleteDesc"), confirmLabel: t("access.admins.delete") })] }));
}
function RoleEditor({ target, onClose }) {
    const existing = target && target !== "new" ? target : null;
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (!target)
            return;
        setName(existing?.name ?? "");
        setDescription(existing?.description ?? "");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [target]);
    const save = async () => {
        setSaving(true);
        try {
            await callCore("saveRole", { id: existing?.id, name, description });
            toast.success(t("roles.saved"));
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSaving(false);
        }
    };
    return (_jsx(Modal, { open: !!target, onClose: saving ? () => { } : onClose, title: existing ? t("roles.edit") : t("roles.add"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: saving, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: saving, disabled: name.trim().length < 2, onClick: save, children: t("act.save") })] }), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx(Label, { children: t("roles.name") }), _jsx(Input, { autoFocus: true, value: name, maxLength: 40, onChange: (e) => setName(e.target.value), placeholder: "Support" })] }), _jsxs("div", { children: [_jsx(Label, { children: t("roles.description") }), _jsx(Textarea, { value: description, maxLength: 200, onChange: (e) => setDescription(e.target.value) })] })] }) }));
}
