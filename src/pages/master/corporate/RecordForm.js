import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { corpError, fieldLabel, kindSingular, optionLabel, saveCorpRecord, useCorpOptions, useCorpRefresh } from "@/api/corporate";
import { Modal } from "@/components/ui/overlay";
import { Button, Input, Label, Select, Textarea, Toggle } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { isVisible, patternExample, validate } from "./shared";
/** Record → form (sagle fields, rikame ""). */
function toForm(kind, row, preset) {
    const out = {};
    for (const f of kind.fields) {
        const v = row?.[f.key] ?? preset?.[f.key];
        out[f.key] = f.type === "bool" ? v === true : v == null ? "" : String(v);
    }
    // Navin record — status sarkhya required select la pahila option.
    if (!row) {
        for (const f of kind.fields)
            if (f.type === "select" && f.required && !out[f.key] && f.options?.length)
                out[f.key] = f.options[0].value;
    }
    return out;
}
function RefSelect({ field, value, onChange }) {
    const { data, isLoading } = useCorpOptions(field.ref);
    return (_jsxs(Select, { value: value, onChange: (e) => onChange(e.target.value), disabled: isLoading, children: [_jsx("option", { value: "", children: isLoading ? t("corp.loading") : t("corp.form.pick") }), (data ?? []).map((o) => (_jsx("option", { value: o.id, children: o.title }, o.id)))] }));
}
function Control({ field, value, onChange, invalid }) {
    const ring = invalid ? "border-rose-400 focus:border-rose-500 focus:ring-rose-500/20" : "";
    const s = String(value ?? "");
    switch (field.type) {
        case "textarea":
            return _jsx(Textarea, { className: cn(ring, field.max && field.max > 5000 && "min-h-40"), value: s, maxLength: field.max ?? 5000, onChange: (e) => onChange(e.target.value) });
        case "select":
            return (_jsxs(Select, { className: ring, value: s, onChange: (e) => onChange(e.target.value), children: [!field.required && _jsx("option", { value: "", children: "\u2014" }), field.options?.map((o) => (_jsx("option", { value: o.value, children: optionLabel(field, o.value) }, o.value)))] }));
        case "bool":
            return (_jsx("div", { className: "flex h-9 items-center", children: _jsx(Toggle, { checked: value === true, onChange: onChange }) }));
        case "ref":
            return _jsx(RefSelect, { field: field, value: s, onChange: onChange });
        case "date":
            return _jsx(Input, { type: "date", className: ring, value: s, onChange: (e) => onChange(e.target.value) });
        case "number":
        case "money":
        case "percent":
            return (_jsx(Input, { inputMode: "decimal", className: cn("tabular", ring), value: s, placeholder: field.type === "money" ? "₹" : field.type === "percent" ? "%" : undefined, onChange: (e) => onChange(e.target.value.replace(/[^\d.,]/g, "")) }));
        default:
            return (_jsx(Input, { type: field.type === "email" ? "email" : "text", inputMode: field.type === "phone" ? "tel" : undefined, className: cn(field.pattern && "font-mono uppercase", ring), value: s, maxLength: field.max ?? 300, placeholder: field.pattern ? patternExample(field.pattern) : undefined, onChange: (e) => onChange(field.pattern ? e.target.value.toUpperCase() : e.target.value) }));
    }
}
/** Navin / edit — schema varun form; server pan hech tapasto. */
export function RecordForm({ open, onClose, kind, schema, row, preset, onSaved, }) {
    const [form, setForm] = useState(() => toForm(kind, row, preset));
    const [touched, setTouched] = useState(false);
    const [saving, setSaving] = useState(false);
    const refresh = useCorpRefresh();
    useEffect(() => {
        if (open) {
            setForm(toForm(kind, row, preset));
            setTouched(false);
        }
    }, [open, kind.kind, row?.id]);
    const visible = kind.fields.filter((f) => isVisible(kind.kind, f, form));
    const errors = useMemo(() => Object.fromEntries(visible.map((f) => [f.key, validate(f, form[f.key], schema)]).filter(([, e]) => e)), [visible, form, schema]);
    const valid = Object.keys(errors).length === 0;
    const save = async () => {
        setTouched(true);
        if (!valid)
            return;
        setSaving(true);
        try {
            const data = {};
            for (const f of kind.fields) {
                const v = form[f.key];
                if (!isVisible(kind.kind, f, form))
                    data[f.key] = f.type === "bool" ? false : null;
                else if (["number", "money", "percent"].includes(f.type))
                    data[f.key] = v === "" ? null : Number(String(v).replace(/,/g, ""));
                else
                    data[f.key] = typeof v === "string" ? v.trim() || null : v;
            }
            const res = await saveCorpRecord(kind.kind, kind.singleton ? null : (row?.id ?? null), data);
            toast.success(res.changed === false ? t("corp.form.noChanges") : t("corp.form.saved"));
            if (res.nextId)
                toast.info(t("corp.form.nextCreated"));
            await refresh();
            onSaved?.(res.id);
            onClose();
        }
        catch (err) {
            toast.error(corpError(err, kind));
        }
        finally {
            setSaving(false);
        }
    };
    const wide = (f) => f.type === "textarea";
    return (_jsxs(Modal, { open: open, onClose: saving ? () => { } : onClose, size: "lg", title: row || kind.singleton ? t("corp.form.edit", { name: kindSingular(kind) }) : t("corp.form.new", { name: kindSingular(kind) }), description: row?._title, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: saving, children: t("act.cancel") }), _jsx(Button, { variant: "primary", icon: _jsx(Check, { className: "size-4" }), loading: saving, onClick: save, children: t("act.save") })] }), children: [_jsx("div", { className: "grid gap-4 sm:grid-cols-2", children: visible.map((f) => {
                    const err = touched ? errors[f.key] : null;
                    return (_jsxs("div", { className: cn(wide(f) && "sm:col-span-2"), children: [_jsxs(Label, { hint: err ? _jsx("span", { className: "text-rose-500", children: err }) : f.hint, children: [fieldLabel(f), f.required && f.type !== "bool" && _jsx("span", { className: "ml-0.5 text-rose-500", children: "*" })] }), _jsx(Control, { field: f, value: form[f.key], invalid: !!err, onChange: (v) => setForm((x) => ({ ...x, [f.key]: v })) })] }, f.key));
                }) }), touched && !valid && _jsx("p", { className: "mt-4 text-xs text-rose-500", children: t("corp.form.fix") })] }));
}
