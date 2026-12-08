import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Building2, Check, Globe, ImagePlus, Mail, MapPin, Phone, ReceiptText, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { Button, Card, CardHeader, Input, Label, Skeleton, Textarea } from "@/components/ui/primitives";
import { EMPTY_COMPANY, saveCompany, useCompany } from "@/context/company";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { shrinkImage } from "@/lib/image";
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
function Field({ label, hint, error, children }) {
    return (_jsxs("div", { children: [_jsx(Label, { hint: error ? _jsx("span", { className: "text-rose-500", children: error }) : hint, children: label }), children] }));
}
/** Settings → Company Profile: naav, logo, patta, samparka, GST / PAN. */
export function CompanyProfile() {
    const me = useAdmin();
    const saved = useCompany();
    const [form, setForm] = useState(EMPTY_COMPANY);
    const [saving, setSaving] = useState(false);
    const file = useRef(null);
    useEffect(() => {
        if (saved)
            setForm(saved);
    }, [saved]);
    const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
    const dirty = !!saved && JSON.stringify(form) !== JSON.stringify(saved);
    const errors = {
        gstin: form.gstin && !GSTIN.test(form.gstin) ? t("master.company.badGstin") : null,
        pan: form.pan && !PAN.test(form.pan) ? t("master.company.badPan") : null,
        email: form.email && !/^\S+@\S+\.\S+$/.test(form.email) ? t("core.err.badEmail") : null,
    };
    const valid = form.name.trim().length >= 2 && !errors.gstin && !errors.pan && !errors.email;
    const pickLogo = async (f) => {
        if (!f)
            return;
        try {
            set("logo", await shrinkImage(f));
        }
        catch {
            toast.error(t("master.company.logoType"));
        }
    };
    const save = async () => {
        setSaving(true);
        try {
            const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
            await saveCompany(clean, me.uid);
            toast.success(t("master.company.saved"));
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSaving(false);
        }
    };
    if (!saved) {
        return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.company"), description: t("master.company.subtitle") }), _jsx(Skeleton, { className: "h-96 rounded-2xl" })] }));
    }
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("master.nav.company"), description: t("master.company.subtitle"), actions: _jsx(Button, { variant: "primary", icon: _jsx(Check, { className: "size-4" }), loading: saving, disabled: !dirty || !valid, onClick: save, children: t("act.save") }) }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[320px_1fr]", children: [_jsxs(Card, { className: "animate-rise p-5 text-center lg:sticky lg:top-20", children: [_jsxs("button", { type: "button", onClick: () => file.current?.click(), className: "group relative mx-auto flex size-32 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-surface-2/50 transition hover:border-accent/50", children: [form.logo ? (_jsx("img", { src: form.logo, alt: "", className: "size-full object-contain p-2" })) : (_jsx(ImagePlus, { className: "size-8 text-muted transition group-hover:scale-110 group-hover:text-accent" })), _jsx("span", { className: "absolute inset-x-0 bottom-0 bg-black/55 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100", children: t("master.company.changeLogo") })] }), _jsx("input", { ref: file, type: "file", accept: "image/*", hidden: true, onChange: (e) => pickLogo(e.target.files?.[0]) }), _jsx("p", { className: "mt-4 truncate text-base font-semibold", children: form.name || t("master.company.namePlaceholder") }), _jsx("p", { className: "truncate text-xs text-muted", children: [form.city, form.state].filter(Boolean).join(", ") || "—" }), _jsx("p", { className: "mt-3 text-[11px] text-muted", children: t("master.company.logoHint") }), form.logo && (_jsx(Button, { size: "sm", variant: "ghost", className: "mt-2 text-rose-500", icon: _jsx(Trash2, { className: "size-3.5" }), onClick: () => set("logo", ""), children: t("master.company.removeLogo") }))] }), _jsxs("div", { className: "space-y-4", children: [_jsxs(Card, { className: "animate-rise", style: rise(1), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(Building2, { className: "size-4" }), " ", t("master.company.basic")] }) }), _jsxs("div", { className: "grid gap-4 px-5 pb-5 sm:grid-cols-2", children: [_jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: t("master.company.name"), children: _jsx(Input, { value: form.name, maxLength: 120, placeholder: t("master.company.namePlaceholder"), onChange: (e) => set("name", e.target.value) }) }) }), _jsx(Field, { label: t("access.login.email"), error: errors.email, children: _jsx(Input, { type: "email", icon: _jsx(Mail, { className: "size-4" }), value: form.email, maxLength: 120, onChange: (e) => set("email", e.target.value), placeholder: "info@company.com" }) }), _jsx(Field, { label: t("master.company.phone"), children: _jsx(Input, { inputMode: "tel", icon: _jsx(Phone, { className: "size-4" }), value: form.phone, maxLength: 20, onChange: (e) => set("phone", e.target.value), placeholder: "+91 98XXXXXXXX" }) }), _jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: t("master.company.website"), children: _jsx(Input, { icon: _jsx(Globe, { className: "size-4" }), value: form.website, maxLength: 200, onChange: (e) => set("website", e.target.value), placeholder: "https://company.com" }) }) })] })] }), _jsxs(Card, { className: "animate-rise", style: rise(2), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(MapPin, { className: "size-4" }), " ", t("master.company.address")] }) }), _jsxs("div", { className: "grid gap-4 px-5 pb-5 sm:grid-cols-2", children: [_jsx("div", { className: "sm:col-span-2", children: _jsx(Field, { label: t("master.company.street"), children: _jsx(Textarea, { className: "min-h-20", value: form.address, maxLength: 300, onChange: (e) => set("address", e.target.value) }) }) }), _jsx(Field, { label: t("master.company.city"), children: _jsx(Input, { value: form.city, maxLength: 60, onChange: (e) => set("city", e.target.value) }) }), _jsx(Field, { label: t("master.company.state"), children: _jsx(Input, { value: form.state, maxLength: 60, onChange: (e) => set("state", e.target.value) }) }), _jsx(Field, { label: t("master.company.pincode"), children: _jsx(Input, { inputMode: "numeric", value: form.pincode, maxLength: 10, onChange: (e) => set("pincode", e.target.value.replace(/[^\d]/g, "")) }) }), _jsx(Field, { label: t("master.company.country"), children: _jsx(Input, { value: form.country, maxLength: 60, onChange: (e) => set("country", e.target.value) }) })] })] }), _jsxs(Card, { className: "animate-rise", style: rise(3), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(ReceiptText, { className: "size-4" }), " ", t("master.company.tax")] }), subtitle: t("master.company.taxHint") }), _jsxs("div", { className: "grid gap-4 px-5 pb-5 sm:grid-cols-2", children: [_jsx(Field, { label: "GSTIN", error: errors.gstin, children: _jsx(Input, { className: "font-mono uppercase", value: form.gstin, maxLength: 15, placeholder: "27AAAAA0000A1Z5", onChange: (e) => set("gstin", e.target.value.toUpperCase()) }) }), _jsx(Field, { label: "PAN", error: errors.pan, children: _jsx(Input, { className: "font-mono uppercase", value: form.pan, maxLength: 10, placeholder: "AAAAA0000A", onChange: (e) => set("pan", e.target.value.toUpperCase()) }) })] })] })] })] })] }));
}
