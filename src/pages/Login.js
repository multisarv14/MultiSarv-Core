import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowLeft, Banknote, BadgeCheck, Eye, EyeOff, KeyRound, Layers, Lock, LogIn, Mail, MailCheck, Moon, Settings2, ShieldCheck, Sun, UserCog, Users, } from "lucide-react";
import { Fragment, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { Backdrop } from "@/components/layout/Backdrop";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { rise } from "@/components/ui/motion";
import { Button, Input, Label } from "@/components/ui/primitives";
import { BUILT_IN_PROJECTS } from "@/config/projects";
import { resetPassword, signIn, signOutAll, useSession } from "@/context/session";
import { useTheme } from "@/context/theme";
import { LANGUAGES, t, useLang } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
/** Login aadhi bhasha nivdaychi — chhota segmented picker (Login + MasterHome). */
export function LanguagePicker({ className }) {
    const [lang, setLang] = useLang();
    return (_jsx("div", { role: "group", "aria-label": t("shell.language"), className: cn("inline-flex gap-0.5 rounded-lg bg-surface-2 p-0.5", className), children: LANGUAGES.map((l) => (_jsx("button", { type: "button", title: l.label, "aria-pressed": lang === l.code, onClick: () => setLang(l.code), className: cn("rounded-md px-2 py-1 text-[11px] font-medium transition", lang === l.code ? "bg-surface text-text shadow-card" : "text-muted hover:text-text"), children: l.short }, l.code))) }));
}
/** Madhe Multisarv, bhovti projects ani modules firtat. */
function Orbit() {
    const inner = BUILT_IN_PROJECTS.map((p) => _jsx(ProjectMark, { project: p }, p.id));
    const outer = [Users, BadgeCheck, Banknote, ShieldCheck, Layers, UserCog].map((Icon, i) => (_jsx("span", { className: "flex size-9 items-center justify-center rounded-xl border border-border bg-surface/80 shadow-card backdrop-blur", children: _jsx(Icon, { className: "size-4 text-accent" }) }, i)));
    const ring = (items, radius, speed, reverse = false) => (_jsx("div", { className: cn("absolute inset-0", reverse ? "animate-orbit-reverse" : "animate-orbit"), style: { ["--orbit-speed"]: speed }, children: items.map((item, i) => {
            const angle = (360 / items.length) * i;
            return (_jsx("div", { className: "absolute top-1/2 left-1/2", style: { transform: `rotate(${angle}deg) translateX(${radius}px) rotate(-${angle}deg) translate(-50%, -50%)` }, children: _jsx("div", { className: reverse ? "animate-orbit" : "animate-orbit-reverse", style: { ["--orbit-speed"]: speed }, children: item }) }, i));
        }) }));
    return (_jsxs("div", { className: "relative mx-auto size-[300px]", children: [_jsx("div", { className: "absolute inset-[60px] rounded-full border border-dashed border-accent/30" }), _jsx("div", { className: "absolute inset-0 rounded-full border border-border" }), ring(inner.length ? inner : outer.slice(0, 2), 90, "22s"), ring(outer, 150, "40s", true), _jsxs("div", { className: "absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2", children: [_jsx("span", { className: "animate-pulse-ring absolute inset-0 rounded-2xl bg-accent/30" }), _jsx("span", { className: "relative flex size-16 items-center justify-center rounded-2xl bg-surface shadow-pop", children: _jsx("img", { src: `${import.meta.env.BASE_URL}favicon.svg`, alt: "", className: "size-9" }) })] })] }));
}
function Hero() {
    const points = [
        { icon: KeyRound, text: t("access.hero.point1") },
        { icon: Layers, text: t("access.hero.point2") },
        { icon: ShieldCheck, text: t("access.hero.point3") },
    ];
    return (_jsxs("div", { className: "hidden flex-col justify-center gap-10 lg:flex", children: [_jsxs("div", { className: "animate-rise", children: [_jsx("h2", { className: "max-w-md text-4xl leading-tight font-semibold tracking-tight", children: _jsx("span", { className: "text-shine", children: t("access.hero.title") }) }), _jsx("p", { className: "mt-3 max-w-md text-muted", children: t("access.hero.subtitle") })] }), _jsx(Orbit, {}), _jsx("ul", { className: "space-y-3", children: points.map((p, i) => (_jsxs("li", { className: "animate-rise flex items-center gap-3 text-sm", style: rise(i + 2), children: [_jsx("span", { className: "flex size-8 items-center justify-center rounded-lg bg-accent/10 text-accent", children: _jsx(p.icon, { className: "size-4" }) }), p.text] }, i))) })] }));
}
const Code = ({ children }) => _jsx("code", { className: "rounded bg-surface-2 px-1", children: children });
const fill = (text, nodes) => text.split(/\{(\w+)\}/).map((part, i) => _jsx(Fragment, { children: i % 2 ? nodes[part] : part }, i));
/** Multisarv admin login — email + password (core). Ekda login, sagle projects. */
export function Login() {
    const session = useSession();
    const location = useLocation();
    const { theme, toggle } = useTheme();
    const [mode, setMode] = useState("signIn");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [shakes, setShakes] = useState(0);
    if (session.status === "ready") {
        const from = location.state?.from;
        return _jsx(Navigate, { to: from && from !== "/login" ? from : "/", replace: true });
    }
    const oops = (err) => {
        setError(errorMessage(err));
        setShakes((n) => n + 1);
    };
    const submit = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            if (mode === "reset") {
                await resetPassword(email);
                setMode("sent");
            }
            else {
                await signIn(email, password);
            }
        }
        catch (err) {
            oops(err);
        }
        finally {
            setBusy(false);
        }
    };
    const card = (() => {
        if (session.status === "unconfigured") {
            return (_jsxs("div", { className: "text-center", children: [_jsx("span", { className: "mx-auto flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted", children: _jsx(Settings2, { className: "size-5" }) }), _jsx("h1", { className: "mt-4 text-lg font-semibold", children: t("access.setup.title") }), _jsx("p", { className: "mt-2 text-xs leading-relaxed text-muted", children: fill(t("access.setup.desc"), { key: _jsx(Code, { children: "VITE_CORE_API_KEY" }), env: _jsx(Code, { children: ".env.local" }) }) })] }));
        }
        if (session.status === "noProfile") {
            return (_jsxs("div", { className: "text-center", children: [_jsx("span", { className: "mx-auto flex size-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500", children: _jsx(ShieldCheck, { className: "size-5" }) }), _jsx("h1", { className: "mt-4 text-lg font-semibold", children: t("access.noProfile.title") }), _jsx("p", { className: "mt-2 text-xs leading-relaxed text-muted", children: t("access.noProfile.desc", { email: session.user.email ?? "" }) }), _jsx(Button, { className: "mt-5", size: "sm", onClick: () => signOutAll(), children: t("shell.signOut") })] }));
        }
        if (mode === "sent") {
            return (_jsxs("div", { className: "animate-pop text-center", children: [_jsx("span", { className: "mx-auto flex size-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-500", children: _jsx(MailCheck, { className: "size-5" }) }), _jsx("h1", { className: "mt-4 text-lg font-semibold", children: t("access.reset.sentTitle") }), _jsx("p", { className: "mt-2 text-xs leading-relaxed text-muted", children: t("access.reset.sentDesc", { email }) }), _jsx(Button, { className: "mt-5", size: "sm", icon: _jsx(ArrowLeft, { className: "size-3.5" }), onClick: () => setMode("signIn"), children: t("access.reset.back") })] }));
        }
        return (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mb-6", children: [_jsx("h1", { className: "text-xl font-semibold tracking-tight", children: mode === "reset" ? t("access.reset.title") : t("access.login.title") }), _jsx("p", { className: "mt-1 text-xs text-muted", children: mode === "reset" ? t("access.reset.subtitle") : t("access.login.subtitle") })] }), _jsxs("form", { onSubmit: submit, className: "space-y-4", children: [_jsxs("div", { children: [_jsx(Label, { children: t("access.login.email") }), _jsx(Input, { autoFocus: true, type: "email", required: true, autoComplete: "username", placeholder: "you@company.com", icon: _jsx(Mail, { className: "size-4" }), value: email, onChange: (e) => setEmail(e.target.value), className: "h-11" })] }), mode === "signIn" && (_jsxs("div", { children: [_jsx(Label, { hint: _jsx("button", { type: "button", className: "text-accent hover:underline", onClick: () => setMode("reset"), children: t("access.login.forgot") }), children: t("access.login.password") }), _jsxs("div", { className: "relative", children: [_jsx(Input, { type: show ? "text" : "password", required: true, autoComplete: "current-password", placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022", icon: _jsx(Lock, { className: "size-4" }), value: password, onChange: (e) => setPassword(e.target.value), className: "h-11 pr-10" }), _jsx("button", { type: "button", onClick: () => setShow((s) => !s), className: "absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-text", "aria-label": show ? t("access.login.hide") : t("access.login.show"), children: show ? _jsx(EyeOff, { className: "size-4" }) : _jsx(Eye, { className: "size-4" }) })] })] })), _jsx(Button, { variant: "primary", size: "lg", className: "group w-full justify-center bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 bg-[length:200%_auto] transition-[background-position] duration-500 hover:bg-right", loading: busy, icon: mode === "reset" ? _jsx(Mail, { className: "size-4" }) : _jsx(LogIn, { className: "size-4" }), children: mode === "reset" ? t("access.reset.send") : t("access.login.submit") }), mode === "reset" && (_jsxs("button", { type: "button", className: "flex w-full items-center justify-center gap-1.5 text-xs text-muted hover:text-text", onClick: () => setMode("signIn"), children: [_jsx(ArrowLeft, { className: "size-3.5" }), " ", t("access.reset.back")] }))] }), error && (_jsx("p", { className: "animate-shake mt-4 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400", children: error }, shakes))] }));
    })();
    return (_jsxs("div", { className: "relative min-h-full overflow-hidden", children: [_jsx(Backdrop, {}), _jsxs("div", { className: "relative mx-auto flex min-h-full max-w-6xl flex-col px-4 py-6 sm:px-6", children: [_jsxs("header", { className: "flex items-center justify-between", children: [_jsxs("div", { className: "flex items-center gap-2.5", children: [_jsx("img", { src: `${import.meta.env.BASE_URL}favicon.svg`, alt: "", className: "size-8" }), _jsx("span", { className: "text-sm font-semibold tracking-tight", children: "Multisarv" })] }), _jsxs("div", { className: "flex items-center gap-2", children: [_jsx(LanguagePicker, {}), _jsx(Button, { variant: "ghost", size: "icon", onClick: toggle, title: t("shell.theme"), children: theme === "dark" ? _jsx(Sun, { className: "size-4" }) : _jsx(Moon, { className: "size-4" }) })] })] }), _jsxs("div", { className: "grid flex-1 items-center gap-12 py-10 lg:grid-cols-2", children: [_jsx(Hero, {}), _jsxs("div", { className: "mx-auto w-full max-w-sm", children: [_jsxs("div", { className: cn("animate-pop relative overflow-hidden rounded-3xl border border-border bg-surface/80 p-7 shadow-pop backdrop-blur-xl", shakes > 0 && error && "ring-1 ring-rose-500/30"), children: [_jsx("div", { className: "pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-accent/70 to-transparent" }), card] }), _jsxs("p", { className: "mt-5 flex items-center justify-center gap-1.5 text-[11px] text-muted", children: [_jsx(ShieldCheck, { className: "size-3.5" }), " ", t("access.login.footer")] })] })] })] })] }));
}
