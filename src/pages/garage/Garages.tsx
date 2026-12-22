import { useQueryClient } from "@tanstack/react-query";
import { Download, KeyRound, Mail, Power, Store } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { getGarage, listGarages, loginLabel, sendReset, setContactEmail, setGarageActive, type Garage, type GgUser } from "@/api/garage";
import { DataTable, ErrorState, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { FilterMenu } from "@/components/ui/FilterMenu";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { Button, Card, EmptyState, Input, KV, Label, Segmented, Select, Spinner } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { ago, date, money, num } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";

import { ActiveBadge, matches, RoleBadge, useGgQuery } from "./parts";

type Filter = "all" | "active" | "inactive" | "setupPending";

export function Garages() {
  const { project } = useProject();
  const navigate = useNavigate();
  const { garageId } = useParams();
  const list = useGgQuery(["garages"], listGarages);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [city, setCity] = useState("");

  const all = list.data ?? [];
  const cityOf = (g: Garage) => (g.city ?? "").trim();
  const cities = [...new Set(all.map(cityOf).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const pass = (g: Garage, f: Filter) => f === "all" || (f === "active" ? g.active : f === "inactive" ? !g.active : !g.setupCompleted);
  const rows = all.filter((g) => pass(g, filter) && (!city || cityOf(g).toLowerCase() === city.toLowerCase()) && matches(q, g.name, g.clientId, g.phone, g.ownerName, g.city, g.gstNumber));
  const open = (g: Garage) => navigate(`/g/${project.id}/garages/${encodeURIComponent(g.id)}`);

  const columns: Column<Garage>[] = [
    {
      key: "name",
      header: t("gg.col.garage"),
      cell: (g) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{g.name}</p>
          <p className="truncate font-mono text-[11px] text-muted">{g.clientId || g.id}</p>
        </div>
      ),
    },
    {
      key: "owner",
      header: t("gg.col.owner"),
      cell: (g) => (
        <div className="min-w-0">
          <p className="truncate">{g.ownerName || "—"}</p>
          <p className="truncate text-[11px] text-muted">{g.phone}</p>
        </div>
      ),
    },
    { key: "city", header: t("gg.col.city"), hideSm: true, cell: (g) => <span className="truncate">{g.city || "—"}</span> },
    { key: "gst", header: "GST", hideSm: true, cell: (g) => <span className="font-mono text-xs">{g.gstNumber || "—"}</span> },
    {
      key: "setup",
      header: t("gg.col.setup"),
      hideSm: true,
      cell: (g) => <span className="text-xs">{g.setupCompleted ? t("gg.setup.done") : t("gg.setup.pending")}</span>,
    },
    { key: "users", header: t("nav.users"), hideSm: true, cell: (g) => <span className="tabular">{num(g.users)}</span> },
    { key: "login", header: t("gg.col.lastLogin"), hideSm: true, cell: (g) => <span className="text-xs text-muted">{g.lastLoginAt ? ago(g.lastLoginAt) : "—"}</span> },
    { key: "status", header: t("gg.col.status"), cell: (g) => <ActiveBadge active={g.active} /> },
  ];

  return (
    <>
      <PageHeader
        title={t("gg.nav.garages")}
        description={t("gg.garages.desc")}
        actions={
          <>
            <Input className="min-w-0 flex-1 sm:w-64 sm:flex-none" value={q} placeholder={t("gg.garages.search")} onChange={(e) => setQ(e.target.value)} />
            <Button
              icon={<Download className="size-4" />}
              disabled={rows.length === 0}
              onClick={() =>
                downloadCsv(
                  "garage-guru-garages.csv",
                  rows.map((g) => ({
                    clientId: g.clientId,
                    garage: g.name,
                    owner: g.ownerName,
                    phone: g.phone,
                    email: g.contactEmail,
                    city: g.city,
                    state: g.state,
                    gst: g.gstNumber,
                    setupCompleted: g.setupCompleted,
                    active: g.active,
                    users: g.users ?? 0,
                    registered: g.createdAt?.toISOString() ?? "",
                    lastLogin: g.lastLoginAt?.toISOString() ?? "",
                  })),
                )
              }
            >
              CSV
            </Button>
          </>
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          value={filter}
          onChange={setFilter}
          options={(["all", "active", "inactive", "setupPending"] as const).map((f) => ({
            value: f,
            label: f === "all" ? t("word.all") : t(`gg.filter.${f}`),
            count: all.filter((g) => pass(g, f)).length,
          }))}
        />
        {cities.length > 1 && (
          <FilterMenu active={city ? 1 : 0} onReset={() => setCity("")}>
            <Select className="w-full" value={city} aria-label={t("gg.col.city")} onChange={(e) => setCity(e.target.value)}>
              <option value="">{t("gg.filter.allCities")}</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </FilterMenu>
        )}
      </div>
      {list.error ? (
        <ErrorState error={list.error} onRetry={list.refetch} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(g) => g.id}
          loading={list.isLoading}
          onRowClick={open}
          empty={<EmptyState icon={<Store className="size-5" />} title={t("gg.garages.empty")} />}
        />
      )}

      <GarageDrawer garageId={garageId ? decodeURIComponent(garageId) : null} onClose={() => navigate(`/g/${project.id}/garages`)} />
    </>
  );
}

/** Ek garage — mahiti, team, kaamacha saransh; band / chalu, reset email. */
function GarageDrawer({ garageId, onClose }: { garageId: string | null; onClose: () => void }) {
  const { project, menus } = useProject();
  const qc = useQueryClient();
  const detail = useGgQuery(["garage", garageId ?? ""], (p) => getGarage(p, garageId!), !!garageId);
  const [toggle, setToggle] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [resetFor, setResetFor] = useState<GgUser | null>(null);
  const [busy, setBusy] = useState(false);
  const d = detail.data;
  const g = d?.garage;
  const canUsers = allows(menus, "users");

  const refresh = () => qc.invalidateQueries({ queryKey: [project.id, "gg"] });

  const run = async (fn: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    try {
      await fn();
      done();
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const doToggle = () =>
    g &&
    run(
      () => setGarageActive(project, g.id, !g.active).then((r) => toast.success(t(g.active ? "gg.toast.deactivated" : "gg.toast.activated", { n: num(r.users) }))),
      () => setToggle(false),
    );

  const saveEmail = () =>
    g &&
    run(
      () => setContactEmail(project, g.id, email.trim()).then(() => toast.success(t("gg.toast.emailSaved"))),
      () => setEmailOpen(false),
    );

  const doReset = () =>
    resetFor &&
    run(
      () => sendReset(project, resetFor.uid).then((r) => toast.success(t("gg.toast.resetSent", { email: r.email }))),
      () => setResetFor(null),
    );

  return (
    <Drawer
      open={!!garageId}
      onClose={onClose}
      width="max-w-2xl"
      title={g?.name ?? t("gg.garage")}
      subtitle={g ? <span className="font-mono">{g.clientId || g.id}</span> : undefined}
      actions={
        g && (
          <Button size="sm" variant={g.active ? "danger" : "success"} icon={<Power className="size-3.5" />} onClick={() => setToggle(true)}>
            {t(g.active ? "gg.deactivate" : "gg.activate")}
          </Button>
        )
      }
    >
      {detail.error ? (
        <ErrorState error={detail.error} onRetry={detail.refetch} />
      ) : !d || !g ? (
        <div className="flex h-40 items-center justify-center">
          <Spinner />
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <StatCard label={t("gg.stat.jobs")} value={num(d.stats.jobs)} hint={t("gg.stat.thisMonth", { n: num(d.stats.jobsMonth) })} icon={<Store className="size-4" />} />
            <StatCard tone="green" label={t("gg.stat.billed")} value={money(d.stats.billed)} hint={t("gg.stat.thisMonthMoney", { amount: money(d.stats.billedMonth) })} icon={<Store className="size-4" />} />
            <StatCard tone="blue" label={t("gg.stat.customers")} value={num(d.stats.customers)} hint={t("gg.stat.openJobs", { n: num(d.stats.open) })} icon={<Store className="size-4" />} />
          </div>

          <Card className="px-5 py-2">
            <KV label={t("gg.col.status")}>
              <ActiveBadge active={g.active} />
            </KV>
            <KV label={t("gg.col.owner")}>{g.ownerName || "—"}</KV>
            <KV label={t("gg.field.phone")}>{g.phone || "—"}</KV>
            <KV label={t("gg.field.email")}>
              <span className="inline-flex items-center gap-2">
                {g.contactEmail || <span className="text-rose-600 dark:text-rose-400">{t("gg.field.noEmail")}</span>}
                {canUsers && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Mail className="size-3.5" />}
                    onClick={() => {
                      setEmail(g.contactEmail);
                      setEmailOpen(true);
                    }}
                  >
                    {t("gg.edit")}
                  </Button>
                )}
              </span>
            </KV>
            <KV label={t("gg.field.address")}>{[g.address, g.city, g.state].filter(Boolean).join(", ") || "—"}</KV>
            <KV label="GST">{g.gstApplicable ? g.gstNumber || "—" : t("gg.field.noGst")}</KV>
            <KV label={t("gg.field.invoicePrefix")}>{g.invoicePrefix || "—"}</KV>
            <KV label={t("gg.col.setup")}>{g.setupCompleted ? t("gg.setup.done") : t("gg.setup.pending")}</KV>
            <KV label={t("gg.col.registered")}>{date(g.createdAt)}</KV>
          </Card>

          <div>
            <p className="mb-2 text-sm font-semibold">{t("gg.team", { n: num(d.users.length) })}</p>
            <Card className="divide-y divide-border">
              {d.users.length === 0 && <p className="px-5 py-4 text-sm text-muted">{t("gg.users.empty")}</p>}
              {d.users.map((u) => (
                <div key={u.uid} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-sm font-medium">
                      {u.name || "—"} <RoleBadge role={u.role} />
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {loginLabel(u.login) || u.phone} · {u.lastLoginAt ? t("gg.lastLoginAgo", { ago: ago(u.lastLoginAt) }) : t("gg.neverLoggedIn")}
                    </p>
                  </div>
                  <ActiveBadge active={u.active} />
                  {canUsers && u.active && (
                    <Button size="sm" variant="ghost" icon={<KeyRound className="size-3.5" />} onClick={() => setResetFor(u)}>
                      {t("gg.reset.action")}
                    </Button>
                  )}
                </div>
              ))}
            </Card>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={toggle}
        onClose={() => setToggle(false)}
        onConfirm={doToggle}
        loading={busy}
        tone={g?.active ? "danger" : "success"}
        title={t(g?.active ? "gg.deactivate.title" : "gg.activate.title", { name: g?.name ?? "" })}
        description={t(g?.active ? "gg.deactivate.desc" : "gg.activate.desc")}
        confirmLabel={t(g?.active ? "gg.deactivate" : "gg.activate")}
      />

      <ConfirmDialog
        open={!!resetFor}
        onClose={() => setResetFor(null)}
        onConfirm={doReset}
        loading={busy}
        title={t("gg.reset.title")}
        description={resetFor ? t("gg.reset.desc", { name: resetFor.name || loginLabel(resetFor.login) }) : undefined}
        confirmLabel={t("gg.reset.send")}
      />

      <Modal
        open={emailOpen}
        onClose={() => setEmailOpen(false)}
        size="sm"
        title={t("gg.email.title")}
        description={t("gg.email.desc")}
        footer={
          <>
            <Button onClick={() => setEmailOpen(false)}>{t("act.cancel")}</Button>
            <Button variant="primary" loading={busy} disabled={!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())} onClick={saveEmail}>
              {t("act.save")}
            </Button>
          </>
        }
      >
        <Label>{t("gg.field.email")}</Label>
        <Input type="email" value={email} placeholder="owner@example.com" onChange={(e) => setEmail(e.target.value)} />
      </Modal>
    </Drawer>
  );
}
