import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Image, MessageSquareWarning, PencilLine } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { blobSrc, listComplaints, TICKET_STATUSES, updateComplaintStatus } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Lightbox, Modal } from "@/components/ui/overlay";
import { Badge, Button, EmptyState, Label, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { matches, SearchBox, TicketBadge, ticketLabel } from "./parts";
import { enumLabel, useSociety, useSocietyQuery } from "./state";
function UpdateDialog({ complaint, onClose }) {
    const { project } = useProject();
    const { current } = useSociety();
    const qc = useQueryClient();
    const [status, setStatus] = useState("OPEN");
    const [notes, setNotes] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!complaint)
            return;
        setStatus(complaint.status);
        setNotes("");
    }, [complaint]);
    const save = async () => {
        if (!complaint || !current)
            return;
        setBusy(true);
        try {
            await updateComplaintStatus(project, current.code, complaint, status, notes);
            toast.success(t("soc.complaints.updated"));
            qc.invalidateQueries({ queryKey: [project.id, "soc", current.code] });
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(Modal, { open: !!complaint, onClose: busy ? () => { } : onClose, title: t("soc.complaints.update"), description: complaint ? `#${complaint.id} · ${complaint.flatNumber} · ${enumLabel(complaint.category)}` : undefined, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, onClick: save, children: t("act.save") })] }), children: [complaint && _jsx("p", { className: "mb-4 rounded-lg bg-surface-2/60 p-3 text-sm whitespace-pre-line", children: complaint.description }), _jsx(Label, { children: t("soc.col.status") }), _jsx(Select, { value: status, onChange: (e) => setStatus(e.target.value), children: TICKET_STATUSES.map((s) => (_jsx("option", { value: s, children: ticketLabel(s) }, s))) }), _jsxs("div", { className: "mt-4", children: [_jsx(Label, { hint: complaint?.resolutionNotes ? t("soc.complaints.notesKeep") : undefined, children: t("soc.complaints.notes") }), _jsx(Textarea, { className: "min-h-24", value: notes, maxLength: 1000, placeholder: complaint?.resolutionNotes || t("soc.complaints.notesPlaceholder"), onChange: (e) => setNotes(e.target.value) })] })] }));
}
export function Complaints() {
    const { menus } = useProject();
    const list = useSocietyQuery("complaints", listComplaints);
    const [status, setStatus] = useState("all");
    const [q, setQ] = useState("");
    const [editing, setEditing] = useState(null);
    const [photo, setPhoto] = useState(null);
    const canEdit = allows(menus, "complaints");
    const all = list.data ?? [];
    const rows = all.filter((c) => (status === "all" || c.status === status) && matches(q, c.flatNumber, c.residentName, c.description, c.id));
    const columns = [
        {
            key: "id",
            header: "#",
            cell: (c) => (_jsxs("div", { children: [_jsxs("p", { className: "font-mono text-xs", children: ["#", c.id] }), _jsx("p", { className: "text-[11px] whitespace-nowrap text-muted", children: c.filedDate })] })),
        },
        {
            key: "flat",
            header: t("soc.col.flat"),
            cell: (c) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "font-mono font-semibold", children: c.flatNumber }), _jsx("p", { className: "truncate text-[11px] text-muted", children: c.residentName })] })),
        },
        {
            key: "issue",
            header: t("soc.col.issue"),
            cell: (c) => (_jsxs("div", { className: "min-w-0 max-w-sm", children: [_jsx(Badge, { children: enumLabel(c.category) }), _jsx("p", { className: "mt-1 line-clamp-2 text-xs", children: c.description }), c.resolutionNotes && _jsxs("p", { className: "mt-1 line-clamp-1 text-[11px] text-muted", children: ["\u21B3 ", c.resolutionNotes] })] })),
        },
        { key: "status", header: t("soc.col.status"), cell: (c) => _jsx(TicketBadge, { status: c.status }) },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (c) => (_jsxs("div", { className: "flex justify-end gap-1", children: [c.attachment && (_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("soc.complaints.photo"), onClick: () => setPhoto(blobSrc(c.attachment)), children: _jsx(Image, { className: "size-4" }) })), canEdit && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(PencilLine, { className: "size-3.5" }), onClick: () => setEditing(c), children: t("soc.complaints.update") }))] })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.complaints"), description: t("soc.complaints.desc"), actions: _jsx(SearchBox, { value: q, onChange: setQ, placeholder: t("soc.complaints.search") }) }), _jsx(Segmented, { className: "mb-3", value: status, onChange: setStatus, options: [
                    { value: "all", label: t("soc.filter.all"), count: all.length },
                    ...TICKET_STATUSES.map((s) => ({ value: s, label: ticketLabel(s), count: all.filter((c) => c.status === s).length })),
                ] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (c) => c.docId, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(MessageSquareWarning, { className: "size-5" }), title: t("soc.complaints.empty") }) })), _jsx(UpdateDialog, { complaint: editing, onClose: () => setEditing(null) }), _jsx(Lightbox, { src: photo, onClose: () => setPhoto(null) })] }));
}
