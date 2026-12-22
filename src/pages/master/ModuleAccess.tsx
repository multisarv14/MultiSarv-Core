import { Check, Crown, LayoutGrid, RotateCcw, Sparkles, Users as UsersIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { useRoles } from "@/api/core";
import { PageHeader } from "@/components/ui/data";
import { Avatar, Badge, Button, Card, EmptyState, Label, Select, Skeleton } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";

import { ModuleMatrix, shownName, useAdmins, type Modules } from "./admins";

const key = (a: Record<string, string[] | undefined>) =>
  JSON.stringify(
    Object.keys(a)
      .filter((id) => a[id]?.length)
      .sort()
      .map((id) => [id, [...a[id]!].sort()]),
  );

/**
 * Settings → Module Access: pick a user, then give or remove their panel module rights.
 * Projects and the menus per project live on the Project Access tab.
 */
export function ModuleAccess() {
  const { admins } = useAdmins();
  const { roles } = useRoles();
  const [params, setParams] = useSearchParams();
  const [modules, setModules] = useState<Modules>({});
  const [saving, setSaving] = useState(false);

  // `?admin=<uid>` keeps old links working; otherwise nobody is selected until one is picked.
  const selectedId = params.get("admin") ?? "";
  const selected = admins?.find((a) => a.uid === selectedId) ?? null;
  const savedKey = selected ? key(selected.modules) : "";

  // Another user picked (or the server changed): reset the draft.
  useEffect(() => {
    if (selected) setModules(structuredClone(selected.modules));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.uid, savedKey]);

  const dirty = !!selected && key(modules) !== savedKey;

  const save = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await callCore("updateAdmin", { uid: selected.uid, modules });
      toast.success(t("access.admins.saved", { name: shownName(selected) }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title={t("master.nav.access")} description={t("master.access.subtitle")} />

      {!admins ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : admins.length === 0 ? (
        <Card>
          <EmptyState
            icon={<UsersIcon className="size-5" />}
            title={t("access.admins.empty")}
            action={
              <Link to="/settings/users">
                <Button size="sm" variant="primary">
                  {t("access.admins.add")}
                </Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="max-w-3xl space-y-5">
          <div>
            <Label>{t("master.projectAccess.user")}</Label>
            <Select
              value={selected?.uid ?? ""}
              onChange={(e) => setParams(e.target.value ? { admin: e.target.value } : {}, { replace: true })}
              aria-label={t("master.projectAccess.user")}
            >
              <option value="">{t("master.projectAccess.pickUser")}</option>
              {admins.map((a) => (
                <option key={a.uid} value={a.uid}>
                  {shownName(a)} ({a.email}){a.active ? "" : ` — ${t("access.filter.disabled")}`}
                </option>
              ))}
            </Select>
          </div>

          {selected && (
            <Card key={selected.uid} className="p-4">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Avatar name={selected.name || selected.email} seed={selected.uid} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold">{shownName(selected)}</p>
                    {selected.role !== "admin" ? (
                      <Badge tone={selected.role === "master" ? "amber" : "violet"}>
                        <Crown className="size-3" /> {t(selected.role === "master" ? "access.role.master" : "access.role.superAdmin")}
                      </Badge>
                    ) : (
                      <Badge tone="blue">{roles?.find((r) => r.id === selected.roleId)?.name ?? t("access.role.admin")}</Badge>
                    )}
                    {!selected.active && <Badge tone="red">{t("access.filter.disabled")}</Badge>}
                  </div>
                  <p className="truncate text-xs text-muted">{selected.email}</p>
                </div>
              </div>

              {selected.role !== "admin" ? (
                <div className="flex items-center gap-3 rounded-xl border border-dashed border-violet-500/40 bg-violet-500/5 p-4 text-sm">
                  <Sparkles className="size-5 shrink-0 text-violet-500" />
                  {t("access.editor.superAll")}
                </div>
              ) : (
                <>
                  <div className="mb-3 flex items-baseline justify-between gap-3">
                    <span className="flex items-center gap-1.5 text-xs font-medium">
                      <LayoutGrid className="size-3.5" /> {t("master.access.modules")}
                    </span>
                    <span className="text-[11px] text-muted">{t("master.access.modulesHint")}</span>
                  </div>
                  <ModuleMatrix value={modules} onChange={setModules} />
                  <div className="mt-5 flex items-center justify-end gap-2">
                    {dirty && <span className="mr-auto text-xs text-amber-600 dark:text-amber-400">{t("master.access.unsaved")}</span>}
                    <Button icon={<RotateCcw className="size-3.5" />} disabled={!dirty || saving} onClick={() => setModules(structuredClone(selected.modules))}>
                      {t("master.access.reset")}
                    </Button>
                    <Button variant="primary" icon={<Check className="size-4" />} loading={saving} disabled={!dirty} onClick={save}>
                      {t("act.save")}
                    </Button>
                  </div>
                </>
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
