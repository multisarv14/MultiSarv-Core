import { useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, Power, Search, Users } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { findLogin, listUsers, loginLabel, sendReset, setUserActive, type FindResult, type GgUser } from "@/api/garage";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Card, EmptyState, Input, KV, Segmented } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { ago, date } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";

import { ActiveBadge, matches, RoleBadge, useGgQuery } from "./parts";

type Filter = "all" | "owners" | "team" | "inactive";
type Confirm = { kind: "reset" | "toggle"; user: GgUser } | null;

export function GgUsers() {
  const { project, menus } = useProject();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const list = useGgQuery(["users"], listUsers);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);

  const all = list.data ?? [];
  const pass = (u: GgUser, f: Filter) => f === "all" || (f === "owners" ? u.role === "Owner" : f === "team" ? u.role !== "Owner" : !u.active);
  const rows = all.filter((u) => pass(u, filter) && matches(q, u.name, u.phone, u.login, u.garageName, u.clientId, u.role));
  const canGarages = allows(menus, "garages");

  const act = async () => {
    if (!confirm) return;
    const { kind, user } = confirm;
    setBusy(true);
    try {
      if (kind === "reset") {
        const r = await sendReset(project, user.uid);
        toast.success(t("gg.toast.resetSent", { email: r.email }));
      } else {
        await setUserActive(project, user.uid, !user.active);
        toast.success(t(user.active ? "gg.toast.userDeactivated" : "gg.toast.userActivated"));
      }
      setConfirm(null);
      await qc.invalidateQueries({ queryKey: [project.id, "gg"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<GgUser>[] = [
    {
      key: "name",
      header: t("gg.col.user"),
      cell: (u) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={u.name || u.phone} seed={u.uid} size="sm" />
          <div className="min-w-0">
            <p className="truncate font-medium">{u.name || "—"}</p>
            <p className="truncate text-[11px] text-muted">{loginLabel(u.login) || u.phone}</p>
          </div>
        </div>
      ),
    },
    { key: "role", header: t("gg.col.role"), cell: (u) => <RoleBadge role={u.role} /> },
    {
      key: "garage",
      header: t("gg.col.garage"),
      cell: (u) =>
        u.garageId && canGarages ? (
          <button
            type="button"
            className="truncate text-left hover:text-accent hover:underline"
            onClick={() => navigate(`/g/${project.id}/garages/${encodeURIComponent(u.garageId)}`)}
          >
            {u.garageName || u.garageId}
          </button>
        ) : (
          <span className="truncate">{u.garageName || u.garageId || "—"}</span>
        ),
    },
    { key: "login", header: t("gg.col.lastLogin"), hideSm: true, cell: (u) => <span className="text-xs text-muted">{u.lastLoginAt ? ago(u.lastLoginAt) : "—"}</span> },
    { key: "created", header: t("gg.col.registered"), hideSm: true, cell: (u) => <span className="text-xs text-muted">{date(u.createdAt)}</span> },
    { key: "status", header: t("gg.col.status"), cell: (u) => <ActiveBadge active={u.active} /> },
    {
      key: "act",
      header: "",
      className: "text-right",
      cell: (u) => (
        <div className="flex justify-end gap-1">
          {u.active && (
            <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setConfirm({ kind: "reset", user: u })}>
              {t("gg.reset.action")}
            </Button>
          )}
          <Button size="sm" variant="ghost" icon={<Power className="size-3.5" />} onClick={() => setConfirm({ kind: "toggle", user: u })}>
            {t(u.active ? "gg.deactivate" : "gg.activate")}
          </Button>
        </div>
      ),
    },
  ];

  const who = confirm ? confirm.user.name || loginLabel(confirm.user.login) : "";

  return (
    <>
      <PageHeader
        title={t("nav.users")}
        description={t("gg.users.desc")}
        actions={
          <>
            <Input className="min-w-0 flex-1 sm:w-64 sm:flex-none" value={q} placeholder={t("gg.users.search")} onChange={(e) => setQ(e.target.value)} />
            <Button
              icon={<Download className="size-4" />}
              disabled={rows.length === 0}
              onClick={() =>
                downloadCsv(
                  "garage-guru-users.csv",
                  rows.map((u) => ({
                    name: u.name,
                    mobile: loginLabel(u.login) || u.phone,
                    role: u.role,
                    garage: u.garageName ?? "",
                    clientId: u.clientId ?? "",
                    active: u.active,
                    lastLogin: u.lastLoginAt?.toISOString() ?? "",
                    registered: u.createdAt?.toISOString() ?? "",
                  })),
                )
              }
            >
              CSV
            </Button>
          </>
        }
      />

      <LoginHelp onReset={(user) => setConfirm({ kind: "reset", user })} />

      <Segmented
        className="mb-3"
        value={filter}
        onChange={setFilter}
        options={(["all", "owners", "team", "inactive"] as const).map((f) => ({
          value: f,
          label: f === "all" ? t("word.all") : t(`gg.filter.${f}`),
          count: all.filter((u) => pass(u, f)).length,
        }))}
      />
      {list.error ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(u) => u.uid}
          loading={list.isLoading}
          empty={<EmptyState icon={<Users className="size-5" />} title={t("gg.users.empty")} />}
        />
      )}

      <ConfirmDialog
        open={!!confirm}
        onClose={() => setConfirm(null)}
        onConfirm={act}
        loading={busy}
        tone={confirm?.kind === "toggle" && confirm.user.active ? "danger" : "primary"}
        title={
          confirm?.kind === "reset"
            ? t("gg.reset.title")
            : t(confirm?.user.active ? "gg.userDeactivate.title" : "gg.userActivate.title", { name: who })
        }
        description={
          confirm?.kind === "reset" ? t("gg.reset.desc", { name: who }) : t(confirm?.user.active ? "gg.userDeactivate.desc" : "gg.userActivate.desc")
        }
        confirmLabel={confirm?.kind === "reset" ? t("gg.reset.send") : t(confirm?.user.active ? "gg.deactivate" : "gg.activate")}
      />
    </>
  );
}

