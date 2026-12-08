import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Save } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useCategories, useUpdateUser } from "@/hooks/queries";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { Modal } from "./ui/overlay";
import { Button, Input, Label } from "./ui/primitives";
import { roleLabel } from "./ui/status";
const EDITABLE_ROLES = ["customer", "worker", "business"];
const fromUser = (u) => ({
    name: u.name === "Unnamed" ? "" : u.name,
    email: u.email ?? "",
    businessName: u.businessName ?? "",
    upiId: u.upiId ?? "",
    city: u.location?.city ?? "",
    skills: u.skills,
    roles: u.availableRoles.filter((r) => r !== "admin"),
});
/** Admin ne user chi mahiti badalne — fakt badallele fields server la jatat. */
export function UserEditModal({ user, open, onClose }) {
    const [form, setForm] = useState(() => fromUser(user));
    const update = useUpdateUser();
    const { data: categories } = useCategories();
    useEffect(() => {
        if (open)
            setForm(fromUser(user));
    }, [open, user]);
    // Skill chips = category names (app madhe hich value save hote).
    const skillOptions = useMemo(() => {
        const names = (categories ?? []).filter((c) => !c.parentId).map((c) => c.name);
        return [...new Set([...names, ...form.skills])];
    }, [categories, form.skills]);
    const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
    const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
    const changes = useMemo(() => {
        const before = fromUser(user);
        const c = {};
        if (form.name.trim() !== before.name)
            c.name = form.name.trim();
        if (form.email.trim() !== before.email)
            c.email = form.email.trim();
        if (form.businessName.trim() !== before.businessName)
            c.businessName = form.businessName.trim();
        if (form.upiId.trim() !== before.upiId)
            c.upiId = form.upiId.trim();
        if (form.city.trim() !== before.city)
            c.city = form.city.trim();
        if ([...form.skills].sort().join("|") !== [...before.skills].sort().join("|"))
            c.skills = form.skills;
        if ([...form.roles].sort().join("|") !== [...before.roles].sort().join("|"))
            c.availableRoles = form.roles;
        return c;
    }, [form, user]);
    const dirty = Object.keys(changes).length > 0;
    const valid = form.name.trim().length >= 2 && form.roles.length > 0;
    const save = () => {
        if (!dirty)
            return toast.info(t("users.edit.noChanges"));
        update.mutate({ userId: user.id, changes }, { onSuccess: onClose });
    };
    return (_jsx(Modal, { open: open, onClose: update.isPending ? () => { } : onClose, size: "lg", title: t("users.edit.title"), description: t("users.edit.desc"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: update.isPending, children: t("act.cancel") }), _jsx(Button, { variant: "primary", icon: _jsx(Save, { className: "size-4" }), loading: update.isPending, disabled: !valid, onClick: save, children: t("users.edit.save") })] }), children: _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsxs("div", { children: [_jsxs(Label, { children: [t("users.field.name"), " *"] }), _jsx(Input, { value: form.name, maxLength: 80, onChange: (e) => set("name", e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("users.field.city") }), _jsx(Input, { value: form.city, maxLength: 60, placeholder: "Pune", onChange: (e) => set("city", e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("users.field.email") }), _jsx(Input, { type: "email", value: form.email, maxLength: 120, onChange: (e) => set("email", e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("users.field.upi") }), _jsx(Input, { value: form.upiId, maxLength: 120, placeholder: "name@bank", onChange: (e) => set("upiId", e.target.value) })] }), _jsxs("div", { className: "sm:col-span-2", children: [_jsx(Label, { children: t("users.field.business") }), _jsx(Input, { value: form.businessName, maxLength: 120, onChange: (e) => set("businessName", e.target.value) })] }), _jsxs("div", { className: "sm:col-span-2", children: [_jsxs(Label, { children: [t("users.edit.roles"), " *"] }), _jsx("div", { className: "flex flex-wrap gap-2", children: EDITABLE_ROLES.map((r) => (_jsx(Chip, { active: form.roles.includes(r), onClick: () => set("roles", toggle(form.roles, r)), children: roleLabel(r) }, r))) })] }), _jsxs("div", { className: "sm:col-span-2", children: [_jsx(Label, { hint: t("users.edit.skillsHint"), children: t("users.field.skills") }), _jsx("div", { className: "flex flex-wrap gap-2", children: skillOptions.map((s) => (_jsx(Chip, { active: form.skills.includes(s), onClick: () => set("skills", toggle(form.skills, s)), children: s }, s))) })] })] }) }));
}
function Chip({ active, onClick, children }) {
    return (_jsx("button", { type: "button", onClick: onClick, className: cn("rounded-full border px-3 py-1 text-xs font-medium transition", active ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:text-text"), children: children }));
}
