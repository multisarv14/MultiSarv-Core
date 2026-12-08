import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { BellRing, Send, Users as UsersIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useCoreNotices, useRoles } from "@/api/core";
import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Label, Segmented, Skeleton, Textarea } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { ago, dateTime } from "@/lib/format";
import { callCore, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { useAdmins } from "./admins";
/** Super Admin → Notifications: fakt Core Users na (master panel cha bell). */
export function Notifications() {
    const { admins } = useAdmins();
    const { roles } = useRoles();
    const history = useCoreNotices();
    const [title, setTitle] = useState("");
    const [body, setBody] = useState("");
    const [kind, setKind] = useState("all");
    const [roleIds, setRoleIds] = useState([]);
    const [uids, setUids] = useState([]);
    const [sending, setSending] = useState(false);
    const active = (admins ?? []).filter((a) => a.active);
    const recipients = active.filter((a) => kind === "roles" ? !!a.roleId && roleIds.includes(a.roleId) : kind === "users" ? uids.includes(a.uid) : true).length;
    const toggle = (list, v) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
    const audience = kind === "roles" ? { kind, roleIds } : kind === "users" ? { kind, uids } : { kind: "all" };
    const canSend = title.trim().length >= 2 && body.trim().length >= 2 && recipients > 0;
    const send = async () => {
        setSending(true);
        try {
            const r = await callCore("sendCoreNotice", { title, body, audience });
            toast.success(t("cn.sent", { n: r.targeted }));
            setTitle("");
            setBody("");
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSending(false);
        }
    };
    const audienceLabel = (a) => a.kind === "roles"
        ? a.roleIds.map((id) => roles?.find((r) => r.id === id)?.name ?? "—").join(", ")
        : a.kind === "users"
            ? t("cn.aud.users")
            : t("cn.aud.all");
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.notifications"), description: t("cn.subtitle") }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]", children: [_jsxs(Card, { className: "animate-rise", children: [_jsx(CardHeader, { title: t("cn.compose") }), _jsxs("div", { className: "space-y-4 px-5 pb-5", children: [_jsxs("div", { children: [_jsx(Label, { children: t("cn.title") }), _jsx(Input, { value: title, maxLength: 80, onChange: (e) => setTitle(e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { hint: `${body.length}/500`, children: t("cn.body") }), _jsx(Textarea, { rows: 4, value: body, maxLength: 500, onChange: (e) => setBody(e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("cn.audience") }), _jsx(Segmented, { value: kind, onChange: setKind, options: [
                                                    { value: "all", label: t("cn.aud.all") },
                                                    { value: "roles", label: t("cn.aud.roles") },
                                                    { value: "users", label: t("cn.aud.users") },
                                                ] }), kind === "roles" && (_jsxs("div", { className: "mt-3 flex flex-wrap gap-2", children: [roles?.length === 0 && _jsx("p", { className: "text-xs text-muted", children: t("cn.noRoles") }), roles?.map((r) => (_jsx(Chip, { active: roleIds.includes(r.id), onClick: () => setRoleIds(toggle(roleIds, r.id)), children: r.name }, r.id)))] })), kind === "users" && (_jsx("div", { className: "mt-3 flex max-h-48 flex-wrap gap-2 overflow-y-auto", children: active.map((a) => (_jsx(Chip, { active: uids.includes(a.uid), onClick: () => setUids(toggle(uids, a.uid)), children: a.name || a.email }, a.uid))) }))] }), _jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4", children: [_jsxs("span", { className: "inline-flex items-center gap-1.5 text-xs text-muted", children: [_jsx(UsersIcon, { className: "size-3.5" }), " ", t("cn.recipients", { n: recipients })] }), _jsx(Button, { variant: "primary", icon: _jsx(Send, { className: "size-4" }), loading: sending, disabled: !canSend, onClick: send, children: t("cn.send") })] })] })] }), _jsxs(Card, { className: "animate-rise", style: rise(1), children: [_jsx(CardHeader, { title: t("cn.history") }), !history ? (_jsx("div", { className: "space-y-2 px-5 pb-5", children: [0, 1, 2].map((i) => (_jsx(Skeleton, { className: "h-14 rounded-xl" }, i))) })) : history.length === 0 ? (_jsx(EmptyState, { icon: _jsx(BellRing, { className: "size-5" }), title: t("cn.historyEmpty") })) : (_jsx("ul", { className: "divide-y divide-border px-2 pb-2", children: history.map((n) => (_jsxs("li", { className: "px-3 py-3", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsx("p", { className: "min-w-0 text-sm font-semibold break-words", children: n.title }), _jsx(Badge, { tone: "blue", className: "shrink-0", children: t("cn.recipients", { n: n.targeted }) })] }), _jsx("p", { className: "mt-0.5 text-xs break-words whitespace-pre-line text-muted", children: n.body }), _jsxs("p", { className: "mt-1 text-[11px] text-muted/80", title: dateTime(n.createdAt), children: [audienceLabel(n.audience), " \u00B7 ", t("cn.by", { name: n.byName }), " \u00B7 ", ago(n.createdAt)] })] }, n.id))) }))] })] })] }));
}
function Chip({ active, onClick, children }) {
    return (_jsx("button", { type: "button", onClick: onClick, className: cn("rounded-full border px-3 py-1 text-xs font-medium transition pointer-coarse:py-1.5", active ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:text-text"), children: children }));
}