/** Support: mobile number takla ki — account aahe ka, konte garage, chalu ka, reset mail kuthe jail. */
function LoginHelp({ onReset }: { onReset: (u: GgUser) => void }) {
  const { project } = useProject();
  const [login, setLogin] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<FindResult | null>(null);

  const find = async (e: FormEvent) => {
    e.preventDefault();
    if (!login.trim()) return;
    setBusy(true);
    try {
      setResult(await findLogin(project, login.trim()));
    } catch (err) {
      toast.error(errorMessage(err));
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-5 p-4">
      <p className="text-sm font-semibold">{t("gg.help.title")}</p>
      <p className="mb-3 text-xs text-muted">{t("gg.help.desc")}</p>
      <form className="flex gap-2" onSubmit={find}>
        <Input className="max-w-xs" value={login} placeholder={t("gg.help.placeholder")} onChange={(e) => setLogin(e.target.value)} />
        <Button type="submit" variant="primary" loading={busy} icon={<Search className="size-4" />}>
          {t("gg.help.find")}
        </Button>
      </form>

      {result && !result.found && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{t("gg.help.notFound")}</p>}
      {result?.found && (
        <div className="mt-3 rounded-lg border border-border px-4 py-1">
          <KV label={t("gg.col.user")}>
            <span className="inline-flex items-center gap-2">
              {result.user.name || "—"} <RoleBadge role={result.user.role} />
            </span>
          </KV>
          <KV label={t("gg.col.garage")}>
            {result.garage ? (
              <span className="inline-flex items-center gap-2">
                {result.garage.name} <span className="font-mono text-[11px] text-muted">{result.garage.clientId}</span>
                <ActiveBadge active={result.garage.active} />
              </span>
            ) : (
              "—"
            )}
          </KV>
          <KV label={t("gg.help.login")}>
            {result.authDisabled ? (
              <Badge tone="red" dot>
                {t("gg.help.blocked")}
              </Badge>
            ) : (
              <Badge tone="green" dot>
                {t("gg.help.canLogin")}
              </Badge>
            )}
          </KV>
          <KV label={t("gg.help.resetTo")}>
            {result.resetEmail || <span className="text-rose-600 dark:text-rose-400">{t("gg.help.noEmail")}</span>}
          </KV>
          <KV label={t("gg.col.lastLogin")}>{result.user.lastLoginAt ? ago(result.user.lastLoginAt) : t("gg.neverLoggedIn")}</KV>
          {!result.authDisabled && result.resetEmail && (
            <div className="py-2 text-right">
              <Button size="sm" icon={<KeyRound className="size-3.5" />} onClick={() => onReset(result.user)}>
                {t("gg.reset.action")}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
