import { Check, Crown, Eye, KeyRound, Layers, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useRoles } from "@/api/core";
import { PageHeader } from "@/components/ui/data";
import { Avatar, Badge, Button, Card, EmptyState, Label, Select, Skeleton } from "@/components/ui/primitives";
import { type AdminProfile } from "@/context/session";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";

import { AccessMatrix, shownName, useAdmins, useProjectOptions, type Access, type ProjectOption as Option } from "./admins";

interface Preview {
  name: string;
  allProjects: boolean;
  projects: { id: string; name: string; menus: string[]; clientTickets: number; devTickets: number }[];
  hiddenProjects: { id: string; name: string }[];
}

/** "View as this user", read-only: the server works out what the user sees (same rules as the real checks). */
function ViewAsUser({ uid }: { uid: string }) {
  const [data, setData] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setData(null), [uid]);
  const load = async () => {
    setBusy(true);
    try {
      setData(await callCore<Preview>("previewAccess", { uid }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mt-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-xs text-muted">{t("master.projectAccess.viewHint")}</p>
        <Button icon={<Eye className="size-4" />} loading={busy} onClick={load}>
          {t("master.projectAccess.view")}
        </Button>
      </div>
      {data && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium">{t("master.projectAccess.viewVisible", { n: data.projects.length })}</p>
          <ul className="divide-y divide-border rounded-xl border border-border text-sm">
            {data.projects.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="text-xs text-muted tabular">
                  {p.menus.includes("*") ? "all menus" : `${p.menus.length} menus`} · Client {p.clientTickets} · Dev {p.devTickets}
                </span>
              </li>
            ))}
          </ul>
          {data.hiddenProjects.length > 0 && <p className="text-xs text-muted">{t("master.projectAccess.viewHidden", { names: data.hiddenProjects.map((p) => p.name).join(", ") })}</p>}
        </div>
      )}
    </Card>
  );
}

const key = (ids: string[]) => [...ids].sort().join("|");
const menuKey = (a: Access) =>
  JSON.stringify(
    Object.keys(a)
      .filter((id) => a[id]?.length)
      .sort()
      .map((id) => [id, [...a[id]].sort()]),
  );

/** What a user can reach today when Project Access was never saved for them (server `legacyProjectIds`). */
function currentIds(a: AdminProfile, options: Option[]): string[] {
  if (a.projectAccess) return a.projectAccess;
  if (a.role !== "admin") return options.map((o) => o.id);
  return ["multisarv", ...Object.keys(a.projects).filter((id) => a.projects[id]?.length)];
}

/**
 * Settings > Users & Access > Project Access (Master only).
 * Pick a user, tick the projects they may access, Save. Applies to everyone except Master, super admins included.
 * The server (`setProjectAccess`) and the Firestore / Storage rules enforce it; every change is written to the audit log.
 */
