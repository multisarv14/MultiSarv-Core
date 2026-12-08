import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Copy, Download, KeyRound, ShieldCheck, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { listUsers, sendResetLink } from "@/api/evermind";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, EmptyState, Input, Segmented } from "@/components/ui/primitives";
import { useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { date, num } from "@/lib/format";
import { copyText, downloadCsv } from "@/lib/utils";
import { matches, RoleBadge, roleLabel, useEmQuery } from "./parts";
const ROLES = ["owner", "admin", "member", "viewer"];
export function EmUsers() {
    const { project } = useProject();
    const list = useEmQuery(["users"], listUsers);
    const [q, setQ] = useState("");
    const [role, setRole] = useState("all");
    const [resetFor, setResetFor] = useState(null);
    const [busy, setBusy] = useState(false);
    const [sent, setSent] = useState(null);
    const all = list.data?.rows ?? [];
    const rows = all.filter((u) => (role === "all" || u.role === role) && matches(q, u.name, u.email, u.company, u.id));
    const countOf = (r) => all.filter((u) => u.role === r).length;
    const reset = async () => {
        if (!resetFor)
            return;
        setBusy(true);
        try {
            const res = await sendResetLink(project, resetFor.id);
            setSent({ user: resetFor, ...res });
            setResetFor(null);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const columns = [
        {
            key: "name",
            header: t("em.col.user"),
            cell: (u) => (_jsxs("div", { className: "flex min-w-0 items-center gap-2.5", children: [_jsx(Avatar, { name: u.name || u.email, seed: u.id, size: "sm" }), _jsxs("div", { className: "min-w-0", children: [_jsxs("p", { className: "flex items-center gap-1.5 truncate font-medium", children: [u.name || "—", u.platformAdmin && (_jsx("span", { title: t("em.platformAdmin"), children: _jsx(ShieldCheck, { className: "size-3.5 text-accent" }) }))] }), _jsx("p", { className: "truncate text-[11px] text-muted", children: u.email })] })] })),
        },
        { key: "company", header: t("em.col.company"), cell: (u) => _jsx("span", { className: "truncate", children: u.company ?? "—" }) },
        { key: "role", header: t("em.col.role"), cell: (u) => _jsx(RoleBadge, { role: u.role }) },
        { key: "created", header: t("em.col.joined"), hideSm: true, cell: (u) => _jsx("span", { className: "text-xs text-muted", children: date(u.createdAt) }) },
        {
            key: "password",
            header: t("em.col.password"),
            hideSm: true,
            cell: (u) => _jsx("span", { className: "text-xs text-muted", children: u.passwordChangedAt ? t("em.changedOn", { date: date(u.passwordChangedAt) }) : "—" }),
        },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (u) => (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: () => setResetFor(u), children: t("em.reset.action") })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.users"), description: t("em.users.desc"), actions: _jsxs(_Fragment, { children: [_jsx(Input, { className: "min-w-0 flex-1 sm:w-64 sm:flex-none", value: q, placeholder: t("em.users.search"), onChange: (e) => setQ(e.target.value) }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("evermind-users.csv", rows.map((u) => ({
                                id: u.id,
                                name: u.name,
                                email: u.email,
                                company: u.company,
                                role: u.role,
                                platformAdmin: u.platformAdmin,
                                joined: u.createdAt?.toISOString() ?? "",
                            }))), children: "CSV" })] }) }), _jsx(Segmented, { className: "mb-3", value: role, onChange: setRole, options: [{ value: "all", label: t("word.all"), count: all.length }, ...ROLES.map((r) => ({ value: r, label: roleLabel(r), count: countOf(r) }))] }), list.data?.truncated && _jsx("p", { className: "mb-2 text-xs text-amber-600 dark:text-amber-400", children: t("em.truncated", { n: num(all.length) }) }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (u) => u.id, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Users, { className: "size-5" }), title: t("em.users.empty") }) })), _jsx(ConfirmDialog, { open: !!resetFor, onClose: () => setResetFor(null), onConfirm: reset, loading: busy, title: t("em.reset.title"), description: resetFor ? t("em.reset.desc", { email: resetFor.email }) : undefined, confirmLabel: t("em.reset.send") }), _jsx(Modal, { open: !!sent, onClose: () => setSent(null), size: "sm", title: t("em.reset.sentTitle"), description: sent?.user.email, footer: _jsx(Button, { onClick: () => setSent(null), children: t("act.close") }), children: sent && (_jsxs(_Fragment, { children: [_jsx(Badge, { tone: sent.emailed ? "green" : "amber", dot: true, children: t(sent.emailed ? "em.reset.emailed" : "em.reset.notEmailed") }), _jsx("p", { className: "mt-3 text-xs text-muted", children: t("em.reset.linkHint") }), _jsxs("div", { className: "mt-2 flex gap-2", children: [_jsx(Input, { readOnly: true, className: "font-mono text-xs", value: sent.link, onFocus: (e) => e.target.select() }), _jsx(Button, { icon: _jsx(Copy, { className: "size-4" }), onClick: async () => {
                                        if (await copyText(sent.link))
                                            toast.success(t("act.copied"));
                                        else
                                            toast.error(t("err.generic"));
                                    }, children: t("act.copy") })] })] })) })] }));
}
