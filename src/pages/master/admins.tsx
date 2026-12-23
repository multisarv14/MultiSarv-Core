import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { Briefcase, ChevronRight, HardDrive, Network, Ticket, UserRound, Wrench } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { toast } from "sonner";

import { navFor, type MenuKey } from "@/components/layout/nav";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { MODULE_KEYS, MODULE_PERMS, PERMS_OF, toDate, toProfile, type AdminProfile, type ModuleKey, type ModulePerm } from "@/context/session";
import { t, type MsgKey } from "@/i18n";
import { callCore, core, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";

/** Core `admins` live — super admin pahile, mag naav. */
export function useAdmins(enabled = true) {
  const [admins, setAdmins] = useState<AdminProfile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      collection(core().db, "admins"),
      (snap) => {
        const list = snap.docs.map((d) => toProfile(d.id, d.data()));
        const rank = { master: 0, superAdmin: 1, admin: 2 } as const;
        list.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : rank[a.role] - rank[b.role]));
        setAdmins(list);
      },
      (err) => setError(errorMessage(err)),
    );
  }, [enabled]);
  return { admins, error };
}

export interface AuditRow {
  id: string;
  action: string;
  byEmail: string;
  targetEmail: string | null;
  /** What changed, in words (role from → to, projects added / removed). */
  detail: string | null;
  at: Date | null;
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);

/** Readable "what" line of an access / role audit entry. */
function auditDetail(x: Record<string, unknown>): string | null {
  if (x.action === "roleChange") return `Role: ${String(x.from ?? "none")} → ${String(x.to ?? "")}`;
  // Sarvi's own log: which project it started (or was refused) work in, and for which ticket.
  if (x.action === "sarviAccess") return `Sarvi ${String(x.result ?? "")} in ${String(x.projectId ?? "?")}${x.ticketId ? ` · ${String(x.ticketId)}` : ""}`;
  if (x.action === "sarviGrant") return `Sarvi access: ${x.after === true ? "given" : "removed"}`;
  if (x.action === "projectAccessUpdate") {
    const added = list(x.added);
    const removed = list(x.removed);
    const parts = [added.length ? `added ${added.join(", ")}` : "", removed.length ? `removed ${removed.join(", ")}` : ""].filter(Boolean);
    return `Projects: ${parts.join("; ") || (Array.isArray(x.after) ? `set to ${list(x.after).join(", ") || "none"}` : "no change")}`;
  }
  return null;
}

export function useAudit(enabled: boolean) {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      query(collection(core().db, "auditLogs"), orderBy("at", "desc"), limit(40)),
      (snap) =>
        setRows(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              action: String(x.action),
              byEmail: String(x.byEmail ?? ""),
              targetEmail: (x.targetEmail as string | null) ?? null,
              detail: auditDetail(x),
              at: toDate(x.at),
            };
          }),
        ),
      () => setRows([]),
    );
  }, [enabled]);
  return rows;
}

/** Display label only — the stored name is not changed ("CEO Agent" shows as "Sarvi"). */
export const shownName = (a: Pick<AdminProfile, "name" | "uid">) => (/^ceo[\s-]?agent$/i.test(a.name.trim()) || a.uid === "ceo-agent" ? "Sarvi" : a.name);

export type Access = Record<string, MenuKey[]>;

export interface ProjectOption {
  id: string;
  name: string;
}

/**
 * THE project list for access screens (core projects + MultiSarv Core + Sarvi projects), from the server's
 * `projectAccessOptions` — Project Access, its menu table and the Users stat card all use this one list. Master only.
 */
export function useProjectOptions(enabled = true) {
  const [options, setOptions] = useState<ProjectOption[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    callCore<ProjectOption[]>("projectAccessOptions", {})
      .then(setOptions)
      .catch((err) => {
        toast.error(errorMessage(err));
        setOptions([]);
      });
  }, [enabled]);
  return options;
}

