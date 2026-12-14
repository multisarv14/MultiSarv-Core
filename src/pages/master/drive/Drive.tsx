import { ArchiveRestore, ChevronRight, Download, File as FileIcon, Folder, FolderInput, FolderPlus, HardDrive, Pencil, Search, Trash2, Upload, XCircle } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";

import {
  createDriveFolder,
  moveDriveItem,
  openDriveFile,
  purgeDriveItem,
  renameDriveItem,
  trashDriveItem,
  uploadDriveFile,
  useDriveList,
  useDriveRefresh,
  type DriveItem,
  type DriveView,
} from "@/api/drive";
import { DataTable, ErrorState, PageHeader, type Column } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Button, EmptyState, Input, Segmented, Spinner } from "@/components/ui/primitives";
import { canModule, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";

const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
const when = (ms: number) => (ms ? date(new Date(ms)) : "—");

type Dialog =
  | { kind: "folder" }
  | { kind: "rename"; item: DriveItem }
  | { kind: "move"; item: DriveItem }
  | { kind: "trash"; item: DriveItem }
  | { kind: "purge"; item: DriveItem }
  | null;

/** SarvDrive — company documents: folders, upload, search, Recent, Trash. Phase 1 (no per-user sharing yet). */
export function Drive() {
  const me = useAdmin();
  const canEdit = canModule(me, "drive", "edit");
  const refresh = useDriveRefresh();

  const [view, setView] = useState<DriveView>("folder");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const query = q.trim();
  const list = useDriveList(view, view === "folder" ? folderId : null, query);
  const rows = list.data?.rows ?? [];
  const path = list.data?.path ?? [];
  const inTrash = view === "trash";

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) toast.success(ok);
      await refresh();
      setDialog(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const submitName = () => {
    if (!name.trim() || busy) return;
    if (dialog?.kind === "rename") void run(() => renameDriveItem(dialog.item.id, name));
    else void run(() => createDriveFolder(folderId, name));
  };

  const upload = async (files: File[]) => {
    if (!canEdit || !files.length || view !== "folder") return;
    let done = 0;
    for (const [i, f] of files.entries()) {
      setProgress({ n: i + 1, total: files.length });
      try {
        await uploadDriveFile(folderId, f);
        done++;
      } catch (e) {
        toast.error(`${f.name}: ${errorMessage(e)}`);
      }
    }
    setProgress(null);
    if (done) toast.success(`${t("drive.uploaded")} (${done})`);
    await refresh();
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void upload([...e.dataTransfer.files]);
  };

  const openItem = async (item: DriveItem, download = false) => {
    if (item.type === "folder") {
      if (inTrash) return;
      setQ("");
      setView("folder");
      setFolderId(item.id);
      return;
    }
    try {
      const previewed = await openDriveFile(item, download);
      if (!download && !previewed) toast.info(t("drive.noPreview"));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const goView = (v: DriveView) => {
    setView(v);
    setQ("");
    if (v === "folder") setFolderId(null);
  };

  const icon = (r: DriveItem) =>
    r.type === "folder" ? <Folder className="size-4 shrink-0 text-amber-500" /> : <FileIcon className="size-4 shrink-0 text-muted" />;

  const actions = (r: DriveItem) => (
    <div className="flex justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
      {r.type === "file" && !inTrash && (
        <Button variant="ghost" size="icon" title={t("drive.act.download")} aria-label={t("drive.act.download")} onClick={() => void openItem(r, true)}>
          <Download className="size-4" />
        </Button>
      )}
      {canEdit && !inTrash && (
        <>
          <Button variant="ghost" size="icon" title={t("drive.act.rename")} aria-label={t("drive.act.rename")} onClick={() => { setName(r.name); setDialog({ kind: "rename", item: r }); }}>
            <Pencil className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" title={t("drive.act.move")} aria-label={t("drive.act.move")} onClick={() => setDialog({ kind: "move", item: r })}>
            <FolderInput className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" title={t("drive.act.trash")} aria-label={t("drive.act.trash")} onClick={() => setDialog({ kind: "trash", item: r })}>
            <Trash2 className="size-4" />
          </Button>
        </>
      )}
      {canEdit && inTrash && (
        <>
          <Button variant="ghost" size="icon" title={t("drive.act.restore")} aria-label={t("drive.act.restore")} onClick={() => void run(() => trashDriveItem(r.id, false))}>
            <ArchiveRestore className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" title={t("drive.act.purge")} aria-label={t("drive.act.purge")} onClick={() => setDialog({ kind: "purge", item: r })}>
            <XCircle className="size-4 text-rose-600" />
          </Button>
        </>
      )}
    </div>
  );

  const columns: Column<DriveItem>[] = [
    {
      key: "name",
      header: t("drive.col.name"),
      cell: (r) => (
        <span className="flex min-w-0 items-center gap-2.5">
          {icon(r)}
          <span className="truncate font-medium">{r.name}</span>
        </span>
      ),
    },
    { key: "owner", header: t("drive.col.owner"), hideSm: true, cell: (r) => <span className="text-muted">{r.ownerName || "—"}</span> },
    {
      key: "date",
      header: inTrash ? t("drive.col.trashed") : t("drive.col.modified"),
      hideSm: true,
      cell: (r) => <span className="text-muted tabular">{when(inTrash ? r.trashedAt : r.updatedAt)}</span>,
    },
    { key: "size", header: t("drive.col.size"), hideMd: true, cell: (r) => <span className="text-muted tabular">{r.type === "file" ? fmtSize(r.size) : "—"}</span> },
    { key: "act", header: "", className: "w-px", cell: actions },
  ];

  const emptyText = query ? t("drive.emptySearch") : inTrash ? t("drive.emptyTrash") : view === "recent" ? t("drive.emptyRecent") : t("drive.empty");

  return (
    <div
      className="relative space-y-4"
      onDragOver={(e) => { if (canEdit && view === "folder") { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
    >
      <PageHeader
        title={t("master.nav.drive")}
        description={t("drive.subtitle")}
        actions={
          canEdit && view === "folder" ? (
            <div className="flex items-center gap-2">
              <Button icon={<FolderPlus className="size-4" />} onClick={() => { setName(""); setDialog({ kind: "folder" }); }}>
                {t("drive.newFolder")}
              </Button>
              <Button variant="primary" icon={<Upload className="size-4" />} onClick={() => fileInput.current?.click()} loading={!!progress}>
                {t("drive.upload")}
              </Button>
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
            </div>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<DriveView>
          value={view}
          onChange={goView}
          options={[
            { value: "folder", label: t("drive.tab.files") },
            { value: "recent", label: t("drive.tab.recent") },
            { value: "trash", label: t("drive.tab.trash") },
          ]}
        />
        <div className="w-full sm:w-72">
          <Input icon={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("drive.search")} />
        </div>
      </div>

      {view === "folder" && !query && (
        <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label="Breadcrumb">
          <button className={cn("rounded px-1.5 py-0.5 hover:bg-surface-2", !folderId && "font-semibold")} onClick={() => setFolderId(null)}>
            {t("drive.root")}
          </button>
          {path.map((p, i) => (
            <span key={p.id} className="flex items-center gap-1">
              <ChevronRight className="size-3.5 text-muted" />
              <button className={cn("rounded px-1.5 py-0.5 hover:bg-surface-2", i === path.length - 1 && "font-semibold")} onClick={() => setFolderId(p.id)}>
                {p.name}
              </button>
            </span>
          ))}
        </nav>
      )}

      {progress && (
        <p className="flex items-center gap-2 text-xs text-muted">
          <Spinner className="size-3.5" /> {t("drive.uploading", progress)}
        </p>
      )}

      {list.isError && !list.data ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          loading={list.isLoading}
          onRowClick={(r) => void openItem(r)}
          empty={<EmptyState icon={<HardDrive className="size-5" />} title={emptyText} />}
          card={(r) => (
            <div className="flex items-center gap-2 px-4 py-3" onClick={() => void openItem(r)}>
              {icon(r)}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{r.name}</p>
                <p className="text-xs text-muted">{[r.type === "file" ? fmtSize(r.size) : t("drive.folder"), when(inTrash ? r.trashedAt : r.updatedAt)].join(" · ")}</p>
              </div>
              {actions(r)}
            </div>
          )}
          footer={list.data?.truncated ? <p className="px-4 py-2 text-xs text-muted">{t("drive.truncated")}</p> : undefined}
        />
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-accent bg-accent/5 text-sm font-semibold text-accent">
          {t("drive.drop")}
        </div>
      )}

      <Modal
        open={dialog?.kind === "folder" || dialog?.kind === "rename"}
        onClose={() => setDialog(null)}
        title={dialog?.kind === "rename" ? t("drive.act.rename") : t("drive.newFolder")}
        size="sm"
        footer={
          <>
            <Button onClick={() => setDialog(null)}>{t("act.cancel")}</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!name.trim()}
              onClick={submitName}
            >
              {dialog?.kind === "rename" ? t("act.save") : t("drive.create")}
            </Button>
          </>
        }
      >
        <Input autoFocus value={name} maxLength={120} placeholder={t("drive.folderName")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitName(); }} />
      </Modal>

      {dialog?.kind === "move" && (
        <MoveDialog
          item={dialog.item}
          startId={folderId}
          busy={busy}
          onClose={() => setDialog(null)}
          onMove={(to) => void run(() => moveDriveItem(dialog.item.id, to))}
        />
      )}

      <ConfirmDialog
        open={dialog?.kind === "trash"}
        onClose={() => setDialog(null)}
        title={t("drive.trashTitle")}
        description={t("drive.trashDesc")}
        confirmLabel={t("drive.act.trash")}
        loading={busy}
        onConfirm={() => dialog?.kind === "trash" && void run(() => trashDriveItem(dialog.item.id, true))}
      />
      <ConfirmDialog
        open={dialog?.kind === "purge"}
        onClose={() => setDialog(null)}
        title={t("drive.purgeTitle")}
        description={t("drive.purgeDesc")}
        confirmLabel={t("drive.act.purge")}
        tone="danger"
        loading={busy}
        onConfirm={() => dialog?.kind === "purge" && void run(() => purgeDriveItem(dialog.item.id))}
      />
    </div>
  );
}

/** Folder picker: browse folders (never the item being moved) and move into the one you're in. */
function MoveDialog({ item, startId, busy, onClose, onMove }: { item: DriveItem; startId: string | null; busy: boolean; onClose: () => void; onMove: (to: string | null) => void }) {
  const [at, setAt] = useState<string | null>(startId);
  const list = useDriveList("folder", at, "");
  const folders = (list.data?.rows ?? []).filter((r) => r.type === "folder" && r.id !== item.id);
  const path = list.data?.path ?? [];
  // A folder can't go into itself or its own sub-folders.
  const blocked = item.type === "folder" && path.some((p) => p.id === item.id);

  return (
    <Modal
      open
      onClose={onClose}
      title={t("drive.moveTitle")}
      description={item.name}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{t("act.cancel")}</Button>
          <Button variant="primary" loading={busy} disabled={blocked || at === item.parentId} onClick={() => onMove(at)}>
            {t("drive.act.moveHere")}
          </Button>
        </>
      }
    >
      <div className="mb-2 flex flex-wrap items-center gap-1 text-xs">
        <button className="rounded px-1 py-0.5 hover:bg-surface-2" onClick={() => setAt(null)}>{t("drive.root")}</button>
        {path.map((p) => (
          <span key={p.id} className="flex items-center gap-1">
            <ChevronRight className="size-3 text-muted" />
            <button className="rounded px-1 py-0.5 hover:bg-surface-2" onClick={() => setAt(p.id)}>{p.name}</button>
          </span>
        ))}
      </div>
      <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {list.isLoading ? (
          <li className="flex justify-center p-4"><Spinner /></li>
        ) : folders.length === 0 ? (
          <li className="p-3 text-xs text-muted">{t("drive.emptyFolderHere")}</li>
        ) : (
          folders.map((f) => (
            <li key={f.id}>
              <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => setAt(f.id)}>
                <Folder className="size-4 text-amber-500" />
                <span className="truncate">{f.name}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </Modal>
  );
}
