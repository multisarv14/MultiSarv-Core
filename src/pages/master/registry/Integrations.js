import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Copy, KeyRound, Plug, PlugZap, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { connect, disconnect, PROVIDER_LABEL, shortDate, syncNow, testIntegration, useIntegrations, useRegRefresh, webhookSecret } from "@/api/registry";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, Input, Label, Segmented, Skeleton, Textarea } from "@/components/ui/primitives";
import { isSuper, useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";
import { IntegrationBadge } from "./shared";
/** Kay lagte — admin la spasht (read-only access). */
const SETUP = {
    gcp: [
        "Create a service account (any project) and a JSON key.",
        "Give it read-only roles on each project / the organisation: Browser, Firebase Viewer, Cloud Functions Viewer, Cloud SQL Viewer, Cloud Datastore Viewer.",
        "Billing status needs Billing Account Viewer on the billing account.",
        "Enable the APIs it reads: Cloud Resource Manager, Firebase Management, Firebase Hosting, Cloud Billing, Cloud Functions, Firestore, Cloud SQL Admin, Realtime Database Management.",
    ],
    play: ["Uses the Google Cloud key above.", "Play Console → Users and permissions → invite the service account e-mail with “View app information (read-only)”.", "Enable the Google Play Android Developer API."],
    github: ["Preferred: a fine-grained token on the account / organisation with read-only Metadata, Contents, Pull requests and Actions.", "Or a GitHub App (read-only permissions) — paste App ID, Installation ID and the private key.", "Classic tokens with write scopes are refused."],
    asc: ["App Store Connect → Users and Access → Integrations → generate an API key with the Developer (read) role.", "Paste the Issuer ID, Key ID and the downloaded .p8 file."],
};
/** PR-04 / 05 — connect / test / sync / disconnect. Secret pathavlya nantar kadhich parat dakhavat nahi. */
export function RegistryIntegrations() {
    const { data, isLoading, error, refetch } = useIntegrations();
    const admin = useAdmin();
    const canEdit = isSuper(admin);
    const [open, setOpen] = useState(null);
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Integrations", description: "Read-only connections. Keys are kept in Google Secret Manager \u2014 they are never shown again or sent to the browser." }), _jsxs("div", { className: "grid gap-4 lg:grid-cols-2", children: [isLoading && Array.from({ length: 4 }).map((_, i) => _jsx(Skeleton, { className: "h-56" }, i)), data?.map((i) => _jsx(IntegrationCard, { i: i, canEdit: canEdit, onConnect: () => setOpen(i.provider), gcpConnected: data.find((x) => x.provider === "gcp")?.status === "connected" }, i.provider))] }), open && _jsx(ConnectModal, { provider: open, onClose: () => setOpen(null) })] }));
}
function IntegrationCard({ i, canEdit, onConnect, gcpConnected }) {
    const refresh = useRegRefresh();
    const [busy, setBusy] = useState(null);
    const [confirm, setConfirm] = useState(false);
    const [hook, setHook] = useState(null);
    const run = async (what, fn) => {
        setBusy(what);
        try {
            const r = (await fn());
            if (r && r.ok === false)
                toast.error(r.error ?? "Failed");
            else
                toast.success(what === "test" ? "Connection works" : what === "sync" ? "Sync started" : "Done");
            refresh();
        }
        catch (e) {
            toast.error(errorMessage(e));
        }
        finally {
            setBusy(null);
        }
    };
    const connected = i.status !== "notConnected";
    const running = i.lastRun?.status === "queued" || i.lastRun?.status === "running";
    const sum = i.summary ?? {};
    return (_jsxs(Card, { className: "flex flex-col p-5", children: [_jsxs("div", { className: "flex items-start justify-between gap-3", children: [_jsxs("div", { children: [_jsx("p", { className: "font-semibold", children: PROVIDER_LABEL[i.provider] }), _jsx("p", { className: "mt-0.5 text-xs text-muted", children: connected ? [sum.account, sum.mode === "app" ? `App ${sum.appId}` : sum.last4 ? `token …${sum.last4}` : null, sum.keyId ? `key ${sum.keyId}` : null].filter(Boolean).join(" · ") || "—" : "Not connected" })] }), _jsx(IntegrationBadge, { status: i.status })] }), _jsxs("dl", { className: "mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs", children: [_jsx("dt", { className: "text-muted", children: "Connected by" }), _jsx("dd", { children: i.connectedBy ? `${i.connectedBy} · ${shortDate(i.connectedAt)}` : "—" }), _jsx("dt", { className: "text-muted", children: "Last success" }), _jsx("dd", { children: shortDate(i.lastSuccessAt) }), _jsx("dt", { className: "text-muted", children: "Last run" }), _jsx("dd", { children: i.lastRun ? (_jsxs("span", { className: "inline-flex flex-wrap items-center gap-1.5", children: [_jsx(Badge, { tone: i.lastRun.status === "done" ? "green" : i.lastRun.status === "failed" ? "red" : i.lastRun.status === "partial" ? "amber" : "blue", children: i.lastRun.status }), i.lastRun.fetched, " fetched \u00B7 ", i.lastRun.changed, " changed"] })) : ("—") }), i.secretRef && (_jsxs(_Fragment, { children: [_jsx("dt", { className: "text-muted", children: "Secret" }), _jsxs("dd", { className: "font-mono text-[11px]", children: [i.secretRef.name, " v", i.secretRef.version] })] }))] }), i.lastError && _jsx("p", { className: "mt-3 rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-400", children: i.lastError }), i.lastRun && i.lastRun.errors.length > 0 && i.lastRun.status !== "failed" && (_jsxs("details", { className: "mt-2 text-xs", children: [_jsxs("summary", { className: "cursor-pointer text-muted", children: [i.lastRun.errors.length, " parts could not be read"] }), _jsx("ul", { className: "mt-1 max-h-40 space-y-1 overflow-y-auto text-muted", children: i.lastRun.errors.map((e) => (_jsx("li", { children: e }, e))) })] })), !connected && (_jsx("ul", { className: "mt-3 list-disc space-y-1 pl-4 text-xs text-muted", children: SETUP[i.provider].map((s) => (_jsx("li", { children: s }, s))) })), canEdit && (_jsxs("div", { className: "mt-auto flex flex-wrap gap-2 pt-4", children: [i.provider === "play" && !connected ? (_jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Plug, { className: "size-3.5" }), disabled: !gcpConnected, loading: busy === "connect", onClick: () => run("connect", () => connect("play", {})), title: gcpConnected ? "" : "Connect Google Cloud first", children: "Connect" })) : (_jsx(Button, { size: "sm", variant: connected ? "secondary" : "primary", icon: _jsx(Plug, { className: "size-3.5" }), onClick: onConnect, children: connected ? "Reconnect" : "Connect" })), connected && (_jsxs(_Fragment, { children: [_jsx(Button, { size: "sm", icon: _jsx(ShieldCheck, { className: "size-3.5" }), loading: busy === "test", onClick: () => run("test", () => testIntegration(i.provider)), children: "Test" }), _jsx(Button, { size: "sm", icon: _jsx(RefreshCw, { className: running ? "size-3.5 animate-spin" : "size-3.5" }), disabled: running || i.status !== "connected", loading: busy === "sync", onClick: () => run("sync", () => syncNow(i.provider)), children: running ? "Syncing…" : "Sync now" }), i.provider === "github" && i.status === "connected" && (_jsx(Button, { size: "sm", icon: _jsx(KeyRound, { className: "size-3.5" }), loading: busy === "hook", onClick: async () => {
                                    setBusy("hook");
                                    try {
                                        setHook(await webhookSecret());
                                    }
                                    catch (e) {
                                        toast.error(errorMessage(e));
                                    }
                                    finally {
                                        setBusy(null);
                                    }
                                }, children: i.webhook?.secretSet ? "New webhook secret" : "Set up webhook" })), _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Unplug, { className: "size-3.5" }), onClick: () => setConfirm(true), children: "Disconnect" })] }))] })), _jsx(ConfirmDialog, { open: confirm, onClose: () => setConfirm(false), onConfirm: () => {
                    setConfirm(false);
                    run("disconnect", () => disconnect(i.provider));
                }, title: `Disconnect ${PROVIDER_LABEL[i.provider]}?`, description: `The stored key is destroyed. Data already read stays but is marked Not Connected.${i.provider === "gcp" ? " Google Play uses this key and is disconnected too." : ""}`, confirmLabel: "Disconnect", tone: "danger" }), _jsx(Modal, { open: !!hook, onClose: () => setHook(null), title: "GitHub webhook", description: "Shown once. In GitHub \u2192 Settings \u2192 Webhooks (organisation or repo) \u2192 Add webhook. Content type: application/json. Events: push, pull requests, workflow runs, deployments.", children: hook && (_jsxs("div", { className: "space-y-3", children: [_jsx(CopyField, { label: "Payload URL", value: hook.url }), _jsx(CopyField, { label: "Secret", value: hook.secret })] })) })] }));
}
function CopyField({ label, value }) {
    return (_jsxs("div", { children: [_jsx(Label, { children: label }), _jsxs("div", { className: "flex gap-2", children: [_jsx(Input, { readOnly: true, value: value, className: "font-mono text-xs" }), _jsx(Button, { size: "icon", icon: _jsx(Copy, { className: "size-4" }), onClick: () => navigator.clipboard.writeText(value).then(() => toast.success("Copied")) })] })] }));
}
function ConnectModal({ provider, onClose }) {
    const refresh = useRegRefresh();
    const [f, setF] = useState({ mode: "token", account: "multisarv14" });
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);
    const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
    const file = (k) => async (e) => {
        const fl = e.target.files?.[0];
        if (fl)
            setF((x) => ({ ...x, [k]: "" }));
        if (fl) {
            const text = await fl.text();
            setF((x) => ({ ...x, [k]: text }));
        }
    };
    const submit = async () => {
        setBusy(true);
        setErr(null);
        try {
            const r = await connect(provider, f);
            if (!r.ok)
                setErr(r.error ?? "Connection failed");
            else {
                toast.success("Connected — first sync started");
                refresh();
                onClose();
            }
        }
        catch (e) {
            setErr(errorMessage(e));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: true, onClose: onClose, size: "lg", title: `Connect ${PROVIDER_LABEL[provider]}`, description: "The key is tested first; it is saved only if the test passes.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", icon: _jsx(PlugZap, { className: "size-4" }), loading: busy, onClick: submit, children: "Test & connect" })] }), children: _jsxs("div", { className: "space-y-3", children: [_jsx("ul", { className: "list-disc space-y-1 pl-4 text-xs text-muted", children: SETUP[provider].map((s) => (_jsx("li", { children: s }, s))) }), provider === "gcp" && (_jsxs("div", { children: [_jsx(Label, { hint: "Upload the .json file or paste it", children: "Service account key" }), _jsx("input", { type: "file", accept: ".json,application/json", onChange: file("keyJson"), className: "mb-2 text-xs" }), _jsx(Textarea, { rows: 5, value: f.keyJson ?? "", onChange: set("keyJson"), placeholder: '{"type": "service_account", \u2026}', className: "font-mono text-xs", autoComplete: "off", spellCheck: false })] })), provider === "github" && (_jsxs(_Fragment, { children: [_jsx(Segmented, { value: f.mode, onChange: (m) => setF((x) => ({ ...x, mode: m })), options: [{ value: "token", label: "Fine-grained token" }, { value: "app", label: "GitHub App" }] }), _jsxs("div", { children: [_jsx(Label, { children: "Account / organisation" }), _jsx(Input, { value: f.account, onChange: set("account") })] }), f.mode === "token" ? (_jsxs("div", { children: [_jsx(Label, { children: "Token" }), _jsx(Input, { type: "password", value: f.token ?? "", onChange: set("token"), placeholder: "github_pat_\u2026", autoComplete: "off" })] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsxs("div", { children: [_jsx(Label, { children: "App ID" }), _jsx(Input, { value: f.appId ?? "", onChange: set("appId") })] }), _jsxs("div", { children: [_jsx(Label, { children: "Installation ID" }), _jsx(Input, { value: f.installationId ?? "", onChange: set("installationId") })] })] }), _jsxs("div", { children: [_jsx(Label, { children: "Private key (.pem)" }), _jsx("input", { type: "file", accept: ".pem", onChange: file("privateKey"), className: "mb-2 text-xs" }), _jsx(Textarea, { rows: 4, value: f.privateKey ?? "", onChange: set("privateKey"), className: "font-mono text-xs", spellCheck: false })] })] }))] })), provider === "asc" && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsxs("div", { children: [_jsx(Label, { children: "Issuer ID" }), _jsx(Input, { value: f.issuerId ?? "", onChange: set("issuerId") })] }), _jsxs("div", { children: [_jsx(Label, { children: "Key ID" }), _jsx(Input, { value: f.keyId ?? "", onChange: set("keyId") })] })] }), _jsxs("div", { children: [_jsx(Label, { children: "Private key (.p8)" }), _jsx("input", { type: "file", accept: ".p8", onChange: file("privateKey"), className: "mb-2 text-xs" }), _jsx(Textarea, { rows: 4, value: f.privateKey ?? "", onChange: set("privateKey"), className: "font-mono text-xs", spellCheck: false })] })] })), err && _jsx("p", { className: "rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-400", children: err })] }) }));
}
