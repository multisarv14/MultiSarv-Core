import { ArrowDownWideNarrow, ArrowUpNarrowWide, Pencil, Plus, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { KIND_META, TICKET_PICKS, TICKET_PRIORITIES, firstPick, isSarviPerson, isSarviTicket, useTickets, type Ticket, type TicketKind } from "@/api/tickets";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { FilterMenu } from "@/components/ui/FilterMenu";
import { Button, EmptyState, Input, Select } from "@/components/ui/primitives";
import { findTicketProject } from "@/context/projects";
import { hasSarvi, isMaster, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { date, dateTime } from "@/lib/format";

import {
  AssignModal,
  KIND_LABEL,
  ModuleName,
  PersonCell,
  PriorityBadge,
  ProjectName,
  pickLabel,
  sarviRights,
  StatusBadge,
  StatusMenu,
  TicketFormModal,
  useTicketPerms,
} from "./shared";
import { SORT_KEYS, SORT_LABEL, type SortKey } from "./sort";
import { MakeLiveBar } from "./MakeLiveBar";
import { PickTabs } from "./PickTabs";
import { UsageLine } from "@/components/UsageLine";
import { applyView, loadView, pickCounts, saveView, type TicketView } from "./view";

const PAGE = 25;

/** Client Tickets / Dev Tickets — list, search, visible filters and actions. */
function TicketList({ kind }: { kind: TicketKind }) {
  const me = useAdmin();
  const navigate = useNavigate();
  const perms = useTicketPerms(kind);
  const { data, error } = useTickets(kind, !isMaster(me));
  // The last choice is remembered per ticket kind and also drives Next / Previous on the ticket page.
  const [view, setView] = useState<TicketView>(() => loadView(kind));
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [raising, setRaising] = useState(false);
  const [editing, setEditing] = useState<Ticket | null>(null);
  const [assigning, setAssigning] = useState<Ticket | null>(null);
  const base = KIND_META[kind].path;

  const change = (patch: Partial<TicketView>) => {
    const v = { ...view, ...patch };
    setView(v);
    saveView(kind, v);
    setShown(PAGE);
  };

  // Tab counts follow the chosen project (the same rule as the Sarvi page), so a number is what the tab lists for it.
  const counts = useMemo(() => pickCounts(data ?? [], view.project), [data, view.project]);
  // Not chosen yet = the first button that has tickets; the owner's own choice stays.
  const pick = view.status || firstPick((p) => counts[p]);
  const otherPicks = TICKET_PICKS.filter((p) => p !== pick && counts[p] > 0);

  const projects = useMemo(() => [...new Set((data ?? []).map((tk) => tk.projectId))], [data]);
  const assignees = useMemo(() => {
    const m = new Map<string, string>();
    // "CEO Agent" (old name) and "Sarvi" are one entry (display only; stored tickets are unchanged).
    (data ?? []).forEach((tk) => {
      if (!tk.assignedTo) return;
      if (isSarviPerson(tk.assignedTo)) m.set("ceo-agent", "Sarvi");
      else m.set(tk.assignedTo.uid, tk.assignedTo.name);
    });
    return [...m].sort((x, y) => x[1].localeCompare(y[1]));
  }, [data]);

  const rows = useMemo(() => applyView(data ?? [], view, me.uid, q), [data, view, me.uid, q]);
  const visible = rows.slice(0, shown);
  const filtered = !!view.project || !!view.assignee || view.priority !== "all" || view.who !== "all" || !!q;

  const columns: Column<Ticket>[] = [
    {
      key: "id",
      header: t("tickets.col.id"),
      sticky: true,
      cell: (tk) => (
        <Link to={`${base}/${tk.id}`} className="font-mono text-xs font-semibold whitespace-nowrap text-accent hover:underline" onClick={(e) => e.stopPropagation()}>
          {tk.id}
        </Link>
      ),
    },
    {
      key: "title",
      header: t("tickets.col.title"),
      cell: (tk) => (
        <div className="min-w-40 max-w-md">
          <span className="line-clamp-2 font-medium">{tk.title}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            <ProjectName id={tk.projectId} />
            {tk.module ? (
              <>
                {" · "}
                <ModuleName module={tk.module} />
              </>
            ) : null}
          </span>
          <MakeLiveBar ticket={tk} className="mt-1" />
        </div>
      ),
    },
    { key: "priority", header: t("tickets.col.priority"), cell: (tk) => <PriorityBadge priority={tk.priority} /> },
    { key: "assignedTo", header: t("tickets.col.assignedTo"), cell: (tk) => <PersonCell person={tk.assignedTo} />, hideSm: true },
      { key: "status", header: t("tickets.col.status"), cell: (tk) => <StatusBadge status={tk.status} cancelled={tk.cancelled} release={tk.release} queue={tk.deployQueue} limitWait={tk.limitWait} holdReason={tk.holdReason} apkLater={tk.apkLater} apkBuild={tk.apkBuild} hasTask={!!tk.ceoTaskId} apkChoice={tk.apkChoice} /> },
    {
      key: "updated",
      header: t("tickets.col.updated"),
      cell: (tk) => (
        <span className="text-xs whitespace-nowrap text-muted" title={dateTime(tk.updatedAt ?? tk.createdAt)}>
          {date(tk.updatedAt ?? tk.createdAt)}
        </span>
      ),
      hideSm: true,
      hideMd: true,
    },
    {
      key: "action",
      header: t("tickets.col.action"),
      className: "text-right",
      cell: (tk) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {perms.edit && sarviRights(me, tk).work && (
            <Button size="icon" variant="ghost" className="size-8" title={t("tickets.edit")} onClick={() => setEditing(tk)}>
              <Pencil className="size-4" />
            </Button>
          )}
          {perms.assign && (!isSarviTicket(tk) || hasSarvi(me)) && (
            <Button
              size="icon"
              variant="ghost"
              className="size-8"
              title={tk.assignedTo ? t("tickets.reassign") : t("tickets.assign")}
              onClick={() => setAssigning(tk)}
            >
              <UserPlus className="size-4" />
            </Button>
          )}
          {perms.status && <StatusMenu ticket={tk} />}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t(KIND_LABEL[kind])}
        description={t(kind === "client" ? "tickets.client.desc" : "tickets.dev.desc")}
        actions={
          perms.raise && (
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setRaising(true)}>
              {t("tickets.raise")}
            </Button>
          )
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="w-full">
          <PickTabs value={pick} counts={counts} onChange={(p) => change({ status: p })} />
        </div>
      </div>

      {/* Search on the left, ONE Filter button at the far right. The panel holds project, assignee, priority and sort; the last choice is saved. */}
      <div className="mb-4 flex items-center gap-2">
        <div className="min-w-0 flex-1 md:max-w-xs md:flex-none md:basis-64">
          <Input
            icon={<Search className="size-4" />}
            placeholder={t("tickets.search")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
          />
        </div>
        <FilterMenu
          active={[view.project, view.assignee, view.priority !== "all", view.who !== "all"].filter(Boolean).length}
          onReset={() => change({ project: "", assignee: "", priority: "all", who: "all" })}
        >
          {projects.length > 1 && (
            <Select aria-label={t("tickets.filter.allProjects")} value={view.project} onChange={(e) => change({ project: e.target.value })}>
              <option value="">{t("tickets.filter.allProjects")}</option>
              {projects.map((id) => (
                <option key={id} value={id}>
                  {findTicketProject(id)?.name ?? id}
                </option>
              ))}
            </Select>
          )}
          <Select aria-label={t("tickets.filter.allAssignees")} value={view.assignee} onChange={(e) => change({ assignee: e.target.value })}>
            <option value="">{t("tickets.filter.allAssignees")}</option>
            {assignees.map(([uid, name]) => (
              <option key={uid} value={uid}>
                {name}
              </option>
            ))}
          </Select>
          <Select aria-label={t("tickets.filter.allPriorities")} value={view.priority} onChange={(e) => change({ priority: e.target.value as TicketView["priority"] })}>
            <option value="all">{t("tickets.filter.allPriorities")}</option>
            {TICKET_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </option>
            ))}
          </Select>
          <div className="flex items-center gap-2">
            <Select className="min-w-0 flex-1" aria-label={t("tickets.sort.label")} value={view.sort} onChange={(e) => change({ sort: e.target.value as SortKey })}>
              {SORT_KEYS.map((k) => (
                <option key={k} value={k}>
                  {t("tickets.sort.label")}: {t(SORT_LABEL[k])}
                </option>
              ))}
            </Select>
            <Button
              size="icon"
              title={t(view.dir === "asc" ? "tickets.sort.asc" : "tickets.sort.desc")}
              aria-label={t(view.dir === "asc" ? "tickets.sort.asc" : "tickets.sort.desc")}
              onClick={() => change({ dir: view.dir === "asc" ? "desc" : "asc" })}
            >
              {view.dir === "asc" ? <ArrowUpNarrowWide className="size-4" /> : <ArrowDownWideNarrow className="size-4" />}
            </Button>
          </div>
        </FilterMenu>
      </div>

      {error ? (
        <ErrorState error={new Error(error)} />
      ) : (
        <DataTable
          columns={columns}
          rows={visible}
          rowKey={(tk) => tk.id}
          loading={!data}
          onRowClick={(tk) => navigate(`${base}/${tk.id}`)}
          card={(tk) => (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-accent">{tk.id}</span>
                <StatusBadge status={tk.status} cancelled={tk.cancelled} release={tk.release} queue={tk.deployQueue} limitWait={tk.limitWait} holdReason={tk.holdReason} apkLater={tk.apkLater} apkBuild={tk.apkBuild} hasTask={!!tk.ceoTaskId} apkChoice={tk.apkChoice} />
              </div>
              <p className="line-clamp-2 text-sm font-medium">{tk.title}</p>
              <MakeLiveBar ticket={tk} />
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted">
                <PriorityBadge priority={tk.priority} />
                <PersonCell person={tk.assignedTo} />
                <span>{date(tk.updatedAt ?? tk.createdAt)}</span>
              </div>
            </div>
          )}
          empty={
            <EmptyState
              title={data?.length ? (!filtered && otherPicks.length ? t("tickets.nothingHere") : t("tickets.noMatch")) : t("tickets.empty")}
              description={!data?.length && perms.raise ? t("tickets.emptyHint") : undefined}
              action={
                !data?.length && perms.raise ? (
                  <Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setRaising(true)}>
                    {t("tickets.raise")}
                  </Button>
                ) : (
                  !filtered &&
                  otherPicks.length > 0 && (
                    <div className="flex flex-wrap justify-center gap-1.5">
                      {otherPicks.map((p) => (
                        <button key={p} type="button" onClick={() => change({ status: p })} className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-semibold text-accent hover:bg-accent/20">
                          {t("ceo.f.inTab", { n: counts[p], tab: pickLabel(p) })}
                        </button>
                      ))}
                    </div>
                  )
                )
              }
            />
          }
        />
      )}
      {rows.length > shown && (
        <div className="mt-3 flex items-center justify-center gap-3 text-xs text-muted">
          {t("tickets.showing", { shown: visible.length, total: rows.length })}
          <Button size="sm" onClick={() => setShown((n) => n + PAGE)}>
            {t("tickets.loadMore")}
          </Button>
        </div>
      )}

      {/* Claude usage: one small line at the very bottom (Sarvi account, so only with Sarvi access). */}
      {hasSarvi(me) && <UsageLine className="mt-4 border-t border-border pt-2" />}

      <TicketFormModal kind={kind} open={raising} onClose={() => setRaising(false)} onRaised={(id) => navigate(`${base}/${id}`)} />
      <TicketFormModal kind={kind} ticket={editing} open={!!editing} onClose={() => setEditing(null)} />
      <AssignModal ticket={assigning} onClose={() => setAssigning(null)} />
    </>
  );
}

export const ClientTickets = () => <TicketList key="client" kind="client" />;
export const DevTickets = () => <TicketList key="dev" kind="dev" />;
