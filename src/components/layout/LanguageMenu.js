import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Check, Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LANGUAGES, t, useLang } from "@/i18n";
import { cn } from "@/lib/utils";
/** Header madhla bhasha dropdown — EN / हिं / मरा / ગુ. */
export function LanguageMenu() {
    const [lang, setLang] = useLang();
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    const current = LANGUAGES.find((l) => l.code === lang);
    useEffect(() => {
        if (!open)
            return;
        const close = (e) => !box.current?.contains(e.target) && setOpen(false);
        const esc = (e) => e.key === "Escape" && setOpen(false);
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", esc);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", esc);
        };
    }, [open]);
    return (_jsxs("div", { ref: box, className: "relative", children: [_jsxs("button", { onClick: () => setOpen((o) => !o), title: t("shell.language"), "aria-label": t("shell.language"), className: "flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-text", children: [_jsx(Languages, { className: "size-4" }), current.short] }), open && (_jsx("div", { className: "animate-pop absolute top-full right-0 z-40 mt-2 w-44 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-pop", children: LANGUAGES.map((l) => (_jsxs("button", { onClick: () => {
                        setOpen(false);
                        setLang(l.code);
                    }, className: cn("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-surface-2", l.code === lang && "text-accent"), children: [_jsx("span", { className: "w-8 text-[11px] font-semibold text-muted", children: l.short }), _jsx("span", { className: "flex-1", children: l.label }), l.code === lang && _jsx(Check, { className: "size-4" })] }, l.code))) }))] }));
}
