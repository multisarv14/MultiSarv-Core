import { PlugZap, Save, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { useGithubToken, useSaveGithubToken, useTestGithubToken } from "@/api/githubToken";
import { PageHeader } from "@/components/ui/data";
import { Badge, Button, Card, Input, Label } from "@/components/ui/primitives";
import { isSuper, useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";

const at = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString() : "—");

/** DEV-000223: GitHub token entry. Super admin / Master only. The token is saved in Secret Manager and read at runtime. */
function GithubCard() {
  const status = useGithubToken(true);
  const save = useSaveGithubToken();
  const test = useTestGithubToken();
  const s = status.data;
  const [token, setToken] = useState("");
  const [account, setAccount] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const onSave = async () => {
    try {
      await save.mutateAsync({ token: token.trim(), account: (account ?? s?.account ?? "").trim(), scopesNote: (note ?? s?.scopesNote ?? "").trim() });
      setToken("");
      setAccount(null);
      setNote(null);
      toast.success("GitHub token saved. It is used from the next call — no redeploy needed.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const onTest = async () => {
    try {
      const r = await test.mutateAsync();
      if (r.ok) toast.success(`Connection OK${r.login ? ` as ${r.login}` : ""}`);
      else toast.error(r.error ?? "Test failed");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const t = s?.lastTest;

  return (
    <Card className="max-w-2xl space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">GitHub</p>
          <p className="mt-0.5 text-xs text-muted">The token Sarvi and the Core functions use to start jobs and read repositories. It is kept in Google Secret Manager and read fresh on every use.</p>
        </div>
        <Badge tone={!s?.hasToken ? "amber" : t ? (t.ok ? "green" : "red") : "blue"}>{!s?.hasToken ? "Not set" : t ? (t.ok ? "Test OK" : "Test failed") : "Saved, not tested"}</Badge>
      </div>
      {status.isError && <p className="text-sm text-rose-500">{errorMessage(status.error)}</p>}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <dt className="text-muted">Token</dt>
        <dd className="font-mono">{s?.hasToken ? `••••••••${s.last4 ?? ""}` : "—"}</dd>
        <dt className="text-muted">Account / owner</dt>
        <dd>{s?.account ?? "—"}</dd>
        <dt className="text-muted">Last updated</dt>
        <dd>{s?.setAt ? `${at(s.setAt)} · ${s.setByName ?? "—"}` : "—"}</dd>
        <dt className="text-muted">Secret version</dt>
        <dd>{s?.version ? `v${s.version} (functions always read the latest)` : "—"}</dd>
        <dt className="text-muted">Scopes note</dt>
        <dd>{s?.scopesNote ?? "—"}</dd>
        {t && (
          <>
            <dt className="text-muted">Last test</dt>
            <dd>
              {at(t.at)} · {t.ok ? `OK${t.login ? ` as ${t.login}` : ""}` : "Failed"}
            </dd>
            {t.ok && (
              <>
                <dt className="text-muted">GitHub scopes</dt>
                <dd>{t.scopes || "Fine-grained token (scopes are not listed by GitHub)"}</dd>
                {t.expires && (
                  <>
                    <dt className="text-muted">Expires</dt>
                    <dd>{t.expires}</dd>
                  </>
                )}
              </>
            )}
          </>
        )}
      </dl>
      {t && !t.ok && t.error && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-400">{t.error}</p>}

      <div className="space-y-3 border-t border-line pt-4">
        <div>
          <Label hint="Paste a new token to replace the current one. It is never shown again.">New token</Label>
          <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" spellCheck={false} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label>Account / owner name</Label>
            <Input value={account ?? s?.account ?? ""} onChange={(e) => setAccount(e.target.value)} placeholder="multisarv14" />
          </div>
          <div>
            <Label>Scopes note</Label>
            <Input value={note ?? s?.scopesNote ?? ""} onChange={(e) => setNote(e.target.value)} placeholder="e.g. repo + workflow" />
          </div>
        </div>
        <p className="text-[11px] text-muted">Needed: access to the MultiSarv-Core repository with Actions (read &amp; write) and Contents (read &amp; write); classic tokens need the repo and workflow scopes.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" icon={<Save className="size-3.5" />} disabled={token.trim().length < 20} loading={save.isPending} onClick={onSave}>
            Save token
          </Button>
          <Button size="sm" icon={<ShieldCheck className="size-3.5" />} disabled={!s?.hasToken} loading={test.isPending} onClick={onTest}>
            Test connection
          </Button>
        </div>
      </div>
    </Card>
  );
}

export function SettingsIntegrations() {
  const admin = useAdmin();
  return (
    <>
      <PageHeader title="Integrations" description="Connections the Core functions and Sarvi use. Secrets are stored in Google Secret Manager and are never sent to the browser." />
      {isSuper(admin) ? (
        <div className="space-y-4">
          <GithubCard />
          <p className="text-xs text-muted">
            <PlugZap className="mr-1 inline size-3.5" />
            Read-only project connections (Google Cloud, Play, App Store Connect) are under{" "}
            <Link to="/registry/integrations" className="font-medium text-accent hover:underline">
              Project Registry → Integrations
            </Link>
            .
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted">Only a Super admin or Master can see this page.</p>
      )}
    </>
  );
}