export function ProjectAccess() {
  const { admins } = useAdmins();
  const options = useProjectOptions();
  const { roles } = useRoles();
  const [uid, setUid] = useState("");
  const [draft, setDraft] = useState<string[]>([]);
  const [menus, setMenus] = useState<Access>({});
  const [saving, setSaving] = useState(false);
  // DEV-000231: the per-user "Sarvi access" tick (only Master reaches this page).
  const [sarvi, setSarvi] = useState(false);

  // Master has every project, so only the other users are listed.
  const users = useMemo(() => (admins ?? []).filter((a) => a.role !== "master"), [admins]);
  const selected = users.find((a) => a.uid === uid) ?? null;
  const saved = useMemo(() => (selected && options ? currentIds(selected, options) : []), [selected, options]);
  const savedKey = key(saved);

  // Another user picked, or the server changed the saved list: reset the ticks.
  useEffect(() => {
    setDraft(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.uid, savedKey]);

  // Menus per project (moved here from Module Access): admins only; super admins and Master see every menu.
  const menusEditable = selected?.role === "admin";
  const savedMenusKey = selected ? menuKey(selected.projects) : "";
  useEffect(() => {
    setMenus(selected ? structuredClone(selected.projects) : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.uid, savedMenusKey]);

  useEffect(() => {
    setSarvi(!!selected?.sarviAccess);
  }, [selected?.uid, selected?.sarviAccess]);

  // Sarvi's own account is not a user who gives Sarvi work.
  const canGrantSarvi = !!selected && selected.uid !== "ceo-agent";
  const sarviDirty = canGrantSarvi && sarvi !== selected.sarviAccess;
  const projectsDirty = !!selected && (key(draft) !== savedKey || selected.projectAccess === null);
  const menusDirty = !!selected && menusEditable && menuKey(menus) !== savedMenusKey;
  const dirty = projectsDirty || menusDirty || sarviDirty;

  // Unticking a project also drops its menus, so the two lists can never disagree.
  const toggle = (id: string) => {
    if (draft.includes(id)) {
      setDraft((d) => d.filter((x) => x !== id));
      setMenus((m) => Object.fromEntries(Object.entries(m).filter(([k]) => k !== id)));
    } else setDraft((d) => [...d, id]);
  };

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      if (projectsDirty) await callCore("setProjectAccess", { uid: selected.uid, projects: draft });
      if (menusDirty) await callCore("updateAdmin", { uid: selected.uid, projects: menus });
      if (sarviDirty) await callCore("setSarviAccess", { uid: selected.uid, allow: sarvi });
      toast.success(t("master.projectAccess.saved", { name: shownName(selected) }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title={t("master.nav.projectAccess")} description={t("master.projectAccess.subtitle")} />

      {!admins || !options ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : (
        <div className="max-w-3xl space-y-5">
          <div>
            <Label>{t("master.projectAccess.user")}</Label>
            <Select value={uid} onChange={(e) => setUid(e.target.value)} aria-label={t("master.projectAccess.user")}>
              <option value="">{t("master.projectAccess.pickUser")}</option>
              {users.map((a) => (
                <option key={a.uid} value={a.uid}>
                  {shownName(a)} ({a.email}){a.active ? "" : ` — ${t("access.filter.disabled")}`}
                </option>
              ))}
            </Select>
          </div>

          {selected && (
            <Card className="p-4">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Avatar name={selected.name || selected.email} seed={selected.uid} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">{shownName(selected)}</p>
                    {selected.role === "superAdmin" ? (
                      <Badge tone="violet">
                        <Crown className="size-3" /> {t("access.role.superAdmin")}
                      </Badge>
                    ) : (
                      <Badge tone="blue">{roles?.find((r) => r.id === selected.roleId)?.name ?? t("access.role.admin")}</Badge>
                    )}
                  </div>
                  <p className="truncate text-xs text-muted">{selected.email}</p>
                </div>
              </div>

              {selected.projectAccess === null && <p className="mb-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">{t("master.projectAccess.legacy")}</p>}

              <div className="mb-2 flex items-baseline justify-between gap-3">
                <span className="flex items-center gap-1.5 text-xs font-medium">
                  <Layers className="size-3.5" /> {t("master.projectAccess.projects")}
                </span>
                <span className="text-[11px] text-muted">{t("master.projectAccess.selected", { n: draft.length, total: options.length })}</span>
              </div>

              {options.length === 0 ? (
                <EmptyState icon={<Layers className="size-5" />} title={t("master.projectAccess.empty")} />
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {options.map((o) => (
                    <li key={o.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 text-sm hover:bg-surface-2/60">
                        <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={draft.includes(o.id)} onChange={() => toggle(o.id)} />
                        <span className="min-w-0 flex-1 truncate font-medium">{o.name}</span>
                        <span className="text-[11px] text-muted">{o.id}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}

              {draft.length === 0 && <p className="mt-3 text-xs text-muted">{t("master.projectAccess.none")}</p>}

              {menusEditable && (
                <>
                  <div className="mt-6 mb-2 flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-xs font-medium">
                      <KeyRound className="size-3.5" /> {t("access.editor.access")}
                    </span>
                    <span className="text-[11px] text-muted">{t("access.editor.accessHint")}</span>
                  </div>
                  <AccessMatrix value={menus} onChange={setMenus} options={options.filter((o) => draft.includes(o.id))} />
                </>
              )}

              {canGrantSarvi && (
                <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-border px-3 py-2.5 text-sm hover:bg-surface-2/60">
                  <input type="checkbox" className="mt-0.5 size-4 accent-[var(--accent)]" checked={sarvi} onChange={(e) => setSarvi(e.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{t("master.projectAccess.sarvi")}</span>
                    <span className="block text-[11px] text-muted">{t("master.projectAccess.sarviHint")}</span>
                  </span>
                </label>
              )}

              <div className="mt-5 flex items-center justify-end gap-2">
                {dirty && <span className="mr-auto text-xs text-amber-600 dark:text-amber-400">{t("master.access.unsaved")}</span>}
                <Button icon={<RotateCcw className="size-3.5" />} disabled={!dirty || saving} onClick={() => {
                    setDraft(saved);
                    setMenus(structuredClone(selected.projects));
                    setSarvi(selected.sarviAccess);
                  }}>
                  {t("master.access.reset")}
                </Button>
                <Button variant="primary" icon={<Check className="size-4" />} loading={saving} disabled={!dirty} onClick={save}>
                  {t("act.save")}
                </Button>
              </div>
            </Card>
          )}
          {selected && <ViewAsUser uid={selected.uid} />}
        </div>
      )}
    </>
  );
}
