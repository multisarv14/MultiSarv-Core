import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Download, Search, ShieldBan, Star, Users as UsersIcon } from "lucide-react";
import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { KYC_STATUSES, ROLES } from "@/api/types";
import { DataTable, ErrorState, LoadMore, PageHeader } from "@/components/ui/data";
import { Avatar, Badge, Button, EmptyState, Input, Select } from "@/components/ui/primitives";
import { KycBadge, kycLabel, RoleBadge, roleLabel } from "@/components/ui/status";
import { useProject } from "@/context/project";
import { useUsers, useUserSearch } from "@/hooks/queries";
import { useDrawerParam } from "@/hooks/useDrawer";
import { t } from "@/i18n";
import { ago } from "@/lib/format";
import { profileCompletion } from "@/lib/profile";
import { downloadCsv } from "@/lib/utils";
/** Role filter — panel admin accounts (`admin`) ithe dakhavat nahi. */
const FILTER_ROLES = ROLES.filter((r) => r !== "admin");
export function Users() {
    const { project } = useProject();
    const [params, setParams] = useSearchParams();
    const [, openUser] = useDrawerParam("user");
    const q = params.get("q") ?? "";
    const filter = {
        role: FILTER_ROLES.find((r) => r === params.get("role")),
        kyc: params.get("kyc") || undefined,
        blocked: params.get("blocked") === "1" ? true : undefined,
    };
    const setParam = (key, value) => setParams((p) => {
        const n = new URLSearchParams(p);
        if (value)
            n.set(key, value);
        else
            n.delete(key);
        return n;
    });
    const list = useUsers(filter);
    const search = useUserSearch(q);
    const rows = useMemo(() => {
        const loaded = list.data?.pages.flatMap((p) => p.items) ?? [];
        const term = q.trim().toLowerCase();
        const local = term
            ? loaded.filter((u) => u.name.toLowerCase().includes(term) ||
                u.phone.includes(term) ||
                (u.businessName ?? "").toLowerCase().includes(term) ||
                u.id === q.trim())
            : loaded;
        // Server lookup (phone / uid) che results varti, duplicate shivay.
        const extra = (search.data ?? []).filter((u) => !local.some((l) => l.id === u.id));
        return [...extra, ...local];
    }, [list.data, search.data, q]);
    const columns = [
        {
            key: "user",
            header: t("users.col.user"),
            cell: (u) => (_jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Avatar, { name: u.businessName || u.name, seed: u.id, src: u.photoUrl }), _jsxs("div", { className: "min-w-0", children: [_jsxs("p", { className: "flex items-center gap-1.5 truncate font-medium", children: [u.businessName || u.name, u.isBlocked && _jsx(ShieldBan, { className: "size-3.5 text-rose-500" })] }), _jsxs("p", { className: "truncate text-xs text-muted tabular", children: [u.phone ? `${project.phonePrefix} ${u.phone}` : u.email || u.id, u.businessName && ` · ${u.name}`] })] })] })),
        },
        {
            key: "roles",
            header: t("users.col.roles"),
            cell: (u) => (_jsx("div", { className: "flex flex-wrap gap-1", children: u.availableRoles.map((r) => (_jsx(RoleBadge, { role: r }, r))) })),
        },
        { key: "kyc", header: t("users.col.kyc"), cell: (u) => _jsx(KycBadge, { status: u.kycStatus }) },
        {
            key: "profile",
            header: t("users.col.profile"),
            hideSm: true,
            cell: (u) => {
                const { percent } = profileCompletion(u);
                return (_jsxs("div", { className: "flex w-24 items-center gap-2", title: t("users.profile.percent", { n: percent }), children: [_jsx("div", { className: "h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2", children: _jsx("div", { className: percent === 100 ? "h-full bg-emerald-500" : "h-full bg-accent", style: { width: `${percent}%` } }) }), _jsxs("span", { className: "text-[11px] text-muted tabular", children: [percent, "%"] })] }));
            },
        },
        {
            key: "rating",
            header: t("users.col.rating"),
            hideSm: true,
            cell: (u) => u.ratingCount > 0 ? (_jsxs("span", { className: "inline-flex items-center gap-1 tabular", children: [_jsx(Star, { className: "size-3.5 fill-amber-400 text-amber-400" }), u.rating.toFixed(1), _jsxs("span", { className: "text-xs text-muted", children: ["(", u.ratingCount, ")"] })] })) : (_jsx("span", { className: "text-muted", children: "\u2014" })),
        },
        { key: "jobs", header: t("users.col.jobs"), hideSm: true, cell: (u) => _jsx("span", { className: "tabular", children: u.completedJobs }) },
        {
            key: "status",
            header: t("users.col.status"),
            hideSm: true,
            cell: (u) => u.isBlocked ? (_jsx(Badge, { tone: "red", children: t("users.status.blocked") })) : u.isOnline ? (_jsx(Badge, { tone: "green", dot: true, children: t("users.status.online") })) : (_jsx(Badge, { children: t("users.status.offline") })),
        },
        { key: "joined", header: t("users.col.joined"), hideSm: true, cell: (u) => _jsx("span", { className: "text-muted", children: ago(u.joinedAt) }) },
    ];
    const exportCsv = () => downloadCsv("users.csv", rows.map((u) => ({
        id: u.id,
        name: u.name,
        businessName: u.businessName ?? "",
        phone: u.phone,
        email: u.email ?? "",
        roles: u.availableRoles.join("|"),
        kyc: u.kycStatus,
        blocked: u.isBlocked,
        rating: u.rating,
        completedJobs: u.completedJobs,
        city: u.location?.city ?? "",
        joinedAt: u.joinedAt,
    })));
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("users.title"), description: t("users.description"), actions: _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), onClick: exportCsv, disabled: rows.length === 0, children: t("act.exportCsv") }) }), _jsxs("div", { className: "mb-4 flex flex-col gap-2 sm:flex-row", children: [_jsx("div", { className: "flex-1", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("users.searchPlaceholder"), value: q, onChange: (e) => setParam("q", e.target.value) }) }), _jsxs(Select, { className: "sm:w-40", value: filter.role ?? "", onChange: (e) => setParam("role", e.target.value), children: [_jsx("option", { value: "", children: t("users.filter.allRoles") }), FILTER_ROLES.map((r) => (_jsx("option", { value: r, children: roleLabel(r) }, r)))] }), _jsxs(Select, { className: "sm:w-40", value: filter.kyc ?? "", onChange: (e) => setParam("kyc", e.target.value), children: [_jsx("option", { value: "", children: t("users.filter.anyKyc") }), KYC_STATUSES.map((k) => (_jsx("option", { value: k, children: kycLabel(k) }, k)))] }), _jsxs(Select, { className: "sm:w-36", value: params.get("blocked") ?? "", onChange: (e) => setParam("blocked", e.target.value), children: [_jsx("option", { value: "", children: t("users.filter.anyStatus") }), _jsx("option", { value: "1", children: t("users.filter.blockedOnly") })] })] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (u) => u.id, onRowClick: (u) => openUser(u.id), loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(UsersIcon, { className: "size-5" }), title: t("users.empty.title"), description: q ? t("users.empty.searchHint") : t("users.empty.filterHint") }), footer: _jsx(LoadMore, { shown: rows.length, hasMore: !!list.hasNextPage, loading: list.isFetchingNextPage, onClick: () => list.fetchNextPage() }) }))] }));
}
