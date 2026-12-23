import { Copy, KeyRound, Plug, PlugZap, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { useCeoClaude, useCeoUsage, type CeoUsageWindow } from "@/api/ceo";
import { connect, disconnect, PROVIDER_LABEL, shortDate, syncNow, testIntegration, useIntegrations, useRegRefresh, webhookSecret, type Integration, type Provider } from "@/api/registry";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, Input, Label, Segmented, Skeleton, Textarea } from "@/components/ui/primitives";
import { isMaster, isSuper, useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";

import { IntegrationBadge } from "./shared";

/** Kay lagte — admin la spasht (read-only access). */
const SETUP: Record<Provider, string[]> = {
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
  const [open, setOpen] = useState<Provider | null>(null);
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  return (
    <>
      <PageHeader title="Integrations" description="Read-only connections. Keys are kept in Google Secret Manager — they are never shown again or sent to the browser." />
      {isMaster(admin) && (
        <p className="mb-4 text-xs text-muted">
          The GitHub token Sarvi uses to start jobs is set in{" "}
          <Link to="/settings/integrations" className="font-medium text-accent hover:underline">
            Settings → Integrations
          </Link>
          .
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {isLoading && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-56" />)}
        {data?.map((i) => <IntegrationCard key={i.provider} i={i} canEdit={canEdit} onConnect={() => setOpen(i.provider)} gcpConnected={data.find((x) => x.provider === "gcp")?.status === "connected"} />)}
        {canEdit && <ClaudeCard />}
      </div>
      {open && <ConnectModal provider={open} onClose={() => setOpen(null)} />}
    </>
  );
}

const when = (d: Date | null | undefined) => (d ? shortDate(d.toISOString()) : "Not reported");

/**
 * Claude (Sarvi chi subscription) — Sarvi chya pratyek run nantar runner ne save kelele last values.
 * Account-wide limits; Claude ne dilya nahit tar "Not reported" (anuman nahi). Token kadhich dakhavat nahi.
 */
function ClaudeCard() {
  const claude = useCeoClaude();
  const usage = useCeoUsage();
  const seen = !!(usage?.fiveHour?.seenAt || usage?.sevenDay?.seenAt);
  const connected = claude?.hasKey === true;
  const row = (label: string, w: CeoUsageWindow | null | undefined) => (
    <>
      <dt className="text-muted">{label}</dt>
      <dd>{w?.utilization != null ? `${Math.round(w.utilization * 100)}% used` : "Not reported"}</dd>
      <dt className="text-muted">{label} resets</dt>
      <dd>{when(w?.resetsAt)}</dd>
    </>
  );
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">Claude</p>
          <p className="mt-0.5 text-xs text-muted">{!claude ? "…" : connected ? (claude.kind === "subscription" ? "Subscription account" : "API key account") : "Not connected"}</p>
        </div>
        <Badge tone={seen ? "green" : "amber"}>{seen ? "Reported by Claude" : "Unverified"}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <dt className="text-muted">Account name</dt>
        <dd>Not reported</dd>
        <dt className="text-muted">Connected by</dt>
        <dd>{claude?.setByName ? `${claude.setByName} · ${when(claude.setAt)}` : "Not reported"}</dd>
        {row("5-hour limit", usage?.fiveHour)}
        {row("Weekly limit", usage?.sevenDay)}
        <dt className="text-muted">Last updated</dt>
        <dd>{when(usage?.updatedAt)}</dd>
      </dl>
      <p className="mt-3 text-[11px] text-muted">Account-wide subscription limits, saved by Sarvi after each run. They show the last saved values, not live ones. The token is never shown.</p>
    </Card>
  );
}

function IntegrationCard({ i, canEdit, onConnect, gcpConnected }: { i: Integration; canEdit: boolean; onConnect: () => void; gcpConnected: boolean }) {
  const refresh = useRegRefresh();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [hook, setHook] = useState<{ secret: string; url: string } | null>(null);
  const run = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(what);
    try {
      const r = (await fn()) as { ok?: boolean; error?: string } | undefined;
      if (r && r.ok === false) toast.error(r.error ?? "Failed");
      else toast.success(what === "test" ? "Connection works" : what === "sync" ? "Sync started" : "Done");
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const connected = i.status !== "notConnected";
  const running = i.lastRun?.status === "queued" || i.lastRun?.status === "running";
  const sum = i.summary ?? {};
  return (
    <Card className="flex flex-col p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{PROVIDER_LABEL[i.provider]}</p>
          <p className="mt-0.5 text-xs text-muted">
            {connected ? [sum.account, sum.mode === "app" ? `App ${sum.appId}` : sum.last4 ? `token …${sum.last4}` : null, sum.keyId ? `key ${sum.keyId}` : null].filter(Boolean).join(" · ") || "—" : "Not connected"}
          </p>
        </div>
        <IntegrationBadge status={i.status} />
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <dt className="text-muted">Connected by</dt>
        <dd>{i.connectedBy ? `${i.connectedBy} · ${shortDate(i.connectedAt)}` : "—"}</dd>
        <dt className="text-muted">Last success</dt>
        <dd>{shortDate(i.lastSuccessAt)}</dd>
        <dt className="text-muted">Last run</dt>
        <dd>
          {i.lastRun ? (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <Badge tone={i.lastRun.status === "done" ? "green" : i.lastRun.status === "failed" ? "red" : i.lastRun.status === "partial" ? "amber" : "blue"}>{i.lastRun.status}</Badge>
              {i.lastRun.fetched} fetched · {i.lastRun.changed} changed
            </span>
          ) : (
            "—"
          )}
        </dd>
        {i.secretRef && (
          <>
            <dt className="text-muted">Secret</dt>
            <dd className="font-mono text-[11px]">
              {i.secretRef.name} v{i.secretRef.version}
            </dd>
          </>
        )}
      </dl>
      {i.lastError && <p className="mt-3 rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-400">{i.lastError}</p>}
      {i.lastRun && i.lastRun.errors.length > 0 && i.lastRun.status !== "failed" && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted">{i.lastRun.errors.length} parts could not be read</summary>
          <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-muted">
            {i.lastRun.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </details>
      )}
      {!connected && (
        <ul className="mt-3 list-disc space-y-1 pl-4 text-xs text-muted">
          {SETUP[i.provider].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {i.provider === "play" && !connected ? (
            <Button size="sm" variant="primary" icon={<Plug className="size-3.5" />} disabled={!gcpConnected} loading={busy === "connect"} onClick={() => run("connect", () => connect("play", {}))} title={gcpConnected ? "" : "Connect Google Cloud first"}>
              Connect
            </Button>
          ) : (
            <Button size="sm" variant={connected ? "secondary" : "primary"} icon={<Plug className="size-3.5" />} onClick={onConnect}>
              {connected ? "Reconnect" : "Connect"}
            </Button>
          )}
          {connected && (
            <>
              <Button size="sm" icon={<ShieldCheck className="size-3.5" />} loading={busy === "test"} onClick={() => run("test", () => testIntegration(i.provider))}>
                Test
              </Button>
              <Button size="sm" icon={<RefreshCw className={running ? "size-3.5 animate-spin" : "size-3.5"} />} disabled={running || i.status !== "connected"} loading={busy === "sync"} onClick={() => run("sync", () => syncNow(i.provider))}>
                {running ? "Syncing…" : "Sync now"}
              </Button>
              {i.provider === "github" && i.status === "connected" && (
                <Button size="sm" icon={<KeyRound className="size-3.5" />} loading={busy === "hook"} onClick={async () => {
                  setBusy("hook");
                  try { setHook(await webhookSecret()); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(null); }
                }}>
                  {i.webhook?.secretSet ? "New webhook secret" : "Set up webhook"}
                </Button>
              )}
              <Button size="sm" variant="ghost" icon={<Unplug className="size-3.5" />} onClick={() => setConfirm(true)}>
                Disconnect
              </Button>
            </>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          setConfirm(false);
          run("disconnect", () => disconnect(i.provider));
        }}
        title={`Disconnect ${PROVIDER_LABEL[i.provider]}?`}
        description={`The stored key is destroyed. Data already read stays but is marked Not Connected.${i.provider === "gcp" ? " Google Play uses this key and is disconnected too." : ""}`}
        confirmLabel="Disconnect"
        tone="danger"
      />
      <Modal open={!!hook} onClose={() => setHook(null)} title="GitHub webhook" description="Shown once. In GitHub → Settings → Webhooks (organisation or repo) → Add webhook. Content type: application/json. Events: push, pull requests, workflow runs, deployments.">
        {hook && (
          <div className="space-y-3">
            <CopyField label="Payload URL" value={hook.url} />
            <CopyField label="Secret" value={hook.secret} />
          </div>
        )}
      </Modal>
    </Card>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" />
        <Button size="icon" icon={<Copy className="size-4" />} onClick={() => navigator.clipboard.writeText(value).then(() => toast.success("Copied"))} />
      </div>
    </div>
  );
}

function ConnectModal({ provider, onClose }: { provider: Provider; onClose: () => void }) {
  const refresh = useRegRefresh();
  const [f, setF] = useState<Record<string, string>>({ mode: "token", account: "multisarv14" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const file = (k: string) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files?.[0];
    if (fl) setF((x) => ({ ...x, [k]: "" }));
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
      if (!r.ok) setErr(r.error ?? "Connection failed");
      else {
        toast.success("Connected — first sync started");
        refresh();
        onClose();
      }
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={`Connect ${PROVIDER_LABEL[provider]}`}
      description="The key is tested first; it is saved only if the test passes."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<PlugZap className="size-4" />} loading={busy} onClick={submit}>
            Test & connect
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <ul className="list-disc space-y-1 pl-4 text-xs text-muted">
          {SETUP[provider].map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        {provider === "gcp" && (
          <div>
            <Label hint="Upload the .json file or paste it">Service account key</Label>
            <input type="file" accept=".json,application/json" onChange={file("keyJson")} className="mb-2 text-xs" />
            <Textarea rows={5} value={f.keyJson ?? ""} onChange={set("keyJson")} placeholder='{"type": "service_account", …}' className="font-mono text-xs" autoComplete="off" spellCheck={false} />
          </div>
        )}
        {provider === "github" && (
          <>
            <Segmented value={f.mode as "token" | "app"} onChange={(m) => setF((x) => ({ ...x, mode: m }))} options={[{ value: "token", label: "Fine-grained token" }, { value: "app", label: "GitHub App" }]} />
            <div>
              <Label>Account / organisation</Label>
              <Input value={f.account} onChange={set("account")} />
            </div>
            {f.mode === "token" ? (
              <div>
                <Label>Token</Label>
                <Input type="password" value={f.token ?? ""} onChange={set("token")} placeholder="github_pat_…" autoComplete="off" />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>App ID</Label>
                    <Input value={f.appId ?? ""} onChange={set("appId")} />
                  </div>
                  <div>
                    <Label>Installation ID</Label>
                    <Input value={f.installationId ?? ""} onChange={set("installationId")} />
                  </div>
                </div>
                <div>
                  <Label>Private key (.pem)</Label>
                  <input type="file" accept=".pem" onChange={file("privateKey")} className="mb-2 text-xs" />
                  <Textarea rows={4} value={f.privateKey ?? ""} onChange={set("privateKey")} className="font-mono text-xs" spellCheck={false} />
                </div>
              </>
            )}
          </>
        )}
        {provider === "asc" && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Issuer ID</Label>
                <Input value={f.issuerId ?? ""} onChange={set("issuerId")} />
              </div>
              <div>
                <Label>Key ID</Label>
                <Input value={f.keyId ?? ""} onChange={set("keyId")} />
              </div>
            </div>
            <div>
              <Label>Private key (.p8)</Label>
              <input type="file" accept=".p8" onChange={file("privateKey")} className="mb-2 text-xs" />
              <Textarea rows={4} value={f.privateKey ?? ""} onChange={set("privateKey")} className="font-mono text-xs" spellCheck={false} />
            </div>
          </>
        )}
        {err && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-400">{err}</p>}
      </div>
    </Modal>
  );
}
