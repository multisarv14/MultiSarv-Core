import { Download, ExternalLink, RotateCcw, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import {
  openDriveFile,
  restoreDriveVersion,
  setDriveLabels,
  shareDriveItem,
  uploadDriveVersion,
  useDriveActivity,
  useDriveRefresh,
  useDriveShareInfo,
  useDriveUsers,
  useDriveVersions,
  type DriveItem,
  type DriveLevel,
} from "@/api/drive";
import { Drawer } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Input, Select, Skeleton } from "@/components/ui/primitives";
import { t, type MsgKey } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { date, dateTime } from "@/lib/format";

import { FileBadge, kindOf } from "./fileKind";

const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

const KIND_LABEL: Record<string, string> = {
  folder: "Folder",
  pdf: "PDF",
  doc: "Document",
  sheet: "Spreadsheet",
  slide: "Presentation",
  image: "Image",
  zip: "Archive",
  other: "File",
};

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium">{children}</dd>
    </div>
  );
}

/** Item details: info, who has access (owner can add / change / remove people), and activity. */
export function DetailsDrawer({
  item,
  canEdit,
  onClose,
  onOpen,
  onDownload,
}: {
  item: DriveItem;
  canEdit: boolean;
  onClose: () => void;
  onOpen: () => void;
  onDownload: () => void;
}) {
  const info = useDriveShareInfo(item.id);
  const activity = useDriveActivity(item.id);
  const refresh = useDriveRefresh();
  const isOwner = canEdit && info.data?.role === "owner";
  const users = useDriveUsers(isOwner);

  const isEditor = canEdit && !item.trashed && (info.data?.role === "owner" || info.data?.role === "editor");
  const isFile = item.type === "file";
  const versions = useDriveVersions(item.id, isFile);
  const verInput = useRef<HTMLInputElement>(null);
  const [labelDraft, setLabelDraft] = useState("");

  const saveLabels = async (next: string[]) => {
    setBusy(true);
    try {
      await setDriveLabels(item.id, next);
      setLabelDraft("");
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const newVersion = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      await uploadDriveVersion(item, file);
      toast.success(t("drive.ver.added"));
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const restore = async (index: number) => {
    setBusy(true);
    try {
      await restoreDriveVersion(item.id, index);
      toast.success(t("drive.ver.restored"));
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const [pick, setPick] = useState("");
  const [level, setLevel] = useState<DriveLevel>("viewer");
  const [busy, setBusy] = useState(false);

  const share = async (uid: string, role: DriveLevel | null) => {
    setBusy(true);
    try {
      await shareDriveItem(item.id, uid, role);
      toast.success(t("drive.d.shareSaved"));
      setPick("");
      await refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const people = info.data?.people ?? [];
  const candidates = (users.data?.users ?? []).filter((u) => !people.some((p) => p.uid === u.uid));

  return (
    <Drawer
      open
      onClose={onClose}
      width="max-w-md"
      title={
        <span className="flex items-center gap-3">
          <FileBadge item={item} large />
          <span className="min-w-0">
            <span className="block truncate">{item.name}</span>
            <span className="block text-xs font-normal text-muted">{item.type === "file" ? `${KIND_LABEL[kindOf(item)]} · ${fmtSize(item.size)}` : t("drive.folder")}</span>
          </span>
        </span>
      }
      actions={
        item.type === "file" ? (
          <div className="flex gap-2">
            <Button size="sm" icon={<ExternalLink className="size-3.5" />} onClick={onOpen}>{t("drive.act.open")}</Button>
            <Button size="sm" icon={<Download className="size-3.5" />} onClick={onDownload}>{t("drive.act.download")}</Button>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <dl className="divide-y divide-border">
          <Meta label={t("drive.col.owner")}>{item.ownerName || "—"}</Meta>
          <Meta label={t("drive.col.modified")}>{item.updatedAt ? date(new Date(item.updatedAt)) : "—"}</Meta>
          <Meta label={t("drive.d.created")}>{item.createdAt ? date(new Date(item.createdAt)) : "—"}</Meta>
          <Meta label={t("drive.d.access")}>{t(`drive.role.${item.role}` as MsgKey)}</Meta>
        </dl>

        {/* Labels */}
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("drive.label.title")}</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {item.labels.map((l) => (
              <Badge key={l} tone="blue">
                {l}
                {isEditor && (
                  <button className="ml-1 opacity-70 hover:opacity-100" aria-label={`${t("drive.d.remove")} ${l}`} disabled={busy} onClick={() => void saveLabels(item.labels.filter((x) => x !== l))}>
                    <X className="size-3" />
                  </button>
                )}
              </Badge>
            ))}
            {!item.labels.length && !isEditor && <span className="text-sm text-muted">—</span>}
          </div>
          {isEditor && item.labels.length < 5 && (
            <Input
              className="mt-2"
              value={labelDraft}
              maxLength={24}
              placeholder={t("drive.label.add")}
              onChange={(e) => setLabelDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && labelDraft.trim()) void saveLabels([...item.labels, labelDraft.trim()]);
              }}
            />
          )}
          {isEditor && <p className="mt-1 text-xs text-muted">{t("drive.label.max")}</p>}
        </section>

        {/* Versions (files) */}
        {isFile && (
          <section>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{t("drive.ver.title")}</h3>
              {isEditor && (
                <>
                  <Button size="sm" icon={<Upload className="size-3.5" />} loading={busy} onClick={() => verInput.current?.click()}>
                    {t("drive.ver.upload")}
                  </Button>
                  <input ref={verInput} type="file" hidden onChange={(e) => { void newVersion(e.target.files?.[0]); e.target.value = ""; }} />
                </>
              )}
            </div>
            {versions.isLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <ul className="divide-y divide-border text-sm">
                <li className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-medium">{t("drive.ver.current")}</span>
                    <span className="block truncate text-xs text-muted">{versions.data ? `${versions.data.current.byName} · ${date(new Date(versions.data.current.at))} · ${fmtSize(versions.data.current.size)}` : ""}</span>
                  </span>
                </li>
                {(versions.data?.versions ?? []).map((v) => (
                  <li key={v.index} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate text-xs text-muted">{`${v.byName} · ${v.at ? date(new Date(v.at)) : "—"} · ${fmtSize(v.size)}`}</span>
                    </span>
                    <span className="flex shrink-0 gap-0.5">
                      <Button variant="ghost" size="icon" title={t("drive.act.download")} aria-label={t("drive.act.download")} onClick={() => void openDriveFile(item, true, v.index).catch((e) => toast.error(errorMessage(e)))}>
                        <Download className="size-4" />
                      </Button>
                      {isEditor && (
                        <Button variant="ghost" size="icon" title={t("drive.ver.restore")} aria-label={t("drive.ver.restore")} disabled={busy} onClick={() => void restore(v.index)}>
                          <RotateCcw className="size-4" />
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
                {versions.data && !versions.data.versions.length && <li className="py-2 text-xs text-muted">{t("drive.ver.none")}</li>}
              </ul>
            )}
          </section>
        )}

        {/* Who has access */}
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("drive.d.access")}</h3>
          {info.isLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : info.isError ? (
            <p className="text-sm text-rose-600">{errorMessage(info.error)}</p>
          ) : (
            <ul className="divide-y divide-border">
              <li className="flex items-center gap-3 py-2">
                <Avatar name={info.data!.owner.name || "?"} seed={info.data!.owner.uid} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{info.data!.owner.name}</span>
                <span className="text-xs text-muted">{t("drive.role.owner")}</span>
              </li>
              {people.map((p) => (
                <li key={p.uid} className="flex items-center gap-3 py-2">
                  <Avatar name={p.name || p.email || "?"} seed={p.uid} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{p.name || p.email}</span>
                    <span className="block truncate text-xs text-muted">{p.inherited ? t("drive.d.inherited") : p.email}</span>
                  </span>
                  {isOwner && !p.inherited ? (
                    <>
                      <Select className="h-8 w-28 text-xs" value={p.role} disabled={busy} onChange={(e) => void share(p.uid, e.target.value as DriveLevel)}>
                        <option value="viewer">{t("drive.role.viewer")}</option>
                        <option value="editor">{t("drive.role.editor")}</option>
                      </Select>
                      <Button variant="ghost" size="icon" title={t("drive.d.remove")} aria-label={t("drive.d.remove")} disabled={busy} onClick={() => void share(p.uid, null)}>
                        <X className="size-4" />
                      </Button>
                    </>
                  ) : (
                    <span className="text-xs text-muted">{t(`drive.role.${p.role}` as MsgKey)}</span>
                  )}
                </li>
              ))}
              {!people.length && <li className="py-2 text-sm text-muted">{t("drive.d.onlyYou")}</li>}
            </ul>
          )}

          {isOwner && !item.trashed && (
            <div className="mt-3 space-y-2">
              {users.isLoading ? (
                <Skeleton className="h-9 w-full" />
              ) : candidates.length === 0 ? (
                <p className="text-xs text-muted">{t("drive.d.noUsers")}</p>
              ) : (
                <div className="flex gap-2">
                  <Select className="min-w-0 flex-1" value={pick} onChange={(e) => setPick(e.target.value)} aria-label={t("drive.d.addPerson")}>
                    <option value="">{t("drive.d.choose")}</option>
                    {candidates.map((u) => (
                      <option key={u.uid} value={u.uid}>{u.name || u.email}</option>
                    ))}
                  </Select>
                  <Select className="w-28" value={level} onChange={(e) => setLevel(e.target.value as DriveLevel)}>
                    <option value="viewer">{t("drive.role.viewer")}</option>
                    <option value="editor">{t("drive.role.editor")}</option>
                  </Select>
                  <Button variant="primary" loading={busy} disabled={!pick} onClick={() => void share(pick, level)}>
                    {t("drive.d.add")}
                  </Button>
                </div>
              )}
            </div>
          )}
          {!isOwner && info.data && <p className="mt-2 text-xs text-muted">{t("drive.d.ownerOnlyShare")}</p>}
        </section>

        {/* Activity */}
        <section>
          <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{t("drive.d.activity")}</h3>
          {activity.isLoading ? (
            <Skeleton className="h-16 w-full" />
          ) : !activity.data?.rows.length ? (
            <p className="text-sm text-muted">{t("drive.d.noActivity")}</p>
          ) : (
            <ul className="space-y-3 border-l border-border pl-4">
              {activity.data.rows.map((r) => (
                <li key={r.id} className="relative text-sm">
                  <span className="absolute top-1.5 -left-[21px] size-2 rounded-full bg-accent" />
                  <span className="font-medium">{r.byName}</span> <span className="text-muted">{t(`drive.a.${r.action}` as MsgKey)}</span>
                  <span className="block text-xs text-muted">{r.at ? dateTime(new Date(r.at)) : "—"}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Drawer>
  );
}
