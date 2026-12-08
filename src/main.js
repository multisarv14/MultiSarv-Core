import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import { App } from "./App";
import { I18nProvider } from "./i18n";
import "./index.css";
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            gcTime: 10 * 60_000,
            // Permission / index errors retry ne sudharat nahit.
            retry: (count, err) => count < 2 && !String(err?.code).includes("permission"),
            refetchOnWindowFocus: true,
        },
    },
});
createRoot(document.getElementById("root")).render(_jsx(StrictMode, { children: _jsxs(QueryClientProvider, { client: queryClient, children: [_jsx(I18nProvider, { children: _jsx(App, {}) }), _jsx(Toaster, { position: "bottom-right", richColors: true, closeButton: true, theme: "system", offset: { bottom: 64, right: 16 }, mobileOffset: { bottom: 80 } })] }) }));
