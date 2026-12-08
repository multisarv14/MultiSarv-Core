import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { TestEmpty } from "@/components/layout/TestMode";
import { Spinner } from "@/components/ui/primitives";
import { useCompanyFavicon } from "@/context/company";
import { useProjectsLoaded } from "@/context/projects";
import { canModule, isSuper, useSession } from "@/context/session";
/** Core login nasel tar `/login` (parat yayla `from`). */
export function RequireSession() {
    const session = useSession();
    const location = useLocation();
    const projectsLoaded = useProjectsLoaded();
    if (session.status === "loading" || (session.status === "ready" && !projectsLoaded)) {
        return (_jsx("div", { className: "flex h-full items-center justify-center", children: _jsx(Spinner, {}) }));
    }
    if (session.status === "testEmpty")
        return _jsx(TestEmpty, {});
    if (session.status !== "ready") {
        return _jsx(Navigate, { to: "/login", replace: true, state: { from: location.pathname + location.search } });
    }
    return (_jsxs(_Fragment, { children: [_jsx(FaviconSync, {}), _jsx(Outlet, {})] }));
}
/** Login nantarch — company profile vachayla auth lagto. */
function FaviconSync() {
    useCompanyFavicon();
    return null;
}
/** Fakt super admin (finance menus, Settings). */
export function RequireSuper() {
    const session = useSession();
    if (session.status !== "ready" || !isSuper(session.profile))
        return _jsx(Navigate, { to: "/", replace: true });
    return _jsx(Outlet, {});
}
/** Master module (Client / Dev Tickets) — Module Access madhe "view" asel tar. */
export function RequireModule({ module }) {
    const session = useSession();
    if (session.status !== "ready" || !canModule(session.profile, module, "view"))
        return _jsx(Navigate, { to: "/", replace: true });
    return _jsx(Outlet, {});
}