/** Project × menu checkbox grid. Rows = the ticked projects only (unticked ones have no menus). */
export function AccessMatrix({ value, onChange, options }: { value: Access; onChange: (a: Access) => void; options: ProjectOption[] }) {
  const toggleProject = (id: string, on: boolean) => {
    const next = { ...value };
    if (on) next[id] = ["dashboard"];
    else delete next[id];
    onChange(next);
  };
  const toggleMenu = (id: string, menu: MenuKey) => {
    const cur = value[id] ?? [];
    const menus = cur.includes(menu) ? cur.filter((m) => m !== menu) : [...cur, menu];
    const next = { ...value, [id]: menus };
    if (!menus.length) delete next[id];
    onChange(next);
  };
  const projects = useProjects();
  // Pratyek project che menus tyachya template pramane (NOAI / SocietySarv).
  const keysOf = (id: string) => navFor(projects.find((p) => p.id === id)).map((n) => n.menu);
  const setAll = (id: string, all: boolean) => onChange({ ...value, [id]: all ? keysOf(id) : ["dashboard"] });

  const [open, setOpen] = useState<string | null>(null);

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-2/60 text-left text-[11px] font-semibold tracking-wide text-muted uppercase">
            <th className="px-3 py-2">Project</th>
            <th className="w-24 px-3 py-2 text-center">Access</th>
            <th className="px-3 py-2">Menus</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {options.map((o) => {
            const p = projects.find((x) => x.id === o.id);
            const nav = navFor(p);
            // Only menus that still exist count — a stale key can never give "9 of 4 menus".
            const menus = value[o.id]?.filter((m) => nav.some((n) => n.menu === m));
            const on = !!menus?.length;
            const picked = menus ?? [];
            const expanded = open === o.id && on;
            return (
              <Fragment key={o.id}>
                <tr className={cn(!on && "text-muted")}>
                  <td className="px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {p ? (
                        <ProjectMark project={p} size="sm" />
                      ) : (
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-surface-2 text-[11px] font-semibold">{o.name.charAt(0)}</span>
                      )}
                      <span className="truncate font-medium">{o.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <Toggle checked={on} onChange={(v) => toggleProject(o.id, v)} size="sm" />
                  </td>
                  <td className="px-3 py-2.5">
                    {on ? (
                      <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : o.id)} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                        <ChevronRight className={cn("size-3.5 transition-transform", expanded && "rotate-90")} />
                        {t("access.home.menuCount", { n: picked.length, total: nav.length })}
                      </button>
                    ) : (
                      <span className="text-xs">{t("access.editor.noAccess")}</span>
                    )}
                  </td>
                </tr>
                {expanded && (
                  <tr className="bg-surface-2/40">
                    <td colSpan={3} className="px-3 py-3">
                      <div className="mb-2 flex justify-end">
                        <button type="button" className="text-[11px] font-medium text-accent hover:underline" onClick={() => setAll(o.id, picked.length !== nav.length)}>
                          {picked.length === nav.length ? t("access.editor.selectNone") : t("access.editor.selectAll")}
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {nav.map((n) => (
                          <label key={n.menu} className="flex cursor-pointer items-center gap-2 text-xs">
                            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={picked.includes(n.menu)} onChange={() => toggleMenu(o.id, n.menu)} />
                            <span className="truncate">{t(n.label)}</span>
                          </label>
                        ))}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export type Modules = Partial<Record<ModuleKey, ModulePerm[]>>;

const MODULE_META: Record<ModuleKey, { label: MsgKey; icon: typeof Ticket }> = {
  clientTickets: { label: "master.nav.clientTickets", icon: Ticket },
  devTickets: { label: "master.nav.devTickets", icon: Wrench },
  projectRegistry: { label: "master.nav.registry", icon: Network },
  companyProfile: { label: "corp.s.company", icon: Briefcase },
  directors: { label: "corp.s.directors", icon: UserRound },
  drive: { label: "master.nav.drive", icon: HardDrive },
};

/** First module of the Company group: a group row is drawn above it. */
const COMPANY_GROUP: ModuleKey = "companyProfile";

/** Master modules (Client / Dev Tickets) × permissions. Dusri permission dili ki View apoaap. */
export function ModuleMatrix({ value, onChange }: { value: Modules; onChange: (m: Modules) => void }) {
  const toggle = (m: ModuleKey, p: ModulePerm) => {
    const cur = value[m] ?? [];
    let next: ModulePerm[];
    if (cur.includes(p)) next = p === "view" ? [] : cur.filter((x) => x !== p);
    else next = p === "view" || cur.includes("view") ? [...cur, p] : ["view", ...cur, p];
    const out = { ...value, [m]: next };
    if (!next.length) delete out[m];
    onChange(out);
  };
  const setAll = (m: ModuleKey, all: boolean) => {
    const out = { ...value };
    if (all) out[m] = [...PERMS_OF[m]];
    else delete out[m];
    onChange(out);
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-2/60 text-left text-[11px] font-semibold tracking-wide text-muted uppercase">
            <th className="px-3 py-2">Module</th>
            {MODULE_PERMS.map((p) => (
              <th key={p} className="px-2 py-2 text-center whitespace-nowrap">
                {t(`tickets.perm.${p}`)}
              </th>
            ))}
            <th className="px-3 py-2 text-right">All</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {MODULE_KEYS.map((m) => {
            const perms = value[m] ?? [];
            const allowed = PERMS_OF[m];
            const Icon = MODULE_META[m].icon;
            return (
              <Fragment key={m}>
                {m === COMPANY_GROUP && (
                  <tr className="bg-surface-2/40">
                    <td colSpan={MODULE_PERMS.length + 2} className="px-3 py-1.5 text-[11px] font-semibold tracking-wide text-muted uppercase">
                      {t("master.nav.companyGroup")}
                    </td>
                  </tr>
                )}
              <tr>
                <td className={cn("px-3 py-2.5", m === "companyProfile" || m === "directors" ? "pl-6" : "")}>
                  <span className="flex items-center gap-2 font-medium whitespace-nowrap">
                    <Icon className="size-4 text-muted" />
                    {t(MODULE_META[m].label)}
                  </span>
                </td>
                {MODULE_PERMS.map((p) => (
                  <td key={p} className="px-2 py-2.5 text-center">
                    {allowed.includes(p) ? (
                      <input type="checkbox" className="size-4 accent-[var(--accent)]" aria-label={`${t(MODULE_META[m].label)} — ${t(`tickets.perm.${p}`)}`} checked={perms.includes(p)} onChange={() => toggle(m, p)} />
                    ) : (
                      <span className="text-muted/50">–</span>
                    )}
                  </td>
                ))}
                <td className="px-3 py-2.5 text-right">
                  <button type="button" className="text-[11px] font-medium text-accent hover:underline" onClick={() => setAll(m, perms.length !== allowed.length)}>
                    {perms.length === allowed.length ? t("access.editor.selectNone") : t("access.editor.selectAll")}
                  </button>
                </td>
              </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
