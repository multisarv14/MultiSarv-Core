import { CheckCircle2, ClipboardList, IndianRupee, Power, Store, UserPlus, Users, Wrench } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { getOverview, type Garage } from "@/api/garage";
import type { GarageMenuKey } from "@/components/layout/nav";
import { DataTable, ErrorState, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { EmptyState } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { t } from "@/i18n";
import { date, money, num } from "@/lib/format";

import { ActiveBadge, useGgQuery } from "./parts";

export function GarageDashboard() {
  const { project, menus } = useProject();
  const navigate = useNavigate();
  const overview = useGgQuery(["overview"], getOverview);
  const o = overview.data;
  const go = (to: GarageMenuKey) => (allows(menus, to) ? () => navigate(`/g/${project.id}/${to}`) : undefined);
  const canGarages = allows(menus, "garages");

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
    { key: "owner", header: t("gg.col.owner"), hideSm: true, cell: (g) => <span className="truncate">{g.ownerName || "—"}</span> },
    { key: "city", header: t("gg.col.city"), cell: (g) => <span className="truncate">{g.city || "—"}</span> },
    { key: "status", header: t("gg.col.status"), hideSm: true, cell: (g) => <ActiveBadge active={g.active} /> },
    { key: "created", header: t("gg.col.registered"), cell: (g) => <span className="text-xs text-muted">{date(g.createdAt)}</span> },
  ];

  return (
    <>
      <PageHeader title={project.name} description={t("gg.dash.desc")} />

      {overview.error ? (
        <ErrorState error={overview.error} onRetry={overview.refetch} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            index={0}
            label={t("gg.stat.garages")}
            value={num(o?.garages)}
            hint={o ? t("gg.stat.activeOf", { active: num(o.active), inactive: num(o.inactive) }) : undefined}
            icon={<Store className="size-4" />}
            loading={overview.isLoading}
            onClick={go("garages")}
          />
          <StatCard
            index={1}
            tone="green"
            label={t("gg.stat.setupDone")}
            value={num(o?.setupDone)}
            icon={<CheckCircle2 className="size-4" />}
            loading={overview.isLoading}
          />
          <StatCard
            index={2}
            tone="blue"
            label={t("gg.stat.newGarages")}
            value={num(o?.newMonth)}
            hint={o ? t("gg.stat.today", { n: num(o.newToday) }) : undefined}
            icon={<UserPlus className="size-4" />}
            loading={overview.isLoading}
          />
          <StatCard index={3} tone="violet" label={t("gg.stat.users")} value={num(o?.users)} icon={<Users className="size-4" />} loading={overview.isLoading} onClick={go("users")} />
          <StatCard
            index={4}
            tone="amber"
            label={t("gg.stat.jobsMonth")}
            value={num(o?.jobsMonth)}
            hint={o ? t("gg.stat.today", { n: num(o.jobsToday) }) : undefined}
            icon={<ClipboardList className="size-4" />}
            loading={overview.isLoading}
          />
          <StatCard index={5} tone="green" label={t("gg.stat.billedMonth")} value={money(o?.billedMonth)} icon={<IndianRupee className="size-4" />} loading={overview.isLoading} />
          <StatCard index={6} tone="red" label={t("gg.stat.inactive")} value={num(o?.inactive)} icon={<Power className="size-4" />} loading={overview.isLoading} />
          <StatCard
            index={7}
            tone="blue"
            label={t("gg.stat.setupPending")}
            value={num(o ? o.garages - o.setupDone : undefined)}
            icon={<Wrench className="size-4" />}
            loading={overview.isLoading}
          />
        </div>
      )}

      <p className="mt-6 mb-2 text-sm font-semibold">{t("gg.dash.latest")}</p>
      <DataTable
        columns={columns}
        rows={o?.latest ?? []}
        rowKey={(g) => g.id}
        loading={overview.isLoading}
        onRowClick={canGarages ? (g) => navigate(`/g/${project.id}/garages/${encodeURIComponent(g.id)}`) : undefined}
        empty={<EmptyState icon={<Store className="size-5" />} title={t("gg.garages.empty")} />}
      />
    </>
  );
}
