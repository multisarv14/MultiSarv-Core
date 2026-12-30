import { sendPasswordResetEmail, signInWithEmailAndPassword } from "firebase/auth";
import {
  Activity,
  Check,
  Copy,
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Link2,
  LockKeyhole,
  Lock,
  Mail,
  Pencil,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users as UsersIcon,
  UserX,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { useRoles, type CoreRole } from "@/api/core";

import { navFor } from "@/components/layout/nav";
import { CountUp, rise } from "@/components/ui/motion";
import { DataTable, PageHeader, StatCard, type Column } from "@/components/ui/data";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { FilterMenu } from "@/components/ui/FilterMenu";
import { Avatar, Badge, Button, Card, EmptyState, Input, Label, Segmented, Select, Skeleton, Toggle } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";
import { MASTER_EMAIL, useAdmin, type AdminProfile, type AdminRole } from "@/context/session";
import { getLang, t, tMaybe } from "@/i18n";
import { ago, dateTime, num } from "@/lib/format";
import { callCore, core, errorMessage } from "@/lib/firebase";
import { passwordProblem } from "@/lib/password";
import { cn, copyText } from "@/lib/utils";

import { shownName, useAdmins, useAudit, useProjectOptions, type AuditRow } from "./admins";

type Filter = "all" | "active" | "disabled";

const ROLE_RANK: Record<AdminRole, number> = { admin: 0, superAdmin: 1, master: 2 };

/** Settings → Users: admins add / edit / disable / remove, ani activity. Access → Module Access. */
export function Users() {
  const me = useAdmin();
  const navigate = useNavigate();
  const projects = useProjects();
  const { admins, error } = useAdmins();
  // Same project list as Project Access (Master); others see the registry list plus MultiSarv Core.
  const options = useProjectOptions(me.role === "master");
  const [tab, setTab] = useState<"admins" | "activity">("admins");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<AdminProfile | "new" | null>(null);
  const [removing, setRemoving] = useState<AdminProfile | null>(null);
  const [resetting, setResetting] = useState<AdminProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const audit = useAudit(tab === "activity");
  const { roles } = useRoles();

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (admins ?? []).filter(
      (a) =>
        (filter === "all" || (filter === "active" ? a.active : !a.active)) &&
        (!term || a.name.toLowerCase().includes(term) || a.email.includes(term)),
    );
  }, [admins, filter, q]);

  const stats = {
    total: admins?.length ?? 0,
    active: admins?.filter((a) => a.active).length ?? 0,
    supers: admins?.filter((a) => a.role !== "admin").length ?? 0,
  };

  const setActive = async (a: AdminProfile, active: boolean) => {
    setBusy(a.uid);
    try {
      await callCore("updateAdmin", { uid: a.uid, active });
      toast.success(active ? t("access.admins.enabled", { name: a.name }) : t("access.admins.disabled", { name: a.name }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  // DEV-000231: only Master sees and flips this switch (server `setSarviAccess` checks too).
  const setSarvi = async (a: AdminProfile, allow: boolean) => {
    setBusy(a.uid);
    try {
      await callCore("setSarviAccess", { uid: a.uid, allow });
      toast.success(t("master.projectAccess.saved", { name: a.name }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(removing.uid);
    try {
      await callCore("deleteAdmin", { uid: removing.uid });
      toast.success(t("access.admins.deleted", { name: removing.name }));
      setRemoving(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title={t("master.nav.users")}
        description={t("master.users.subtitle")}
        actions={
          <Button variant="primary" icon={<UserPlus className="size-4" />} onClick={() => setEditing("new")}>
            {t("access.admins.add")}
          </Button>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard index={0} label={t("access.stat.total")} icon={<UsersIcon className="size-4" />} loading={!admins} value={<CountUp value={stats.total} format={num} />} />
        <StatCard index={1} tone="green" label={t("access.stat.active")} icon={<Check className="size-4" />} loading={!admins} value={<CountUp value={stats.active} format={num} />} />
        <StatCard index={2} tone="violet" label={t("access.stat.supers")} icon={<Crown className="size-4" />} loading={!admins} value={<CountUp value={stats.supers} format={num} />} />
        <StatCard index={3} tone="blue" label={t("access.stat.projects")} icon={<Layers className="size-4" />} value={<CountUp value={options?.length ?? projects.length + 1} format={num} />} />
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "admins", label: t("access.admins.tab"), count: stats.total },
            { value: "activity", label: t("access.activity.tab") },
          ]}
        />
        {tab === "admins" && (
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
              <Input icon={<Search className="size-4" />} placeholder={t("access.admins.search")} value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <FilterMenu active={filter !== "all" ? 1 : 0} onReset={() => setFilter("all")}>
              <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label={t("access.filter.all")}>
                <option value="all">{t("access.filter.all")}</option>
                <option value="active">{t("access.filter.active")}</option>
                <option value="disabled">{t("access.filter.disabled")}</option>
              </Select>
            </FilterMenu>
          </div>
        )}
      </div>

      {tab === "activity" ? (
        <ActivityList rows={audit} />
      ) : error ? (
        <Card>
          <EmptyState icon={<Lock className="size-5" />} title={t("err.generic")} description={error} />
        </Card>
      ) : !admins ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 rounded-2xl" />
          ))}
        </div>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState icon={<UsersIcon className="size-5" />} title={t("access.admins.empty")} />
        </Card>
      ) : (
        <UsersTable
          list={list}
          roles={roles}
          meUid={me.uid}
          busy={busy}
          onEdit={setEditing}
          onAccess={(a) => navigate(`/settings/access?admin=${a.uid}`)}
          onToggle={setActive}
          onSarvi={setSarvi}
          onDelete={setRemoving}
          onReset={setResetting}
        />
      )}

      <ResetPasswordDialog target={resetting} canSet={me.role === "master"} selfUid={me.uid} onClose={() => setResetting(null)} />
      <AdminEditor target={editing} onClose={() => setEditing(null)} self={me.uid} roles={roles} />
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        onConfirm={remove}
        tone="danger"
        loading={!!removing && busy === removing.uid}
        title={t("access.admins.deleteTitle", { name: removing?.name ?? "" })}
        description={t("access.admins.deleteDesc")}
        confirmLabel={t("access.admins.delete")}
      />
    </>
  );
}

/** Online = heartbeat in the last 3 minutes. The signed-in user is online by definition while this page is open. */
const ONLINE_MS = 3 * 60_000;
const isOnline = (a: AdminProfile, self: boolean, nowMs: number) => a.active && (self || (!!a.lastSeenAt && nowMs - a.lastSeenAt.getTime() < ONLINE_MS));

interface UsersTableProps {
  list: AdminProfile[];
  roles: CoreRole[] | null | undefined;
  meUid: string;
  busy: string | null;
  onEdit: (a: AdminProfile) => void;
  onAccess: (a: AdminProfile) => void;
  onToggle: (a: AdminProfile, v: boolean) => void;
  onSarvi: (a: AdminProfile, v: boolean) => void;
  onDelete: (a: AdminProfile) => void;
  onReset: (a: AdminProfile) => void;
}

function UsersTable({ list, roles, meUid, busy, onEdit, onAccess, onToggle, onSarvi, onDelete, onReset }: UsersTableProps) {
  const all = useProjects();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const [detail, setDetail] = useState<AdminProfile | null>(null);
  // Only Master may touch a Master account (the server enforces it too).
  const meIsMaster = useAdmin().role === "master";
  const locked = (a: AdminProfile) => (a.role === "master" || a.sarviAccess) && !meIsMaster;

  /** Role tags: "Super admin" (if super) + the Settings → Roles name (Owner / Developer / Support Executive…). */
  const roleTags = (a: AdminProfile) => {
    const custom = roles?.find((r) => r.id === a.roleId)?.name;
    return (
      <div className="flex flex-wrap items-center gap-1">
        {a.role === "master" ? (
          <Badge tone="amber">
            <Crown className="size-3" /> {t("access.role.master")}
          </Badge>
        ) : a.role === "superAdmin" ? (
          <Badge tone="violet">
            <Crown className="size-3" /> {t("access.role.superAdmin")}
          </Badge>
        ) : (
          !custom && <Badge tone="blue">{t("access.role.admin")}</Badge>
        )}
        {custom && <Badge tone="cyan">{custom}</Badge>}
      </div>
    );
  };

  // One source of truth (Project Access): the ticked projects. Not migrated yet → what the user could reach before.
  const projectIds = (a: AdminProfile): string[] | null =>
    a.role === "master" ? null : (a.projectAccess ?? (a.role === "admin" ? ["multisarv", ...Object.keys(a.projects).filter((id) => a.projects[id]?.length)] : null));

  const accessCell = (a: AdminProfile) => {
    const ids = projectIds(a);
    if (ids === null)
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted">
          <Sparkles className="size-3.5 text-violet-500" /> {t("access.admins.everything")}
        </span>
      );
    const n = ids.length;
    if (n === 0) return <span className="text-xs text-muted">{t("access.admins.noProjects")}</span>;
    return (
      <button type="button" onClick={() => setDetail(a)} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/60 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap hover:border-accent/40 hover:text-accent">
        {n} {n === 1 ? "project" : "projects"}
      </button>
    );
  };

  const nameCell = (a: AdminProfile) => {
    const self = a.uid === meUid;
    const on = isOnline(a, self, nowMs);
    return (
      <div className="flex min-w-0 items-center gap-3">
        <div className="relative shrink-0">
          <Avatar name={shownName(a) || a.email} seed={a.uid} />
          <span title={on ? "Online" : "Offline"} className={cn("absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-surface", on ? "bg-emerald-500" : "bg-zinc-400")} />
        </div>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <span className="truncate">{shownName(a)}</span>
            {self && <Badge tone="accent">{t("access.admins.you")}</Badge>}
          </p>
          <p className="truncate text-xs text-muted">{a.email}</p>
        </div>
      </div>
    );
  };

  const lastActive = (a: AdminProfile) =>
    a.uid === meUid ? (
      <span className="text-xs">just now</span>
    ) : (
      <span className="text-xs whitespace-nowrap text-muted" title={dateTime(a.lastSeenAt)}>
        {a.lastSeenAt ? ago(a.lastSeenAt) : "Never"}
      </span>
    );

  const actions = (a: AdminProfile) => (
    <div className="flex items-center justify-end gap-0.5 whitespace-nowrap">
      <Button size="icon" variant="ghost" className="size-8" title={t("master.nav.access")} aria-label={t("master.nav.access")} onClick={() => onAccess(a)}>
        <ShieldCheck className="size-4" />
      </Button>
      <Button size="icon" variant="ghost" className="size-8" title={t("reset.title")} aria-label={t("reset.title")} disabled={!a.active || locked(a)} onClick={() => onReset(a)}>
        <KeyRound className="size-4" />
      </Button>
      <Button size="icon" variant="ghost" className="size-8" title={t("master.users.edit")} aria-label={t("master.users.edit")} disabled={locked(a)} onClick={() => onEdit(a)}>
        <Pencil className="size-4" />
      </Button>
      <Button size="icon" variant="ghost" className="size-8 text-rose-500 hover:text-rose-600" disabled={a.uid === meUid || locked(a)} title={t("access.admins.delete")} aria-label={t("access.admins.delete")} onClick={() => onDelete(a)}>
        <Trash2 className="size-4" />
      </Button>
    </div>
  );

  const toggle = (a: AdminProfile) => <Toggle checked={a.active} disabled={a.uid === meUid || busy === a.uid || locked(a)} onChange={(v) => onToggle(a, v)} size="sm" />;

  // May this user give Sarvi work? Master always may (switch locked on); Sarvi's own account has no switch.
  const sarviSwitch = (a: AdminProfile) =>
    a.uid === "ceo-agent" ? (
      <span className="text-xs text-muted">—</span>
    ) : (
      <span title={t("master.projectAccess.sarviHint")} className="inline-flex">
        <Toggle checked={a.role === "master" || a.sarviAccess} disabled={a.role === "master" || busy === a.uid} onChange={(v) => onSarvi(a, v)} size="sm" />
      </span>
    );

  const columns: Column<AdminProfile>[] = [
    { key: "name", header: "Name", cell: nameCell, className: "min-w-48" },
    { key: "role", header: "Role", cell: roleTags },
    { key: "access", header: "Access", cell: accessCell },
    { key: "last", header: "Last active", cell: lastActive, hideSm: true },
    { key: "active", header: "Active", cell: toggle },
    ...(meIsMaster ? [{ key: "sarvi", header: t("master.projectAccess.sarvi"), cell: sarviSwitch } satisfies Column<AdminProfile>] : []),
    { key: "actions", header: <span className="block text-right">Actions</span>, cell: actions },
  ];

  return (
    <>
      <DataTable
        columns={columns}
        rows={list}
        rowKey={(a) => a.uid}
        rowClass={(a) => (a.active ? undefined : "opacity-60")}
        card={(a) => (
          <div className="space-y-3">
            {nameCell(a)}
            <div className="flex flex-wrap items-center gap-2">
              {roleTags(a)}
              {lastActive(a)}
            </div>
            {accessCell(a)}
            {meIsMaster && (
              <div className="flex items-center gap-2 text-xs font-medium">
                {sarviSwitch(a)} {t("master.projectAccess.sarvi")}
              </div>
            )}
            <div className="flex items-center justify-between">
              {toggle(a)}
              {actions(a)}
            </div>
          </div>
        )}
      />
      <Modal open={!!detail} onClose={() => setDetail(null)} size="sm" title={detail ? `${shownName(detail)} — projects` : ""} description="Menus this user can open in each project (allowed / total).">
        <ul className="divide-y divide-border">
          {detail &&
            (projectIds(detail) ?? []).map((id) => {
              const p = all.find((x) => x.id === id);
              const nav = navFor(p).map((n) => n.menu as string);
              // Only menus that still exist count, so a stale key can never give "9 of 4".
              const own = detail.role === "admin" ? (detail.projects[id] ?? []).filter((m) => nav.includes(m)).length : nav.length;
              return (
                <li key={id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 truncate font-medium">{p?.name ?? (id === "multisarv" ? "MultiSarv Core" : id)}</span>
                  <span className="shrink-0 text-xs text-muted tabular">
                    {own}/{nav.length} menus
                  </span>
                </li>
              );
            })}
        </ul>
      </Modal>
    </>
  );
}

const ACTION_ICON: Record<string, typeof UserPlus> = { create: UserPlus, update: Pencil, delete: UserX, passwordReset: LockKeyhole, passwordSet: LockKeyhole, roleChange: Crown, projectAccessUpdate: Layers, sarviGrant: KeyRound };

/**
 * Password for one user. Master: set a new password right here (`adminSetPassword`, Master-only on the server too).
 * Super admin and Master: send a reset email (Firebase Auth) or make a reset link to share (`adminResetPassword`).
 */
function ResetPasswordDialog({ target, canSet, selfUid, onClose }: { target: AdminProfile | null; canSet: boolean; selfUid: string; onClose: () => void }) {
  const [busy, setBusy] = useState<"email" | "link" | "set" | null>(null);
  const [result, setResult] = useState<{ link: string; emailed: boolean } | null>(null);
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  // Kept only in this dialog (for Copy), cleared when it closes.
  const [setDone, setSetDone] = useState<{ email: string; password: string; signedOut: boolean } | null>(null);

  useEffect(() => {
    setResult(null);
    setSetDone(null);
    setPassword("");
    setShow(false);
  }, [target]);

  const run = async (mode: "email" | "link") => {
    if (!target) return;
    setBusy(mode);
    try {
      const { email, link } = await callCore<{ email: string; link: string }>("adminResetPassword", { uid: target.uid });
      if (mode === "email") {
        const { auth } = core();
        auth.languageCode = getLang();
        await sendPasswordResetEmail(auth, email, { url: `${location.origin}${import.meta.env.BASE_URL}login` }).catch(() => sendPasswordResetEmail(auth, email));
        toast.success(t("reset.sent", { email }));
      }
      setResult({ link, emailed: mode === "email" });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const pwProblem = passwordProblem(password);
  const setNow = async () => {
    if (!target || pwProblem) return;
    setBusy("set");
    try {
      const { email, signedOut } = await callCore<{ email: string; signedOut: boolean }>("adminSetPassword", { uid: target.uid, password });
      // Own account: Auth may end this session after a password change, so sign in again with the new one.
      if (target.uid === selfUid) await signInWithEmailAndPassword(core().auth, email, password).catch(() => {});
      setSetDone({ email, password, signedOut });
      setPassword("");
      toast.success(t("setpw.done", { name: target.name }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const done = !!result || !!setDone;

  return (
    <Modal
      open={!!target}
      onClose={busy ? () => {} : onClose}
      size="md"
      title={canSet ? t("setpw.title") : t("reset.title")}
      description={target ? `${target.name} · ${target.email}` : undefined}
      footer={
        done ? (
          <Button variant="primary" onClick={onClose}>
            {t("act.close")}
          </Button>
        ) : (
          <>
            <Button icon={<Link2 className="size-3.5" />} loading={busy === "link"} disabled={!!busy} onClick={() => run("link")}>
              {t("reset.linkOnly")}
            </Button>
            <Button variant={canSet ? undefined : "primary"} icon={<Mail className="size-3.5" />} loading={busy === "email"} disabled={!!busy} onClick={() => run("email")}>
              {t("reset.sendEmail")}
            </Button>
          </>
        )
      }
    >
      {setDone ? (
        <div className="animate-pop space-y-3">
          <p className="text-sm text-emerald-600 dark:text-emerald-400">{t("setpw.done", { name: target?.name ?? "" })}</p>
          <p className="text-sm text-muted">{setDone.signedOut ? t("setpw.signedOut") : t("setpw.self")}</p>
          <div className="rounded-xl border border-border bg-surface-2/60 p-3 font-mono text-sm">
            <p className="truncate">{setDone.email}</p>
            <p className="truncate">{show ? setDone.password : "•".repeat(setDone.password.length)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={show ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />} onClick={() => setShow((v) => !v)}>
              {show ? t("setpw.hide") : t("setpw.show")}
            </Button>
            <Button
              icon={<Copy className="size-3.5" />}
              onClick={async () => {
                if (await copyText(`${location.origin}${import.meta.env.BASE_URL}\n${setDone.email}\n${setDone.password}`)) toast.success(t("act.copied"));
              }}
            >
              {t("access.created.copy")}
            </Button>
          </div>
        </div>
      ) : result ? (
        <div className="animate-pop space-y-3">
          {result.emailed && <p className="text-sm text-emerald-600 dark:text-emerald-400">{t("reset.sent", { email: target?.email ?? "" })}</p>}
          <div>
            <Label hint={t("reset.linkHint")}>{t("reset.link")}</Label>
            <div className="flex gap-2">
              <Input readOnly value={result.link} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
              <Button
                icon={<Copy className="size-3.5" />}
                onClick={async () => {
                  if (await copyText(result.link)) toast.success(t("act.copied"));
                }}
              >
                {t("access.created.copy")}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {canSet && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                void setNow();
              }}
            >
              <Label hint={t("setpw.hint")}>{t("setpw.label")}</Label>
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Input
                    icon={<KeyRound className="size-4" />}
                    type={show ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    maxLength={128}
                    className="pr-9 font-mono"
                    aria-label={t("setpw.label")}
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    className="absolute inset-y-0 right-2 flex items-center text-muted hover:text-fg"
                    title={show ? t("setpw.hide") : t("setpw.show")}
                    aria-label={show ? t("setpw.hide") : t("setpw.show")}
                  >
                    {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
                <Button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    setPassword(genPassword());
                    setShow(true);
                  }}
                  icon={<Sparkles className="size-3.5" />}
                >
                  {t("access.editor.generate")}
                </Button>
              </div>
              {password && pwProblem && <p className="text-xs text-rose-500">{t(pwProblem)}</p>}
              <p className="text-xs text-muted">{target?.uid === selfUid ? t("setpw.selfNote") : t("setpw.note")}</p>
              <Button type="submit" variant="primary" icon={<LockKeyhole className="size-3.5" />} loading={busy === "set"} disabled={!!busy || !!pwProblem}>
                {t("setpw.button")}
              </Button>
            </form>
          )}
          {canSet && <div className="border-t border-border" />}
          <p className="text-sm leading-relaxed text-muted">{t("reset.desc")}</p>
        </div>
      )}
    </Modal>
  );
}

/** Unknown audit action → readable words ("regMapping" → "reg mapping"), never the raw key. */
const humanizeAction = (a: string) => a.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

function ActivityList({ rows }: { rows: AuditRow[] | null }) {
  if (!rows) return <Skeleton className="h-64 rounded-2xl" />;
  if (rows.length === 0) {
    return (
      <Card>
        <EmptyState icon={<Activity className="size-5" />} title={t("access.activity.empty")} />
      </Card>
    );
  }
  return (
    <Card className="p-2">
      <ol>
        {rows.map((r, i) => {
          const Icon = ACTION_ICON[r.action] ?? Activity;
          return (
            <li key={r.id} className="animate-rise flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2/60" style={rise(i)}>
              <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <Icon className="size-3.5" />
              </span>
              <div className="min-w-0 flex-1 text-sm">
                <p>
                  <span className="font-medium">{r.byEmail}</span>{" "}
                  <span className="text-muted">{tMaybe(`access.activity.${r.action}`, humanizeAction(r.action))}</span>{" "}
                  <span className="font-medium">{r.targetEmail ?? "—"}</span>
                </p>
                {r.detail && <p className="text-xs break-words text-muted">{r.detail}</p>}
                <p className="text-[11px] text-muted" title={dateTime(r.at)}>
                  {ago(r.at)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

const genPassword = () => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#$%";
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
};

/** Naav, email, password ani role. Project / menu access Module Access madhe. */
function AdminEditor({
  target,
  onClose,
  self,
  roles,
}: {
  target: AdminProfile | "new" | null;
  onClose: () => void;
  self: string;
  roles: CoreRole[] | null;
}) {
  const navigate = useNavigate();
  const meIsMaster = useAdmin().role === "master";
  const isNew = target === "new";
  const existing = target && target !== "new" ? target : null;
  const masterChoice = meIsMaster && existing?.email.toLowerCase() === MASTER_EMAIL;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<AdminRole>("admin");
  const [roleId, setRoleId] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ uid: string; email: string; password: string; role: AdminRole } | null>(null);

  useEffect(() => {
    if (!target) return;
    setName(existing?.name ?? "");
    setEmail(existing?.email ?? "");
    setPassword(isNew ? genPassword() : "");
    setRole(existing?.role ?? "admin");
    setRoleId(existing?.roleId ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const save = async () => {
    setSaving(true);
    try {
      if (isNew) {
        const { uid } = await callCore<{ uid: string }>("createAdmin", { name, email, password, role, roleId: roleId || null, projects: {} });
        setCreated({ uid, email: email.trim().toLowerCase(), password, role });
        toast.success(t("access.admins.created", { name }));
      } else if (existing) {
        await callCore("updateAdmin", { uid: existing.uid, name, role, roleId: roleId || null });
        toast.success(t("access.admins.saved", { name }));
      }
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const canSave = name.trim().length >= 2 && (!isNew || (/^\S+@\S+\.\S+$/.test(email) && password.length >= 8));

  return (
    <>
      <Drawer
        open={!!target}
        onClose={saving ? () => {} : onClose}
        width="max-w-xl"
        title={isNew ? t("access.admins.add") : t("master.users.editTitle", { name: existing?.name ?? "" })}
        subtitle={isNew ? t("access.editor.newHint") : existing?.email}
      >
        <div className="space-y-6 pb-20">
          <section className="animate-rise grid gap-4 sm:grid-cols-2">
            <div>
              <Label>{t("access.editor.name")}</Label>
              <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Rahul Patil" maxLength={60} />
            </div>
            <div>
              <Label>{t("access.login.email")}</Label>
              <Input type="email" icon={<Mail className="size-4" />} value={email} disabled={!isNew} onChange={(e) => setEmail(e.target.value)} placeholder="admin@company.com" />
            </div>
            {isNew && (
              <div className="sm:col-span-2">
                <Label hint={t("access.editor.passwordHint")}>{t("access.editor.tempPassword")}</Label>
                <div className="flex gap-2">
                  <Input icon={<KeyRound className="size-4" />} value={password} onChange={(e) => setPassword(e.target.value)} className="font-mono" />
                  <Button type="button" onClick={() => setPassword(genPassword())} icon={<Sparkles className="size-3.5" />}>
                    {t("access.editor.generate")}
                  </Button>
                </div>
              </div>
            )}
          </section>

          <section className="animate-rise" style={rise(1)}>
            <Label
              hint={
                <Link to="/settings/roles" onClick={onClose} className="text-accent hover:underline">
                  {t("roles.manage")}
                </Link>
              }
            >
              {t("access.editor.role")}
            </Label>
            <Select value={roleId} onChange={(e) => setRoleId(e.target.value)} disabled={!roles}>
              <option value="">{t("roles.none")}</option>
              {roles?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
              {/* Role kadhla gela asel tari juna value dakhva. */}
              {roleId && roles && !roles.some((r) => r.id === roleId) && <option value={roleId}>—</option>}
            </Select>
            {roles?.length === 0 && <p className="mt-1.5 text-[11px] text-muted">{t("cn.noRoles")}</p>}
          </section>

          <section className="animate-rise" style={rise(2)}>
            <Label>{t("access.editor.level")}</Label>
            <div className={cn("grid gap-2", masterChoice ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
              {/* DEV-000231: the Master role belongs to one account only — no other user can be given it. */}
              {((masterChoice ? ["admin", "superAdmin", "master"] : ["admin", "superAdmin"]) as AdminRole[]).map((r) => {
                const lock = existing?.uid === self && ROLE_RANK[r] < ROLE_RANK[existing.role];
                return (
                  <button
                    key={r}
                    type="button"
                    disabled={lock}
                    onClick={() => setRole(r)}
                    className={cn(
                      "flex items-start gap-3 rounded-xl border p-3 text-left transition disabled:opacity-50",
                      role === r ? "border-accent bg-accent/5 ring-3 ring-[var(--ring)]" : "border-border hover:bg-surface-2",
                    )}
                  >
                    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", r === "master" ? "bg-amber-500/10 text-amber-500" : r === "superAdmin" ? "bg-violet-500/10 text-violet-500" : "bg-sky-500/10 text-sky-500")}>
                      {r === "admin" ? <ShieldCheck className="size-4" /> : <Crown className="size-4" />}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold">{t(`access.role.${r}`)}</span>
                      <span className="block text-[11px] text-muted">{t(`access.role.${r}Hint`)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {role === "admin" && <p className="mt-3 text-[11px] text-muted">{t("master.users.accessHint")}</p>}
          </section>
        </div>

        <div className="absolute inset-x-0 bottom-0 flex justify-end gap-2 border-t border-border bg-surface/90 px-5 py-3 backdrop-blur">
          <Button onClick={onClose} disabled={saving}>
            {t("act.cancel")}
          </Button>
          <Button variant="primary" loading={saving} disabled={!canSave} onClick={save} icon={isNew ? <UserPlus className="size-4" /> : <Check className="size-4" />}>
            {isNew ? t("access.admins.add") : t("act.save")}
          </Button>
        </div>
      </Drawer>

      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        size="sm"
        title={t("access.created.title")}
        description={t("access.created.desc")}
        footer={
          <>
            <Button
              icon={<Copy className="size-3.5" />}
              onClick={async () => {
                if (created && (await copyText(`${location.origin}${import.meta.env.BASE_URL}\n${created.email}\n${created.password}`))) {
                  toast.success(t("act.copied"));
                }
              }}
            >
              {t("access.created.copy")}
            </Button>
            {created?.role === "admin" && (
              <Button variant="primary" icon={<KeyRound className="size-3.5" />} onClick={() => navigate(`/settings/access?admin=${created.uid}`)}>
                {t("master.users.giveAccess")}
              </Button>
            )}
          </>
        }
      >
        {created && (
          <div className="animate-pop space-y-2 rounded-xl border border-border bg-surface-2/60 p-4 font-mono text-sm">
            <p className="truncate">{location.origin + import.meta.env.BASE_URL}</p>
            <p className="truncate">{created.email}</p>
            <p className="truncate">{created.password}</p>
          </div>
        )}
      </Modal>
    </>
  );
}
