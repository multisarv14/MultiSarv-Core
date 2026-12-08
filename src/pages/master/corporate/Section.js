import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowDown, ArrowUp, Building2, ChevronLeft, ChevronRight, Download, Eye, Pencil, Plus, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { fetchCorpAll, fieldLabel, kindLabel, kindSingular, optionLabel, sectionLabel, useCorpList, useCorpOptions, useCorpRecord, } from "@/api/corporate";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Segmented, Select, Skeleton, Toggle } from "@/components/ui/primitives";
import { useCompany } from "@/context/company";
import { t, tMaybe } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { money, num } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
import { Details, Files, RecordDrawer } from "./RecordDrawer";
import { RecordForm } from "./RecordForm";
import { ComputedValue, FieldValue, HistoryList, plainValue, useSchema } from "./shared";
const PAGE = 25;
function useDebounced(value, ms = 300) {
    const [v, setV] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setV(value), ms);
        return () => clearTimeout(id);
    }, [value, ms]);
    return v;
}
/** Filter dropdown: purna text disto (fix 44 nahi), mobile var purna rundi. */
const FILTER_W = "w-full sm:w-auto sm:min-w-40 sm:max-w-72";
function RefFilter({ field, value, onChange }) {
    const { data } = useCorpOptions(field.ref);
    return (_jsxs(Select, { className: FILTER_W, value: value, onChange: (e) => onChange(e.target.value), title: fieldLabel(field), children: [_jsx("option", { value: "", children: t("corp.filter.any", { field: fieldLabel(field) }) }), (data ?? []).map((o) => (_jsx("option", { value: o.id, children: o.title }, o.id)))] }));
}
function Filter({ field, value, onChange }) {
    if (field.type === "ref")
        return _jsx(RefFilter, { field: field, value: value, onChange: onChange });
    return (_jsxs(Select, { className: FILTER_W, value: value, onChange: (e) => onChange(e.target.value), title: fieldLabel(field), children: [_jsx("option", { value: "", children: t("corp.filter.any", { field: fieldLabel(field) }) }), field.type === "bool" ? (_jsxs(_Fragment, { children: [_jsx("option", { value: "true", children: t("word.yes") }), _jsx("option", { value: "false", children: t("word.no") })] })) : (field.options?.map((o) => (_jsx("option", { value: o.value, children: optionLabel(field, o.value) }, o.value))))] }));
}
/** CSV — sagle fields (label = column), computed, meta. */
function toCsv(kind, rows) {
    return rows.map((r) => {
        const o = { ID: r.id };
        for (const f of kind.fields)
            o[fieldLabel(f)] = plainValue(f, r[f.key], r._refs?.[f.key]);
        for (const c of kind.computed ?? [])
            o[fieldLabel(c)] = plainValue(c, r[c.key]);
        o[t("corp.col.files")] = r.files.length;
        o[t("corp.col.updated")] = r.updatedAt ? new Date(r.updatedAt) : "";
        return o;
    });
}
/** Ekach kind chi list — search, filters, date range, archived, sort, pages, totals, CSV. */
function KindList({ kind, schema, onOpen }) {
    const [q, setQ] = useState("");
    const [filters, setFilters] = useState({});
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [archived, setArchived] = useState(false);
    const [sort, setSort] = useState(null);
    const [page, setPage] = useState(0);
    const [adding, setAdding] = useState(false);
    const [editing, setEditing] = useState(null);
    const [exporting, setExporting] = useState(false);
    const term = useDebounced(q);
    // Kind badalla (tab) — filters parat suruvatila.
    useEffect(() => {
        setQ("");
        setFilters({});
        setFrom("");
        setTo("");
        setArchived(false);
        setSort(null);
        setPage(0);
    }, [kind.kind]);
    useEffect(() => setPage(0), [term, filters, from, to, archived, sort]);
    const params = {
        kind: kind.kind,
        q: term || undefined,
        filters,
        from: from || undefined,
        to: to || undefined,
        archived,
        sort: sort?.key,
        dir: sort?.dir,
        offset: page * PAGE,
        limit: PAGE,
    };
    const { data, error, isFetching, refetch } = useCorpList(params);
    const filterFields = kind.fields.filter((f) => f.filter);
    const boolComputed = (kind.computed ?? []).filter((c) => c.type === "bool");
    const active = Object.values(filters).filter(Boolean).length + (from ? 1 : 0) + (to ? 1 : 0) + (term ? 1 : 0);
    const headerBtn = (key, label) => (_jsxs("button", { type: "button", className: "inline-flex items-center gap-1 uppercase hover:text-text", onClick: () => setSort((s) => (s?.key === key ? (s.dir === "desc" ? { key, dir: "asc" } : null) : { key, dir: "desc" })), children: [label, sort?.key === key && (sort.dir === "desc" ? _jsx(ArrowDown, { className: "size-3" }) : _jsx(ArrowUp, { className: "size-3" }))] }));
    const listFields = kind.fields.filter((f) => f.list);
    const listComputed = (kind.computed ?? []).filter((c) => c.type !== "bool");
    const columns = [
        ...listFields.map((f, i) => ({
            key: f.key,
            header: headerBtn(f.key, fieldLabel(f)),
            hideSm: i >= 3,
            cell: (r) => i === 0 && f.type !== "ref" && f.type !== "select" ? (_jsx("span", { className: "font-medium", children: _jsx(FieldValue, { field: f, row: r }) })) : (_jsx(FieldValue, { field: f, row: r, onRef: (k, id) => onOpen({ kind: k, id }) })),
        })),
        ...listComputed.map((c) => ({
            key: c.key,
            header: headerBtn(c.key, fieldLabel(c)),
            cell: (r) => _jsx(ComputedValue, { kind: kind, field: c, row: r }),
        })),
        {
            key: "files",
            header: t("corp.col.files"),
            hideSm: true,
            cell: (r) => (r.files.length ? _jsxs(Badge, { tone: "neutral", children: ["\uD83D\uDCCE ", r.files.length] }) : _jsx("span", { className: "text-muted", children: "\u2014" })),
        },
        {
            key: "action",
            header: "",
            className: "text-right",
            cell: (r) => (_jsxs("div", { className: "flex justify-end gap-1", onClick: (e) => e.stopPropagation(), children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("corp.view"), onClick: () => onOpen({ kind: kind.kind, id: r.id }), children: _jsx(Eye, { className: "size-4" }) }), !r.archived && (_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("corp.edit"), onClick: () => setEditing(r), children: _jsx(Pencil, { className: "size-4" }) }))] })),
        },
    ];
    const exportCsv = async () => {
        setExporting(true);
        try {
            const all = await fetchCorpAll({ ...params, offset: 0 });
            if (!all.rows.length)
                return toast.info(t("table.empty"));
            downloadCsv(`${kind.kind}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(kind, all.rows));
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setExporting(false);
        }
    };
    const total = data?.total ?? 0;
    const totals = Object.entries(data?.totals ?? {}).filter(([, v]) => v > 0);
    const label = (key) => {
        const f = [...kind.fields, ...(kind.computed ?? [])].find((x) => x.key === key);
        return f ? fieldLabel(f) : tMaybe(`corp.f.${key}`, key);
    };
    return (_jsxs("div", { className: "space-y-3", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("div", { className: "w-full sm:w-64", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), value: q, placeholder: t("corp.search"), onChange: (e) => setQ(e.target.value) }) }), filterFields.map((f) => (_jsx(Filter, { field: f, value: filters[f.key] ?? "", onChange: (v) => setFilters((x) => ({ ...x, [f.key]: v })) }, f.key))), boolComputed.map((c) => (_jsxs("label", { className: "inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-medium whitespace-nowrap", children: [_jsx(Toggle, { size: "sm", checked: filters[c.key] === "true", onChange: (v) => setFilters((x) => ({ ...x, [c.key]: v ? "true" : "" })) }), t("corp.filter.only", { field: fieldLabel(c) })] }, c.key))), kind.dateField && (_jsxs("div", { className: "flex w-full items-center gap-1.5 text-xs text-muted sm:inline-flex sm:w-auto", children: [_jsx("span", { className: "shrink-0 whitespace-nowrap", children: label(kind.dateField) }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: from, onChange: (e) => setFrom(e.target.value), "aria-label": t("corp.filter.from") }), _jsx("span", { children: "\u2013" }), _jsx(Input, { type: "date", className: "min-w-0 flex-1 sm:w-38 sm:flex-none", value: to, onChange: (e) => setTo(e.target.value), "aria-label": t("corp.filter.to") })] })), _jsxs("label", { className: "inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-3 text-xs font-medium whitespace-nowrap", children: [_jsx(Toggle, { size: "sm", checked: archived, onChange: setArchived }), t("corp.filter.archived")] }), active > 0 && (_jsx(Button, { size: "sm", variant: "ghost", onClick: () => {
                            setQ("");
                            setFilters({});
                            setFrom("");
                            setTo("");
                        }, children: t("act.clear") })), _jsxs("div", { className: "ml-auto flex gap-2", children: [_jsx(Button, { size: "sm", icon: _jsx(Download, { className: "size-3.5" }), loading: exporting, onClick: exportCsv, children: t("act.exportCsv") }), !archived && (_jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setAdding(true), children: t("corp.form.new", { name: kindSingular(kind) }) }))] })] }), totals.length > 0 && (_jsx("div", { className: "flex flex-wrap gap-2", children: totals.map(([k, v]) => (_jsxs("span", { className: "rounded-lg border border-border bg-surface px-3 py-1.5 text-xs", children: [_jsxs("span", { className: "text-muted", children: [t("corp.totalOf", { field: label(k) }), ": "] }), _jsx("span", { className: "font-semibold tabular", children: k === "shares" ? num(v) : money(v) })] }, k))) })), error ? (_jsx(ErrorState, { error: error, onRetry: () => refetch() })) : (_jsx(DataTable, { columns: columns, rows: data?.rows ?? [], rowKey: (r) => r.id, loading: !data, onRowClick: (r) => onOpen({ kind: kind.kind, id: r.id }), empty: _jsx(EmptyState, { title: archived ? t("corp.emptyArchived") : active ? t("corp.emptyFiltered") : t("corp.empty", { name: kindLabel(kind) }), action: !archived &&
                        !active && (_jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setAdding(true), children: t("corp.form.new", { name: kindSingular(kind) }) })) }), footer: total > 0 && (_jsxs("div", { className: "flex items-center justify-between border-t border-border px-4 py-2.5 text-xs text-muted", children: [_jsxs("span", { className: "tabular", children: [t("corp.pageOf", { from: num(page * PAGE + 1), to: num(Math.min(total, (page + 1) * PAGE)), total: num(total) }), isFetching && " …"] }), _jsxs("div", { className: "flex gap-1", children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", disabled: page === 0, onClick: () => setPage((p) => p - 1), title: t("corp.prev"), children: _jsx(ChevronLeft, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", disabled: (page + 1) * PAGE >= total, onClick: () => setPage((p) => p + 1), title: t("corp.next"), children: _jsx(ChevronRight, { className: "size-4" }) })] })] })) })), _jsx(RecordForm, { open: adding, onClose: () => setAdding(false), kind: kind, schema: schema, onSaved: (id) => onOpen({ kind: kind.kind, id }) }), editing && _jsx(RecordForm, { open: true, onClose: () => setEditing(null), kind: kind, schema: schema, row: editing })] }));
}
/** Company Profile — ekach record; navin asel tar Settings → Company madhun bharun. */
function CompanyView({ kind, schema }) {
    const q = useCorpRecord(kind.kind, "");
    const settings = useCompany();
    const [editing, setEditing] = useState(false);
    const row = q.data?.record ?? null;
    const preset = useMemo(() => settings
        ? {
            name: settings.name,
            pan: settings.pan,
            gstin: settings.gstin,
            email: settings.email,
            phone: settings.phone,
            website: settings.website,
            registeredAddress: [settings.address, settings.city, settings.state, settings.pincode, settings.country].filter(Boolean).join(", "),
        }
        : undefined, [settings]);
    if (q.isLoading)
        return _jsx(Skeleton, { className: "h-96 rounded-2xl" });
    if (q.error)
        return _jsx(ErrorState, { error: q.error, onRetry: () => q.refetch() });
    return (_jsxs(_Fragment, { children: [!row ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Building2, { className: "size-5" }), title: t("corp.company.empty"), description: t("corp.company.emptyHint"), action: _jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setEditing(true), children: t("corp.company.setup") }) }) })) : (_jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[1fr_380px]", children: [_jsxs("div", { className: "space-y-4", children: [_jsx("div", { className: "flex justify-end", children: _jsx(Button, { variant: "primary", icon: _jsx(Pencil, { className: "size-4" }), onClick: () => setEditing(true), children: t("corp.edit") }) }), _jsx(Details, { kind: kind, row: row })] }), _jsxs("div", { className: "space-y-4", children: [_jsx(Files, { kind: kind.kind, row: row }), _jsxs(Card, { children: [_jsx(CardHeader, { title: t("corp.tab.history"), subtitle: t("corp.company.historyHint") }), _jsx("div", { className: "max-h-[32rem] overflow-y-auto px-5 pt-1 pb-5", children: _jsx(HistoryList, { items: q.data?.history ?? [], schema: schema }) })] })] })] })), _jsx(RecordForm, { open: editing, onClose: () => setEditing(false), kind: kind, schema: schema, row: row, preset: row ? undefined : preset })] }));
}
/** `/corporate/:section` — ekhada section (Directors, Shareholders …), kinds = tabs. */
export function CorporateSection() {
    const { section: key } = useParams();
    const [params, setParams] = useSearchParams();
    const s = useSchema();
    const section = s.section(key);
    const open = params.get("open");
    const target = open && open.includes(":") ? { kind: open.split(":")[0], id: open.split(":")[1] } : null;
    const setTarget = (tg) => setParams((p) => {
        const n = new URLSearchParams(p);
        if (tg)
            n.set("open", `${tg.kind}:${tg.id}`);
        else
            n.delete("open");
        return n;
    }, { replace: !tg });
    if (s.isLoading)
        return _jsx(Skeleton, { className: "h-96 rounded-2xl" });
    if (s.error)
        return _jsx(ErrorState, { error: s.error, onRetry: () => s.refetch() });
    if (!section || !s.schema)
        return _jsx(Navigate, { to: "/corporate", replace: true });
    const kinds = section.kinds.map((k) => s.kind(k)).filter(Boolean);
    const tab = kinds.find((k) => k.kind === params.get("tab")) ?? kinds[0];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: sectionLabel(section), description: tMaybe(`corp.sd.${section.key}`, "") }), kinds.length > 1 && (_jsx(Segmented, { className: "mb-4", value: tab.kind, onChange: (v) => setParams((p) => {
                    const n = new URLSearchParams(p);
                    n.set("tab", v);
                    return n;
                }, { replace: true }), options: kinds.map((k) => ({ value: k.kind, label: kindLabel(k) })) })), tab.singleton ? _jsx(CompanyView, { kind: tab, schema: s.schema }) : _jsx(KindList, { kind: tab, schema: s.schema, onOpen: setTarget }), _jsx(RecordDrawer, { target: target, schema: s.schema, onClose: () => setTarget(null) })] }));
}
