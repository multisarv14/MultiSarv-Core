import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, Power, Search, Users } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { findLogin, listUsers, loginLabel, sendReset, setUserActive } from "@/api/garage";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Card, EmptyState, Input, KV, Segmented } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { ago, date } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { ActiveBadge, matches, RoleBadge, useGgQuery } from "./parts";
export function GgUsers() {
    const { project, menus } = useProject();
    const navigate = useNavigate();
    const qc = useQueryClient();
    const list = useGgQuery(["users"], listUsers);
    const [q, setQ] = useState("");
    const [filter, setFilter] = useState("all");
    const [confirm, setConfirm] = useState(null);
    const [busy, setBusy] = useState(false);
    const all = list.data ?? [];
    const pass = (u, f) => f === "all" || (f === "owners" ? u.role === "Owner" : f === "team" ? u.role !== "Owner" : !u.active);
    const rows = all.filter((u) => pass(u, filter) && matches(q, u.name, u.phone, u.login, u.garageName, u.clientId, u.role));
    const canGarages = allows(menus, "garages");
    const act = async () => {
        if (!confirm)
            return;
        const { kind, user } = confirm;
        setBusy(true);
        try {
            if (kind === "reset") {
                const r = await sendReset(project, user.uid);
                toast.success(t("gg.toast.resetSent", { email: r.email }));
            }
            else {
                await setUserActive(project, user.uid, !user.active);
                toast.success(t(user.active ? "gg.toast.userDeactivated" : "gg.toast.userActivated"));
            }
            setConfirm(null);
            await qc.invalidateQueries({ queryKey: [project.id, "gg"] });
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
            header: t("gg.col.user"),
            cell: (u) => (_jsxs("div", { className: "flex min-w-0 items-center gap-2.5", children: [_jsx(Avatar, { name: u.name || u.phone, seed: u.uid, size: "sm" }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: u.name || "—" }), _jsx("p", { className: "truncate text-[11px] text-muted", children: loginLabel(u.login) || u.phone })] })] })),
        },
        { key: "role", header: t("gg.col.role"), cell: (u) => _jsx(RoleBadge, { role: u.role }) },
        {
            key: "garage",
            header: t("gg.col.garage"),
            cell: (u) => u.garageId && canGarages ? (_jsx("button", { type: "button", className: "truncate text-left hover:text-accent hover:underline", onClick: () => navigate(`/g/${project.id}/garages/${encodeURIComponent(u.garageId)}`), children: u.garageName || u.garageId })) : (_jsx("span", { className: "truncate", children: u.garageName || u.garageId || "—" })),
        },
        { key: "login", header: t("gg.col.lastLogin"), hideSm: true, cell: (u) => _jsx("span", { className: "text-xs text-muted", children: u.lastLoginAt ? ago(u.lastLoginAt) : "—" }) },
        { key: "created", header: t("gg.col.registered"), hideSm: true, cell: (u) => _jsx("span", { className: "text-xs text-muted", children: date(u.createdAt) }) },
        { key: "status", header: t("gg.col.status"), cell: (u) => _jsx(ActiveBadge, { active: u.active }) },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (u) => (_jsxs("div", { className: "flex justify-end gap-1", children: [u.active && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: () => setConfirm({ kind: "reset", user: u }), children: t("gg.reset.action") })), _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Power, { className: "size-3.5" }), onClick: () => setConfirm({ kind: "toggle", user: u }), children: t(u.active ? "gg.deactivate" : "gg.activate") })] })),
        },
    ];
    const who = confirm ? confirm.user.name || loginLabel(confirm.user.login) : "";
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.users"), description: t("gg.users.desc"), actions: _jsxs(_Fragment, { children: [_jsx(Input, { className: "min-w-0 flex-1 sm:w-64 sm:flex-none", value: q, placeholder: t("gg.users.search"), onChange: (e) => setQ(e.target.value) }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("garage-guru-users.csv", rows.map((u) => ({
                                name: u.name,
                                mobile: loginLabel(u.login) || u.phone,
                                role: u.role,
                                garage: u.garageName ?? "",
                                clientId: u.clientId ?? "",
                                active: u.active,
                                lastLogin: u.lastLoginAt?.toISOString() ?? "",
                                registered: u.createdAt?.toISOString() ?? "",
                            }))), children: "CSV" })] }) }), _jsx(LoginHelp, { onReset: (user) => setConfirm({ kind: "reset", user }) }), _jsx(Segmented, { className: "mb-3", value: filter, onChange: setFilter, options: ["all", "owners", "team", "inactive"].map((f) => ({
                    value: f,
                    label: f === "all" ? t("word.all") : t(`gg.filter.${f}`),
                    count: all.filter((u) => pass(u, f)).length,
                })) }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (u) => u.uid, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Users, { className: "size-5" }), title: t("gg.users.empty") }) })), _jsx(ConfirmDialog, { open: !!confirm, onClose: () => setConfirm(null), onConfirm: act, loading: busy, tone: confirm?.kind === "toggle" && confirm.user.active ? "danger" : "primary", title: confirm?.kind === "reset"
                    ? t("gg.reset.title")
                    : t(confirm?.user.active ? "gg.userDeactivate.title" : "gg.userActivate.title", { name: who }), description: confirm?.kind === "reset" ? t("gg.reset.desc", { name: who }) : t(confirm?.user.active ? "gg.userDeactivate.desc" : "gg.userActivate.desc"), confirmLabel: confirm?.kind === "reset" ? t("gg.reset.send") : t(confirm?.user.active ? "gg.deactivate" : "gg.activate") })] }));
}
/** Support: mobile number takla ki — account aahe ka, konte garage, chalu ka, reset mail kuthe jail. */
function LoginHelp({ onReset }) {
    const { project } = useProject();
    const [login, setLogin] = useState("");
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);
    const find = async (e) => {
        e.preventDefault();
        if (!login.trim())
            return;
        setBusy(true);
        try {
            setResult(await findLogin(project, login.trim()));
        }
        catch (err) {
            toast.error(errorMessage(err));
            setResult(null);
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(Card, { className: "mb-5 p-4", children: [_jsx("p", { className: "text-sm font-semibold", children: t("gg.help.title") }), _jsx("p", { className: "mb-3 text-xs text-muted", children: t("gg.help.desc") }), _jsxs("form", { className: "flex gap-2", onSubmit: find, children: [_jsx(Input, { className: "max-w-xs", value: login, placeholder: t("gg.help.placeholder"), onChange: (e) => setLogin(e.target.value) }), _jsx(Button, { type: "submit", variant: "primary", loading: busy, icon: _jsx(Search, { className: "size-4" }), children: t("gg.help.find") })] }), result && !result.found && _jsx("p", { className: "mt-3 text-sm text-rose-600 dark:text-rose-400", children: t("gg.help.notFound") }), result?.found && (_jsxs("div", { className: "mt-3 rounded-lg border border-border px-4 py-1", children: [_jsx(KV, { label: t("gg.col.user"), children: _jsxs("span", { className: "inline-flex items-center gap-2", children: [result.user.name || "—", " ", _jsx(RoleBadge, { role: result.user.role })] }) }), _jsx(KV, { label: t("gg.col.garage"), children: result.garage ? (_jsxs("span", { className: "inline-flex items-center gap-2", children: [result.garage.name, " ", _jsx("span", { className: "font-mono text-[11px] text-muted", children: result.garage.clientId }), _jsx(ActiveBadge, { active: result.garage.active })] })) : ("—") }), _jsx(KV, { label: t("gg.help.login"), children: result.authDisabled ? (_jsx(Badge, { tone: "red", dot: true, children: t("gg.help.blocked") })) : (_jsx(Badge, { tone: "green", dot: true, children: t("gg.help.canLogin") })) }), _jsx(KV, { label: t("gg.help.resetTo"), children: result.resetEmail || _jsx("span", { className: "text-rose-600 dark:text-rose-400", children: t("gg.help.noEmail") }) }), _jsx(KV, { label: t("gg.col.lastLogin"), children: result.user.lastLoginAt ? ago(result.user.lastLoginAt) : t("gg.neverLoggedIn") }), !result.authDisabled && result.resetEmail && (_jsx("div", { className: "py-2 text-right", children: _jsx(Button, { size: "sm", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: () => onReset(result.user), children: t("gg.reset.action") }) }))] }))] }));
}
