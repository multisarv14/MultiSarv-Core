import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Check, Crown, KeyRound, LayoutGrid, RotateCcw, Search, Sparkles, Users as UsersIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader } from "@/components/ui/data";
import { Avatar, Badge, Button, Card, EmptyState, Input, Skeleton } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { AccessMatrix, ModuleMatrix, useAdmins } from "./admins";
const key = (a) => JSON.stringify(Object.keys(a)
    .filter((id) => a[id]?.length)
    .sort()
    .map((id) => [id, [...a[id]].sort()]));
/** Settings → Module Access: admin nivda, tyala project ani menu access dya. */
export function ModuleAccess() {
    const { admins } = useAdmins();
    const [params, setParams] = useSearchParams();
    const [q, setQ] = useState("");
    const [draft, setDraft] = useState({});
    const [modules, setModules] = useState({});
    const [saving, setSaving] = useState(false);
    const selectedId = params.get("admin") ?? admins?.find((a) => a.role !== "superAdmin")?.uid ?? admins?.[0]?.uid;
    const selected = admins?.find((a) => a.uid === selectedId) ?? null;
    const savedKey = selected ? key(selected.projects) + key(selected.modules) : "";
    // Dusra admin nivadla (kinva server var badalla) ki draft taja.
    useEffect(() => {
        if (selected) {
            setDraft(structuredClone(selected.projects));
            setModules(structuredClone(selected.modules));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selected?.uid, savedKey]);
    const list = useMemo(() => {
        const term = q.trim().toLowerCase();
        return (admins ?? []).filter((a) => !term || a.name.toLowerCase().includes(term) || a.email.includes(term));
    }, [admins, q]);
    const dirty = !!selected && key(draft) + key(modules) !== savedKey;
    const save = async () => {
        if (!selected)
            return;
        setSaving(true);
        try {
            await callCore("updateAdmin", { uid: selected.uid, projects: draft, modules });
            toast.success(t("access.admins.saved", { name: selected.name }));
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSaving(false);
        }
    };
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.access"), description: t("master.access.subtitle") }), !admins ? (_jsxs("div", { className: "grid gap-4 lg:grid-cols-[300px_1fr]", children: [_jsx(Skeleton, { className: "h-80 rounded-2xl" }), _jsx(Skeleton, { className: "h-80 rounded-2xl" })] })) : admins.length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(UsersIcon, { className: "size-5" }), title: t("access.admins.empty"), action: _jsx(Link, { to: "/settings/users", children: _jsx(Button, { size: "sm", variant: "primary", children: t("access.admins.add") }) }) }) })) : (_jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[300px_1fr]", children: [_jsxs(Card, { className: "p-2 lg:sticky lg:top-20", children: [_jsx("div", { className: "p-1.5", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("access.admins.search"), value: q, onChange: (e) => setQ(e.target.value) }) }), _jsx("ul", { className: "max-h-[40dvh] space-y-0.5 lg:max-h-[60vh] overflow-y-auto", children: list.map((a) => {
                                    const active = a.uid === selected?.uid;
                                    const count = [...Object.values(a.projects), ...Object.values(a.modules)].reduce((n, m) => n + (m?.length ?? 0), 0);
                                    return (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => setParams({ admin: a.uid }, { replace: true }), className: cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition", active ? "bg-accent/10" : "hover:bg-surface-2", !a.active && "opacity-60"), children: [_jsx(Avatar, { name: a.name || a.email, seed: a.uid, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: cn("block truncate text-sm font-medium", active && "text-accent"), children: a.name }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: a.email })] }), a.role === "superAdmin" ? (_jsx(Crown, { className: "size-3.5 shrink-0 text-violet-500" })) : (_jsx("span", { className: "text-[11px] text-muted tabular", children: count }))] }) }, a.uid));
                                }) })] }), selected && (_jsxs(Card, { className: "animate-pop p-5", children: [_jsxs("div", { className: "mb-5 flex flex-wrap items-center gap-3", children: [_jsx(Avatar, { name: selected.name || selected.email, seed: selected.uid }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("p", { className: "truncate font-semibold", children: selected.name }), selected.role === "superAdmin" ? (_jsxs(Badge, { tone: "violet", children: [_jsx(Crown, { className: "size-3" }), " ", t("access.role.superAdmin")] })) : (_jsx(Badge, { tone: "blue", children: t("access.role.admin") })), !selected.active && _jsx(Badge, { tone: "red", children: t("access.filter.disabled") })] }), _jsx("p", { className: "truncate text-xs text-muted", children: selected.email })] })] }), selected.role === "superAdmin" ? (_jsxs("div", { className: "flex items-center gap-3 rounded-xl border border-dashed border-violet-500/40 bg-violet-500/5 p-4 text-sm", children: [_jsx(Sparkles, { className: "size-5 shrink-0 text-violet-500" }), t("access.editor.superAll")] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mb-3 flex items-baseline justify-between gap-3", children: [_jsxs("span", { className: "flex items-center gap-1.5 text-xs font-medium", children: [_jsx(LayoutGrid, { className: "size-3.5" }), " ", t("master.access.modules")] }), _jsx("span", { className: "text-[11px] text-muted", children: t("master.access.modulesHint") })] }), _jsx(ModuleMatrix, { value: modules, onChange: setModules }), _jsxs("div", { className: "mt-6 mb-3 flex items-baseline justify-between gap-3", children: [_jsxs("span", { className: "flex items-center gap-1.5 text-xs font-medium", children: [_jsx(KeyRound, { className: "size-3.5" }), " ", t("access.editor.access")] }), _jsx("span", { className: "text-[11px] text-muted", children: t("access.editor.accessHint") })] }), _jsx(AccessMatrix, { value: draft, onChange: setDraft }), _jsxs("div", { className: "mt-5 flex items-center justify-end gap-2", children: [dirty && _jsx("span", { className: "mr-auto text-xs text-amber-600 dark:text-amber-400", children: t("master.access.unsaved") }), _jsx(Button, { icon: _jsx(RotateCcw, { className: "size-3.5" }), disabled: !dirty || saving, onClick: () => {
                                                    setDraft(structuredClone(selected.projects));
                                                    setModules(structuredClone(selected.modules));
                                                }, children: t("master.access.reset") }), _jsx(Button, { variant: "primary", icon: _jsx(Check, { className: "size-4" }), loading: saving, disabled: !dirty, onClick: save, children: t("act.save") })] })] }))] }, selected.uid))] }))] }));
}
