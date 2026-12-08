import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, UserCog, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { changeRoles, isPin, listResidents, listRoles, MEMBER_ROLES, resetResidentPin, STAFF_ROLES, } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, EmptyState, Input, Label, Segmented, Select } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { money } from "@/lib/format";
import { cn, downloadCsv } from "@/lib/utils";
import { matches, roleGroup, SearchBox, SocietyRoleBadge, Totals } from "./parts";
import { roleName } from "./Roles";
import { enumLabel, useSociety, useSocietyQuery } from "./state";
/** Picker value: built-in role (`SECRETARY`) kinva society role (`custom:<id>`). */
const CUSTOM = "custom:";
/**
 * Member / staff cha role tyach record var badalto — member ani staff kadhich ekmekat
 * badlat nahit (duplicate record nako). Chairman navin konala kela tar juna chairman
 * kay hoil te vicharto, mhanje society la nehmi ek chairman rahto.
 */
function RoleDialog({ resident, all, onClose }) {
    const { project } = useProject();
    const { current } = useSociety();
    const me = useAdmin();
    const qc = useQueryClient();
    const roles = useSocietyQuery("roles", listRoles);
    const [pick, setPick] = useState("");
    const [prevRole, setPrevRole] = useState("COMMITTEE");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!resident)
            return;
        setPick(resident.customRoleId ? CUSTOM + resident.customRoleId : resident.role);
        setPrevRole("COMMITTEE");
    }, [resident]);
    if (!resident)
        return _jsx(Modal, { open: false, onClose: onClose, title: "" });
    const isStaff = STAFF_ROLES.includes(resident.role);
    const custom = pick.startsWith(CUSTOM) ? (roles.data ?? []).find((r) => r.id === pick.slice(CUSTOM.length)) ?? null : null;
    const role = custom?.baseRole ?? pick;
    const sitting = all.filter((r) => r.role === "CHAIRMAN" && r.docId !== resident.docId);
    const becomingChairman = role === "CHAIRMAN" && resident.role !== "CHAIRMAN";
    const losingChairman = resident.role === "CHAIRMAN" && role !== "CHAIRMAN";
    const vacant = !isStaff && !resident.ownerName.trim() && role !== "RESIDENT";
    const unchanged = role === resident.role && (custom?.id ?? "") === resident.customRoleId;
    const problem = vacant
        ? t("soc.role.vacant")
        : losingChairman && sitting.length === 0
            ? t("soc.role.chairmanKeep")
            : unchanged
                ? t("soc.role.unchanged")
                : null;
    const save = async () => {
        if (!current || problem)
            return;
        setBusy(true);
        try {
            const changes = [{ resident, role, custom }];
            if (becomingChairman)
                for (const c of sitting)
                    changes.push({ resident: c, role: prevRole, custom: null });
            await changeRoles(project, current.code, changes, me.email);
            toast.success(t("soc.role.changed", { flat: resident.flatNumber }));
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
    return (_jsxs(Modal, { open: true, onClose: busy ? () => { } : onClose, size: "sm", title: t("soc.role.change"), description: `${resident.flatNumber} · ${resident.ownerName || "—"}`, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !!problem, onClick: save, children: t("act.save") })] }), children: [_jsxs("p", { className: "mb-3 text-xs text-muted", children: [t("soc.role.current"), ": ", _jsx("span", { className: "font-medium text-text", children: roleName(resident.role, resident.customRoleName) })] }), _jsx(Label, { children: t("soc.role.new") }), _jsxs(Select, { value: pick, onChange: (e) => setPick(e.target.value), children: [(isStaff ? STAFF_ROLES : MEMBER_ROLES).map((r) => (_jsx("option", { value: r, children: enumLabel(r) }, r))), isStaff &&
                        (roles.data ?? [])
                            .filter((r) => r.isActive || r.id === resident.customRoleId)
                            .map((r) => (_jsx("option", { value: CUSTOM + r.id, children: r.name }, r.id)))] }), becomingChairman &&
                sitting.map((c) => (_jsxs("div", { className: "mt-4", children: [_jsx(Label, { children: t("soc.role.chairmanHandover", { name: c.ownerName, flat: c.flatNumber }) }), _jsx(Select, { value: prevRole, onChange: (e) => setPrevRole(e.target.value), children: MEMBER_ROLES.filter((r) => r !== "CHAIRMAN").map((r) => (_jsx("option", { value: r, children: enumLabel(r) }, r))) })] }, c.docId))), problem && !unchanged && _jsx("p", { className: "mt-3 text-xs text-rose-600 dark:text-rose-400", children: problem }), _jsx("p", { className: "mt-3 text-xs text-muted", children: t("soc.role.sync") })] }));
}
function PinDialog({ resident, onClose }) {
    const { project } = useProject();
    const { current } = useSociety();
    const qc = useQueryClient();
    const [pin, setPin] = useState("");
    const [busy, setBusy] = useState(false);
    const close = () => {
        if (busy)
            return;
        setPin("");
        onClose();
    };
    const save = async () => {
        if (!resident || !current || !isPin(pin))
            return;
        setBusy(true);
        try {
            await resetResidentPin(project, current.code, resident, pin);
            toast.success(t("soc.pin.done", { flat: resident.flatNumber }));
            qc.invalidateQueries({ queryKey: [project.id, "soc", current.code, "residents"] });
            setPin("");
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(Modal, { open: !!resident, onClose: close, size: "sm", title: t("soc.pin.title"), description: resident ? `${resident.flatNumber} · ${resident.ownerName}` : undefined, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: close, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !isPin(pin), onClick: save, children: t("soc.pin.save") })] }), children: [_jsx(Label, { hint: t("soc.pin.hint"), children: t("soc.pin.label") }), _jsx(Input, { autoFocus: true, inputMode: "numeric", maxLength: 4, className: "font-mono tracking-[0.5em]", value: pin, onChange: (e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4)), onKeyDown: (e) => e.key === "Enter" && save() }), _jsx("p", { className: "mt-3 text-xs text-muted", children: t("soc.pin.note") })] }));
}
export function Residents() {
    const { menus } = useProject();
    const list = useSocietyQuery("residents", listResidents);
    const [q, setQ] = useState("");
    const [group, setGroup] = useState("all");
    const [pinFor, setPinFor] = useState(null);
    const [roleFor, setRoleFor] = useState(null);
    const canEdit = allows(menus, "residents");
    const canChangeRole = allows(menus, "roles");
    const all = list.data ?? [];
    const rows = all.filter((r) => (group === "all" || roleGroup(r.role) === group) && matches(q, r.flatNumber, r.ownerName, r.tenantName, r.contactNumber, r.wing));
    const countOf = (g) => all.filter((r) => roleGroup(r.role) === g).length;
    const columns = [
        {
            key: "flat",
            header: t("soc.col.flat"),
            cell: (r) => (_jsxs("div", { children: [_jsx("p", { className: "font-mono font-semibold", children: r.flatNumber }), _jsx("p", { className: "text-[11px] text-muted", children: [r.wing, r.unitType].filter(Boolean).join(" · ") })] })),
        },
        {
            key: "name",
            header: t("soc.col.name"),
            cell: (r) => (_jsxs("div", { className: "flex min-w-0 items-center gap-2.5", children: [_jsx(Avatar, { name: r.ownerName, seed: r.docId, size: "sm" }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: r.ownerName || "—" }), r.tenantName && _jsxs("p", { className: "truncate text-[11px] text-muted", children: [t("soc.col.tenant"), ": ", r.tenantName] }), r.staffDesignation && _jsx("p", { className: "truncate text-[11px] text-muted", children: r.staffDesignation })] })] })),
        },
        {
            key: "role",
            header: t("soc.col.role"),
            cell: (r) => (_jsxs("div", { className: "flex flex-wrap gap-1", children: [_jsx(SocietyRoleBadge, { role: r.role, label: r.customRoleName || undefined }), !r.isActive && _jsx(Badge, { tone: "red", children: t("soc.inactive") })] })),
        },
        { key: "phone", header: t("soc.col.phone"), hideSm: true, cell: (r) => _jsx("span", { className: "font-mono text-xs", children: r.contactNumber || "—" }) },
        {
            key: "dues",
            header: t("soc.col.dues"),
            cell: (r) => (_jsx("span", { className: cn("font-semibold tabular", r.balanceDue > 0 && "text-rose-600 dark:text-rose-400"), children: money(r.balanceDue) })),
        },
        {
            key: "pin",
            header: t("soc.col.login"),
            hideSm: true,
            cell: (r) => r.hasPin ? _jsx(Badge, { tone: "green", children: t("soc.pin.set") }) : _jsx(Badge, { tone: "amber", children: t("soc.pin.notSet") }),
        },
        ...(canEdit || canChangeRole
            ? [
                {
                    key: "act",
                    header: "",
                    className: "text-right",
                    cell: (r) => (_jsxs("div", { className: "flex justify-end gap-1", children: [canChangeRole && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(UserCog, { className: "size-3.5" }), onClick: () => setRoleFor(r), children: t("soc.role.change") })), canEdit && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(KeyRound, { className: "size-3.5" }), onClick: () => setPinFor(r), children: t("soc.pin.reset") }))] })),
                },
            ]
            : []),
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.residents"), description: t("soc.residents.desc"), actions: _jsxs(_Fragment, { children: [_jsx(SearchBox, { value: q, onChange: setQ, placeholder: t("soc.residents.search") }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("residents.csv", rows.map((r) => ({
                                flat: r.flatNumber,
                                wing: r.wing,
                                owner: r.ownerName,
                                tenant: r.tenantName,
                                role: r.customRoleName || r.role,
                                phone: r.contactNumber,
                                email: r.email,
                                unitType: r.unitType,
                                parking: r.parkingSlot,
                                family: r.familyMemberCount,
                                balanceDue: r.balanceDue,
                                advance: r.advanceBalance,
                            }))), children: "CSV" })] }) }), _jsx(Totals, { items: [
                    { label: t("soc.stat.members"), value: all.length },
                    { label: t("soc.group.committee"), value: countOf("committee") },
                    { label: t("soc.group.staff"), value: countOf("staff") },
                    {
                        label: t("soc.stat.dues"),
                        value: money(all.reduce((n, r) => n + r.balanceDue, 0)),
                        tone: "text-rose-600 dark:text-rose-400",
                    },
                ] }), _jsx(Segmented, { className: "mb-3", value: group, onChange: setGroup, options: [
                    { value: "all", label: t("soc.filter.all"), count: all.length },
                    { value: "committee", label: t("soc.group.committee"), count: countOf("committee") },
                    { value: "members", label: t("soc.group.members"), count: countOf("members") },
                    { value: "staff", label: t("soc.group.staff"), count: countOf("staff") },
                ] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (r) => r.docId, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Users, { className: "size-5" }), title: t("soc.residents.empty") }) })), _jsx(PinDialog, { resident: pinFor, onClose: () => setPinFor(null) }), _jsx(RoleDialog, { resident: roleFor, all: all, onClose: () => setRoleFor(null) })] }));
}
