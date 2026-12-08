import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Download, ReceiptText, X } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { TXN_TYPES } from "@/api/types";
import { DataTable, ErrorState, LoadMore, PageHeader } from "@/components/ui/data";
import { Badge, Button, EmptyState, Select } from "@/components/ui/primitives";
import { TXN_META, TxnBadge, txnLabel } from "@/components/ui/status";
import { useTransactions } from "@/hooks/queries";
import { useDrawerParam } from "@/hooks/useDrawer";
import { t } from "@/i18n";
import { dateTime, money } from "@/lib/format";
import { cn, downloadCsv } from "@/lib/utils";
export function Ledger() {
    const [params, setParams] = useSearchParams();
    const [, openUser] = useDrawerParam("user");
    const [, openTask] = useDrawerParam("task");
    const type = params.get("type") || undefined;
    const userId = params.get("userId") || undefined;
    const list = useTransactions({ type, userId });
    const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
    const setParam = (key, value) => setParams((p) => {
        const n = new URLSearchParams(p);
        if (value)
            n.set(key, value);
        else
            n.delete(key);
        return n;
    });
    const columns = [
        { key: "type", header: t("finance.ledger.col.type"), cell: (x) => _jsx(TxnBadge, { type: x.type }) },
        {
            key: "amount",
            header: t("finance.payouts.col.amount"),
            cell: (x) => (_jsx("span", { className: cn("font-semibold tabular", TXN_META[x.type]?.credit && "text-emerald-600 dark:text-emerald-400"), children: money(x.amount) })),
        },
        {
            key: "detail",
            header: t("finance.ledger.col.detail"),
            cell: (x) => (_jsxs("div", { className: "min-w-0 max-w-xs", children: [x.taskId ? (_jsx("button", { onClick: () => openTask(x.taskId), className: "truncate text-left hover:text-accent", children: x.taskTitle || x.taskId })) : (_jsx("p", { className: "truncate", children: x.counterparty })), _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: x.reference })] })),
        },
        {
            key: "user",
            header: t("finance.payouts.col.user"),
            hideSm: true,
            cell: (x) => (_jsxs("button", { onClick: () => openUser(x.userId), className: "font-mono text-xs text-muted hover:text-accent", children: [x.userId.slice(0, 10), "\u2026"] })),
        },
        {
            key: "settled",
            header: t("finance.payouts.col.settled"),
            hideSm: true,
            cell: (x) => x.isSettled ? _jsx(Badge, { tone: "green", children: t("word.yes") }) : _jsx(Badge, { tone: "amber", children: t("status.kyc.pending") }),
        },
        {
            key: "at",
            header: t("finance.ledger.col.when"),
            hideSm: true,
            cell: (x) => _jsx("span", { className: "text-muted", children: dateTime(x.createdAt) }),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.ledger"), description: t("finance.ledger.desc"), actions: _jsxs(_Fragment, { children: [userId && (_jsxs(Button, { size: "sm", variant: "secondary", onClick: () => setParam("userId", ""), children: [t("finance.ledger.userFilter", { id: `${userId.slice(0, 8)}…` }), " ", _jsx(X, { className: "size-3.5" })] })), _jsxs(Select, { className: "min-w-0 flex-1 sm:w-44 sm:flex-none", value: type ?? "", onChange: (e) => setParam("type", e.target.value), children: [_jsx("option", { value: "", children: t("finance.ledger.allTypes") }), TXN_TYPES.map((ty) => (_jsx("option", { value: ty, children: txnLabel(ty) }, ty)))] }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("ledger.csv", rows.map((x) => ({
                                id: x.id,
                                type: x.type,
                                amount: x.amount,
                                userId: x.userId,
                                taskId: x.taskId ?? "",
                                taskTitle: x.taskTitle ?? "",
                                reference: x.reference,
                                counterparty: x.counterparty,
                                settled: x.isSettled,
                                createdAt: x.createdAt,
                            }))), children: "CSV" })] }) }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (x) => x.id, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(ReceiptText, { className: "size-5" }), title: t("finance.ledger.empty") }), footer: _jsx(LoadMore, { shown: rows.length, hasMore: !!list.hasNextPage, loading: list.isFetchingNextPage, onClick: () => list.fetchNextPage() }) }))] }));
}
