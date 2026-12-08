import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, Mail, Power, Store } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { getGarage, listGarages, loginLabel, sendReset, setContactEmail, setGarageActive } from "@/api/garage";
import { DataTable, ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { Button, Card, EmptyState, Input, KV, Label, Segmented, Select, Spinner } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { ago, date, money, num } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { ActiveBadge, matches, RoleBadge, useGgQuery } from "./parts";
export function Garages() {
    const { project } = useProject();
    const navigate = useNavigate();
    const { garageId } = useParams();
    const list = useGgQuery(["garages"], listGarages);
    const [q, setQ] = useState("");
    const [filter, setFilter] = useState("all");
    const [city, setCity] = useState("");
    const all = list.data ?? [];
    const cityOf = (g) => (g.city ?? "").trim();
    const cities = [...new Set(all.map(cityOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const pass = (g, f) => f === "all" || (f === "active" ? g.active : f === "inactive" ? !g.active : !g.setupCompleted);
    const rows = all.filter((g) => pass(g, filter) && (!city || cityOf(g).toLowerCase() === city.toLowerCase()) && matches(q, g.name, g.clientId, g.phone, g.ownerName, g.city, g.gstNumber));
    const open = (g) => navigate(`/g/${project.id}/garages/${encodeURIComponent(g.id)}`);
    const columns = [
        {
            key: "name",
            header: t("gg.col.garage"),
            cell: (g) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: g.name }), _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: g.clientId || g.id })] })),
        },
        {
            key: "owner",
            header: t("gg.col.owner"),
            cell: (g) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate", children: g.ownerName || "—" }), _jsx("p", { className: "truncate text-[11px] text-muted", children: g.phone })] })),
        },
        { key: "city", header: t("gg.col.city"), hideSm: true, cell: (g) => _jsx("span", { className: "truncate", children: g.city || "—" }) },
        { key: "gst", header: "GST", hideSm: true, cell: (g) => _jsx("span", { className: "font-mono text-xs", children: g.gstNumber || "—" }) },
        {
            key: "setup",
            header: t("gg.col.setup"),
            hideSm: true,
            cell: (g) => _jsx("span", { className: "text-xs", children: g.setupCompleted ? t("gg.setup.done") : t("gg.setup.pending") }),
        },
        { key: "users", header: t("nav.users"), hideSm: true, cell: (g) => _jsx("span", { className: "tabular", children: num(g.users) }) },
        { key: "login", header: t("gg.col.lastLogin"), hideSm: true, cell: (g) => _jsx("span", { className: "text-xs text-muted", children: g.lastLoginAt ? ago(g.lastLoginAt) : "—" }) },
        { key: "status", header: t("gg.col.status"), cell: (g) => _jsx(ActiveBadge, { active: g.active }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("gg.nav.garages"), description: t("gg.garages.desc"), actions: _jsxs(_Fragment, { children: [_jsx(Input, { className: "min-w-0 flex-1 sm:w-64 sm:flex-none", value: q, placeholder: t("gg.garages.search"), onChange: (e) => setQ(e.target.value) }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("garage-guru-garages.csv", rows.map((g) => ({
                                clientId: g.clientId,
                                garage: g.name,
                                owner: g.ownerName,
                                phone: g.phone,
                                email: g.contactEmail,
                                city: g.city,
                                state: g.state,
                                gst: g.gstNumber,
                                setupCompleted: g.setupCompleted,
                                active: g.active,
                                users: g.users ?? 0,
                                registered: g.createdAt?.toISOString() ?? "",
                                lastLogin: g.lastLoginAt?.toISOString() ?? "",
                            }))), children: "CSV" })] }) }), _jsxs("div", { className: "mb-3 flex flex-wrap items-center gap-2", children: [_jsx(Segmented, { value: filter, onChange: setFilter, options: ["all", "active", "inactive", "setupPending"].map((f) => ({
                            value: f,
                            label: f === "all" ? t("word.all") : t(`gg.filter.${f}`),
                            count: all.filter((g) => pass(g, f)).length,
                        })) }), cities.length > 1 && (_jsxs(Select, { className: "w-auto", value: city, "aria-label": t("gg.col.city"), onChange: (e) => setCity(e.target.value), children: [_jsx("option", { value: "", children: t("gg.filter.allCities") }), cities.map((c) => (_jsx("option", { value: c, children: c }, c)))] }))] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (g) => g.id, loading: list.isLoading, onRowClick: open, empty: _jsx(EmptyState, { icon: _jsx(Store, { className: "size-5" }), title: t("gg.garages.empty") }) })), _jsx(GarageDrawer, { garageId: garageId ? decodeURIComponent(garageId) : null, onClose: () => navigate(`/g/${project.id}/garages`) })] }));
}
/** Ek garage — mahiti, team, kaamacha saransh; band / chalu, reset email. */
function GarageDrawer({ garageId, onClose }) {
    const { project, menus } = useProject();
    const qc = useQueryClient();
    const detail = useGgQuery(["garage", garageId ?? ""], (p) => getGarage(p, garageId), !!garageId);
    const [toggle, setToggle] = useState(false);
    const [emailOpen, setEmailOpen] = useState(false);
    const [email, setEmail] = useState("");
    const [resetFor, setResetFor] = useState(null);
    const [busy, setBusy] = useState(false);
    const d = detail.data;
    const g = d?.garage;
    const canUsers = allows(menus, "users");
    const refresh = () => qc.invalidateQueries({ queryKey: [project.id, "gg"] });
    const run = async (fn, done) => {
        setBusy(true);
        try {
            await fn();
            done();
            await refresh();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const doToggle = () => g &&
        run(() => setGarageActive(project, g.id, !g.active).then((r) => toast.success(t(g.active ? "gg.toast.deactivated" : "gg.toast.activated", { n: num(r.users) }))), () => setToggle(false));
    const saveEmail = () => g &&
        run(() => setContactEmail(project, g.id, email.trim()).then(() => toast.success(t("gg.toast.emailSaved"))), () => setEmailOpen(false));
    const doReset = () => resetFor &&
        run(() => sendReset(project, resetFor.uid).then((r) => toast.success(t("gg.toast.resetSent", { email: r.email }))), () => setResetFor(null));
    return (_jsxs(Drawer, { open: !!garageId, onClose: onClose, width: "max-w-2xl", title: g?.name ?? t("gg.garage"), subtitle: g ? _jsx("span", { className: "font-mono", children: g.clientId || g.id }) : undefined, actions: g && (_jsx(Button, { size: "sm", variant: g.active ? "danger" : "success", icon: _jsx(Power, { className: "size-3.5" }), onClick: () => setToggle(true), children: t(g.active ? "gg.deactivate" : "gg.activate") })), children: [detail.error ? (_jsx(ErrorState, { error: detail.error, onRetry: detail.refetch })) : !d || !g ? (_jsx("div", { className: "flex h-40 items-center justify-center", children: _jsx(Spinner, {}) })) : (_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "grid grid-cols-2 gap-3 sm:grid-cols-3", children: [_jsx(StatCard, { label: t("gg.stat.jobs"), value: num(d.stats.jobs), hint: t("gg.stat.thisMonth", { n: num(d.stats.jobsMonth) }), icon: _jsx(Store, { className: "size-4" }) }), _jsx(StatCard, { tone: "green", label: t("gg.stat.billed"), value: money(d.stats.billed), hint: t("gg.stat.thisMonthMoney", { amount: money(d.stats.billedMonth) }), icon: _jsx(Store, { className: "size-4" }) }), _jsx(StatCard, { tone: "blue", label: t("gg.stat.customers"), value: num(d.stats.customers), hint: t("gg.stat.openJobs", { n: num(d.stats.open) }), icon: _jsx(Store, { className: "size-4" }) })] }), _jsxs(Card, { className: "px-5 py-2", children: [_jsx(KV, { label: t("gg.col.status"), children: _jsx(ActiveBadge, { active: g.active }) }), _jsx(KV, { label: t("gg.col.owner"), children: g.ownerName || "—" }), _jsx(KV, { label: t("gg.field.phone"), children: g.phone || "—" }), _jsx(KV, { label: t("gg.field.email"), children: _jsxs("span", { className: "inline-flex items-center gap-2", children: [g.contactEmail || _jsx("span", { className: "text-rose-600 dark:text-rose-400", children: t("gg.field.noEmail") }), canUsers && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Mail, { className: "size-3.5" }), onClick: () => {
                                                setEmail(g.contactEmail);
                                                setEmailOpen(true);
                                            }, children: t("gg.edit") }))] }) }), _jsx(KV, { label: t("gg.field.address"), children: [g.address, g.city, g.state].filter(Boolean).join(", ") || "—" }), _jsx(KV, { label: "GST", children: g.gstApplicable ? g.gstNumber || "—" : t("gg.field.noGst") }), _jsx(KV, { label: t("gg.field.invoicePrefix"), children: g.invoicePrefix || "—" }), _jsx(KV, { label: t("gg.col.setup"), children: g.setupCompleted ? t("gg.setup.done") : t("gg.setup.pending") }), _jsx(KV, { label: t("gg.col.registered"), children: date(g.createdAt) })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-sm font-semibold", children: t("gg.team", { n: num(d.users.length) }) }), _jsxs(Card, { className: "divide-y divide-border", children: [d.users.length === 0 && _jsx("p", { className: "px-5 py-4 text-sm text-muted", children: t("gg.users.empty") }), d.users.map((u) => (_jsxs("div", { className: "flex flex-wrap items-center gap-3 px-5 py-3", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("p", { className: "flex items-center gap-2 truncate text-sm font-medium", children: [u.name || "—", " ", _jsx(RoleBadge, { role: u.role })] }), _jsxs("p", { className: "truncate text-[11px] text-muted", children: [loginLabel(u.login) || u.phone, " \u00B7 ", u.lastLoginAt ? t("gg.lastLoginAgo", { ago: ago(u.lastLoginAt) }) : t("gg.neverLoggedIn")] })] }), _jsx(ActiveBadge, { active: u.active }), canUsers && u.active && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: () => setResetFor(u), children: t("gg.reset.action") }))] }, u.uid)))] })] })] })), _jsx(ConfirmDialog, { open: toggle, onClose: () => setToggle(false), onConfirm: doToggle, loading: busy, tone: g?.active ? "danger" : "success", title: t(g?.active ? "gg.deactivate.title" : "gg.activate.title", { name: g?.name ?? "" }), description: t(g?.active ? "gg.deactivate.desc" : "gg.activate.desc"), confirmLabel: t(g?.active ? "gg.deactivate" : "gg.activate") }), _jsx(ConfirmDialog, { open: !!resetFor, onClose: () => setResetFor(null), onConfirm: doReset, loading: busy, title: t("gg.reset.title"), description: resetFor ? t("gg.reset.desc", { name: resetFor.name || loginLabel(resetFor.login) }) : undefined, confirmLabel: t("gg.reset.send") }), _jsxs(Modal, { open: emailOpen, onClose: () => setEmailOpen(false), size: "sm", title: t("gg.email.title"), description: t("gg.email.desc"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: () => setEmailOpen(false), children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()), onClick: saveEmail, children: t("act.save") })] }), children: [_jsx(Label, { children: t("gg.field.email") }), _jsx(Input, { type: "email", value: email, placeholder: "owner@example.com", onChange: (e) => setEmail(e.target.value) })] })] }));
}
