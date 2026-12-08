import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Info, LayoutGrid } from "lucide-react";
import { Fragment } from "react";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { Badge, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { useCategories } from "@/hooks/queries";
import { t } from "@/i18n";
import { money } from "@/lib/format";
/** Flutter `Color.value` (ARGB int) → CSS hex. */
const argb = (v) => (v ? `#${(v & 0xffffff).toString(16).padStart(6, "0")}` : "var(--accent)");
const Code = ({ children }) => _jsx("code", { className: "rounded bg-surface-2 px-1", children: children });
/** Translated vakyat `{name}` jagi code snippet (JSX) bhara. */
const fill = (text, nodes) => text.split(/\{(\w+)\}/).map((part, i) => _jsx(Fragment, { children: i % 2 ? nodes[part] : part }, i));
export function Catalog() {
    const { data, isLoading, error, refetch } = useCategories();
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.catalog"), description: t("finance.catalog.desc") }), _jsxs("div", { className: "mb-4 flex items-start gap-2 rounded-xl border border-border bg-surface p-3 text-xs text-muted", children: [_jsx(Info, { className: "mt-px size-4 shrink-0 text-accent" }), _jsx("span", { children: fill(t("finance.catalog.readOnly"), {
                            file: _jsx(Code, { children: "functions/scripts/categories.json" }),
                            cmd: _jsx(Code, { children: "npm run seed" }),
                        }) })] }), error ? (_jsx(ErrorState, { error: error, onRetry: refetch })) : isLoading ? (_jsx("div", { className: "grid gap-4 sm:grid-cols-2 xl:grid-cols-3", children: Array.from({ length: 6 }).map((_, i) => (_jsx(Skeleton, { className: "h-40 rounded-2xl" }, i))) })) : !data?.length ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(LayoutGrid, { className: "size-5" }), title: t("finance.catalog.empty"), description: t("finance.catalog.emptyHint", { cmd: "npm run seed" }) }) })) : (_jsx("div", { className: "grid gap-4 sm:grid-cols-2 xl:grid-cols-3", children: data.map((c) => (_jsxs(Card, { className: "relative overflow-hidden p-5", children: [_jsx("span", { className: "absolute inset-x-0 top-0 h-1", style: { background: argb(c.colorValue) } }), _jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h3", { className: "font-semibold", children: c.name }), _jsx("p", { className: "mt-0.5 text-xs text-muted", children: c.description })] }), _jsxs("div", { className: "text-right", children: [_jsx("p", { className: "text-[11px] text-muted", children: t("finance.catalog.from") }), _jsx("p", { className: "font-semibold tabular", children: money(c.startingPrice) })] })] }), _jsx("div", { className: "mt-4 flex flex-wrap gap-1.5", children: (c.subCategories ?? []).map((s) => (_jsx(Badge, { children: s }, s))) }), _jsx("p", { className: "mt-3 font-mono text-[10px] text-muted/70", children: c.id })] }, c.id))) }))] }));
}
