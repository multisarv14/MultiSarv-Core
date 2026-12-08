import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Archive, ArchiveRestore, ArrowLeft, Download, Eye, FileText, Paperclip, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { archiveCorpRecord, CORP_ACCEPT, corpError, fieldLabel, kindLabel, kindSingular, openCorpFile, removeCorpFile, uploadCorpFile, useCorpRecord, useCorpRefresh, } from "@/api/corporate";
import { ErrorState } from "@/components/ui/data";
import { ConfirmDialog, Drawer } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, KV, Segmented, Skeleton } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { date, dateTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { RecordForm } from "./RecordForm";
import { ComputedValue, FieldValue, fileSize, HistoryList, isVisible } from "./shared";
/** Record che files — upload, ughadne (audit), kadhne. */
export function Files({ kind, row, readOnly }) {
    const input = useRef(null);
    const [busy, setBusy] = useState(null);
    const [removing, setRemoving] = useState(null);
    const refresh = useCorpRefresh();
    const upload = async (list) => {
        if (!list?.length)
            return;
        setBusy("upload");
        try {
            for (const f of Array.from(list))
                await uploadCorpFile(kind, row.id, f);
            toast.success(t("corp.file.uploaded"));
            await refresh();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
            if (input.current)
                input.current.value = "";
        }
    };
    const open = async (f, download = false) => {
        setBusy(f.id);
        try {
            await openCorpFile(kind, row.id, f, download);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    const remove = async () => {
        if (!removing)
            return;
        setBusy(removing.id);
        try {
            await removeCorpFile(kind, row.id, removing.id);
            toast.success(t("corp.file.removed"));
            setRemoving(null);
            await refresh();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    return (_jsxs(Card, { children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(Paperclip, { className: "size-4" }), " ", t("corp.file.title"), " ", _jsx(Badge, { tone: "neutral", children: row.files.length })] }), subtitle: t("corp.file.hint"), action: !readOnly && (_jsx(Button, { size: "sm", icon: _jsx(Upload, { className: "size-3.5" }), loading: busy === "upload", onClick: () => input.current?.click(), children: t("corp.file.upload") })) }), _jsx("input", { ref: input, type: "file", multiple: true, hidden: true, accept: CORP_ACCEPT, onChange: (e) => upload(e.target.files) }), row.files.length === 0 ? (_jsx("p", { className: "px-5 pb-5 text-xs text-muted", children: t("corp.file.none") })) : (_jsx("ul", { className: "divide-y divide-border border-t border-border", children: row.files.map((f) => (_jsxs("li", { className: "flex items-center gap-3 px-5 py-2.5", children: [_jsx(FileText, { className: "size-4 shrink-0 text-muted" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-medium", children: f.name }), _jsxs("p", { className: "text-[11px] text-muted", children: [fileSize(f.size), " \u00B7 ", f.byName, " \u00B7 ", dateTime(f.uploadedAt ? new Date(f.uploadedAt) : null)] })] }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("corp.file.view"), disabled: !!busy, onClick: () => open(f), children: _jsx(Eye, { className: "size-4" }) }), _jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("corp.file.download"), disabled: !!busy, onClick: () => open(f, true), children: _jsx(Download, { className: "size-4" }) }), !readOnly && (_jsx(Button, { size: "icon", variant: "ghost", className: "size-8 text-rose-500", title: t("corp.file.remove"), disabled: !!busy, onClick: () => setRemoving(f), children: _jsx(Trash2, { className: "size-4" }) }))] }, f.id))) })), _jsx(ConfirmDialog, { open: !!removing, onClose: () => setRemoving(null), onConfirm: remove, loading: !!removing && busy === removing.id, tone: "danger", title: t("corp.file.removeTitle"), description: t("corp.file.removeDesc", { name: removing?.name ?? "" }), confirmLabel: t("corp.file.remove") })] }));
}
/** Record che sagle fields — label / value grid. */
export function Details({ kind, row, onOpen }) {
    const fields = kind.fields.filter((f) => isVisible(kind.kind, f, row) && f.type !== "textarea");
    const long = kind.fields.filter((f) => f.type === "textarea" && row[f.key]);
    return (_jsxs("div", { className: "space-y-4", children: [kind.computed?.length ? (_jsx("div", { className: "grid grid-cols-2 gap-2 sm:grid-cols-3", children: kind.computed.map((c) => (_jsxs("div", { className: "rounded-xl border border-border bg-surface px-3 py-2.5", children: [_jsx("p", { className: "text-[11px] text-muted", children: fieldLabel(c) }), _jsx("div", { className: "mt-0.5 text-base font-semibold", children: _jsx(ComputedValue, { kind: kind, field: c, row: row }) })] }, c.key))) })) : null, _jsx(Card, { className: "grid gap-x-6 gap-y-3 p-5 sm:grid-cols-2", children: fields.map((f) => (_jsx(KV, { label: fieldLabel(f), children: _jsx(FieldValue, { field: f, row: row, onRef: onOpen }) }, f.key))) }), long.map((f) => (_jsxs(Card, { className: "p-5", children: [_jsx("p", { className: "mb-1.5 text-xs font-medium text-muted", children: fieldLabel(f) }), _jsx(FieldValue, { field: f, row: row, full: true })] }, f.key))), _jsx("p", { className: "text-[11px] text-muted", children: t("corp.meta", {
                    created: date(row.createdAt ? new Date(row.createdAt) : null),
                    by: row.createdByName ?? "—",
                    updated: dateTime(row.updatedAt ? new Date(row.updatedAt) : null),
                    updatedBy: row.updatedByName ?? "—",
                }) })] }));
}
/** Related records (shareholder → transactions, meeting → resolutions …). */
function Related({ schema, related, onOpen, onAdd }) {
    return (_jsx("div", { className: "space-y-4", children: related.map((r) => {
            const def = schema.kinds.find((k) => k.kind === r.kind);
            if (!def)
                return null;
            const cols = def.fields.filter((f) => f.list && f.key !== r.field).slice(0, 4);
            return (_jsxs(Card, { children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [kindLabel(def), " ", _jsx(Badge, { tone: "neutral", children: r.rows.length })] }), subtitle: fieldLabel(def.fields.find((f) => f.key === r.field)), action: onAdd && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => onAdd(def, r.field), children: t("corp.add") })) }), _jsx("ul", { className: "divide-y divide-border border-t border-border", children: r.rows.slice(0, 50).map((row) => (_jsx("li", { children: _jsx("button", { type: "button", onClick: () => onOpen(r.kind, row.id), className: "flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-left text-sm transition hover:bg-surface-2/60", children: cols.map((f) => (_jsx("span", { className: "min-w-0", children: _jsx(FieldValue, { field: f, row: row }) }, f.key))) }) }, row.id))) })] }, `${r.kind}.${r.field}`));
        }) }));
}
/** Ek record — details, files, jodlele records, itihas; edit / archive / restore. Related var click = stack. */
export function RecordDrawer({ target, schema, onClose }) {
    const [stack, setStack] = useState([]);
    const current = stack.length ? stack[stack.length - 1] : target;
    const [tab, setTab] = useState("details");
    const [editing, setEditing] = useState(false);
    const [adding, setAdding] = useState(null);
    const [archiving, setArchiving] = useState(false);
    const [busy, setBusy] = useState(false);
    const refresh = useCorpRefresh();
    const kind = schema.kinds.find((k) => k.kind === current?.kind);
    const q = useCorpRecord(current?.kind, current?.id);
    const row = q.data?.record ?? null;
    const close = () => {
        setStack([]);
        setTab("details");
        onClose();
    };
    const openRef = (k, id) => {
        setStack((s) => [...(s.length ? s : target ? [target] : []), { kind: k, id }]);
        setTab("details");
    };
    const back = () => {
        setStack((s) => s.slice(0, -1));
        setTab("details");
    };
    const toggleArchive = async (reason) => {
        if (!row || !kind)
            return;
        setBusy(true);
        try {
            await archiveCorpRecord(kind.kind, row.id, !row.archived, reason);
            toast.success(row.archived ? t("corp.restored") : t("corp.archived"));
            setArchiving(false);
            await refresh();
        }
        catch (err) {
            toast.error(corpError(err, kind));
        }
        finally {
            setBusy(false);
        }
    };
    const relatedCount = q.data?.related.reduce((s, r) => s + r.rows.length, 0) ?? 0;
    return (_jsxs(Drawer, { open: !!target, onClose: close, width: "max-w-2xl", title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [stack.length > 1 && (_jsx(Button, { size: "icon", variant: "ghost", className: "-ml-2 size-8", onClick: back, title: t("corp.back"), children: _jsx(ArrowLeft, { className: "size-4" }) })), row?._title ?? (kind ? kindSingular(kind) : ""), row?.archived && _jsx(Badge, { tone: "red", children: t("corp.archivedBadge") })] }), subtitle: kind ? kindSingular(kind) : undefined, actions: row &&
            kind && (_jsxs(_Fragment, { children: [!row.archived && (_jsx(Button, { size: "sm", icon: _jsx(Pencil, { className: "size-3.5" }), onClick: () => setEditing(true), children: t("corp.edit") })), _jsx(Button, { size: "sm", variant: "ghost", className: row.archived ? "" : "text-rose-500", icon: row.archived ? _jsx(ArchiveRestore, { className: "size-3.5" }) : _jsx(Archive, { className: "size-3.5" }), onClick: () => (row.archived ? toggleArchive("") : setArchiving(true)), loading: busy && !!row.archived, children: row.archived ? t("corp.restore") : t("corp.archive") })] })), children: [q.isLoading || !kind ? (_jsxs("div", { className: "space-y-3", children: [_jsx(Skeleton, { className: "h-10 w-1/2" }), _jsx(Skeleton, { className: "h-64" })] })) : q.error ? (_jsx(ErrorState, { error: q.error, onRetry: () => q.refetch() })) : !row ? (_jsx(ErrorState, { error: new Error(t("core.err.corpNotFound")) })) : (_jsxs("div", { className: "space-y-4", children: [row.archived && row.archiveReason && _jsx("p", { className: "rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400", children: row.archiveReason }), _jsx(Segmented, { value: tab, onChange: setTab, options: [
                            { value: "details", label: t("corp.tab.details") },
                            { value: "files", label: t("corp.file.title"), count: row.files.length },
                            ...(relatedCount ? [{ value: "related", label: t("corp.tab.related"), count: relatedCount }] : []),
                            { value: "history", label: t("corp.tab.history"), count: q.data?.history.length },
                        ] }), tab === "details" && _jsx(Details, { kind: kind, row: row, onOpen: openRef }), tab === "files" && _jsx(Files, { kind: kind.kind, row: row, readOnly: row.archived }), tab === "related" && (_jsx(Related, { schema: schema, related: q.data?.related ?? [], onOpen: openRef, onAdd: row.archived ? undefined : (k, field) => setAdding({ kind: k, preset: { [field]: row.id } }) })), tab === "history" && _jsx(HistoryList, { items: q.data?.history ?? [], schema: schema })] })), kind && row && _jsx(RecordForm, { open: editing, onClose: () => setEditing(false), kind: kind, schema: schema, row: row }), adding && _jsx(RecordForm, { open: true, onClose: () => setAdding(null), kind: adding.kind, schema: schema, preset: adding.preset }), _jsx(ConfirmDialog, { open: archiving, onClose: () => setArchiving(false), onConfirm: toggleArchive, loading: busy, tone: "danger", withReason: true, title: t("corp.archiveTitle", { name: row?._title ?? "" }), description: t("corp.archiveDesc"), confirmLabel: t("corp.archive") })] }));
}
