import {
  ArchiveRestore,
  ChevronRight,
  Clock,
  Download,
  FolderInput,
  FolderPlus,
  HardDrive,
  Info,
  MoreVertical,
  Pencil,
  Search,
  Share2,
  Trash2,
  Upload,
  Users,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { createPortal } from "react-dom";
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
import { Button, Input, Segmented, Spinner } from "@/components/ui/primitives";
import { canModule, useAdmin } from "@/context/session";
import { t, type MsgKey } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";

import { DetailsDrawer } from "./Details";
import { FileBadge, groupOf, type Kind } from "./fileKind";

const fmtSize = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
const when = (ms: number) => (ms ? date(new Date(ms)) : "—");

type Dialog =
  | { kind: "folder" }
  | { kind: "rename"; item: DriveItem }
  | { kind: "move"; item: DriveItem }
  | { kind: "trash"; item: DriveItem }
  | { kind: "purge"; item: DriveItem }
  | null;

type Sort = "name" | "modified" | "size";
type TypeFilter = "all" | Kind;

const TYPE_CHIPS: { key: TypeFilter; label: MsgKey }[] = [
  { key: "all", label: "drive.type.all" },
  { key: "folder", label: "drive.type.folders" },
  { key: "pdf", label: "drive.type.pdf" },
  { key: "doc", label: "drive.type.doc" },
  { key: "sheet", label: "drive.type.sheet" },
  { key: "image", label: "drive.type.image" },
  { key: "other", label: "drive.type.other" },
];

/** Small "⋯" menu. Rendered in a portal so the table's overflow never clips it. */
function RowMenu({ items }: { items: { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean }[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!pos) return;
    const close = () => setPos(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);
  if (!items.length) return null;
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="More"
        aria-haspopup="menu"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ top: r.bottom + 4, right: window.innerWidth - r.right });
        }}
      >
        <MoreVertical className="size-4" />
      </Button>
      {pos &&
        createPortal(
          <>
            <div className="fixed inset-0 z-[60]" onClick={() => setPos(null)} />
            <ul role="menu" className="animate-pop fixed z-[61] min-w-44 overflow-hidden rounded-lg border border-border bg-surface py-1 shadow-pop" style={{ top: pos.top, right: pos.right }}>
              {items.map((i) => (
                <li key={i.label}>
                  <button
                    role="menuitem"
                    className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-surface-2", i.danger && "text-rose-600")}
                    onClick={() => {
                      setPos(null);
                      i.onClick();
                    }}
                  >
                    {i.icon}
                    {i.label}
                  </button>
                </li>
              ))}
            </ul>
          </>,
          document.body,
        )}
    </>
  );
}

/** SarvDrive — company documents: folders, upload, search, sharing, Recent, Trash. */
export function Drive() {
  const me = useAdmin();
  const canEdit = canModule(me, "drive", "edit");
  const refresh = useDriveRefresh();

  const [view, setView] = useState<DriveView>("folder");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [sort, setSort] = useState<Sort>("name");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [details, setDetails] = useState<DriveItem | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ n: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const query = q.trim();
  const list = useDriveList(view, view === "folder" ? folderId : null, query);
  const all = list.data?.rows ?? [];
  const path = list.data?.path ?? [];
  const inTrash = view === "trash";
  const canUpload = canEdit && view === "folder";

  const counts = all.reduce<Record<string, number>>((m, r) => ({ ...m, [groupOf(r)]: (m[groupOf(r)] ?? 0) + 1 }), {});
  const shown = all.filter((r) => typeFilter === "all" || groupOf(r) === typeFilter);
  const rows = [...shown].sort((a, b) => {
    if (view === "folder" && a.type !== b.type) return a.type === "folder" ? -1 : 1;
    if (sort === "modified") return (inTrash ? b.trashedAt - a.trashedAt : b.updatedAt - a.updatedAt);
    if (sort === "size") return b.size - a.size;
    return a.name.localeCompare(b.name);
  });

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
    if (!canUpload || !files.length) return;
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
    setTypeFilter("all");
    setSort(v === "recent" ? "modified" : "name");
    if (v === "folder") setFolderId(null);
  };

  const rename = (r: DriveItem) => { setName(r.name); setDialog({ kind: "rename", item: r }); };

  /** Drawer + row menu share one action set, so both always agree on who may do what. */
  const menuFor = (r: DriveItem) => {
    const editor = canEdit && r.role !== "viewer";
    const owner = canEdit && r.role === "owner";
    const out: { label: string; icon: React.ReactNode; onClick: () => void; danger?: boolean }[] = [];
    const ic = "size-4 text-muted";
    if (!inTrash) {
      out.push({ label: t("drive.act.details"), icon: <Info className={ic} />, onClick: () => setDetails(r) });
      if (r.type === "file") out.push({ label: t("drive.act.download"), icon: <Download className={ic} />, onClick: () => void openItem(r, true) });
      if (editor) {
        out.push({ label: t("drive.act.rename"), icon: <Pencil className={ic} />, onClick: () => rename(r) });
        out.push({ label: t("drive.act.move"), icon: <FolderInput className={ic} />, onClick: () => setDialog({ kind: "move", item: r }) });
        out.push({ label: t("drive.act.trash"), icon: <Trash2 className="size-4" />, danger: true, onClick: () => setDialog({ kind: "trash", item: r }) });
      }
    } else {
      if (editor) out.push({ label: t("drive.act.restore"), icon: <ArchiveRestore className={ic} />, onClick: () => void run(() => trashDriveItem(r.id, false)) });
      if (owner) out.push({ label: t("drive.act.purge"), icon: <XCircle className="size-4" />, danger: true, onClick: () => setDialog({ kind: "purge", item: r }) });
    }
    return out;
  };

  const actions = (r: DriveItem) => (
    <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
      {!inTrash && canEdit && r.role === "owner" && (
        <Button variant="ghost" size="icon" title={t("drive.act.share")} aria-label={t("drive.act.share")} onClick={() => setDetails(r)}>
          <Share2 className="size-4" />
        </Button>
      )}
      {!inTrash && r.type === "file" && (
        <Button variant="ghost" size="icon" title={t("drive.act.download")} aria-label={t("drive.act.download")} onClick={() => void openItem(r, true)}>
          <Download className="size-4" />
        </Button>
      )}
      <RowMenu items={menuFor(r)} />
    </div>
  );

  const nameCell = (r: DriveItem) => (
    <span className="flex min-w-0 items-center gap-3">
      <FileBadge item={r} />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-medium">{r.name}</span>
          {r.shared && <Users className="size-3.5 shrink-0 text-muted" aria-label={t("drive.shared")} />}
        </span>
        {view === "shared" && (
          <span className="block truncate text-xs text-muted">
            {r.ownerName} · {t(`drive.role.${r.role}` as MsgKey)}
          </span>
        )}
      </span>
    </span>
  );

  const columns: Column<DriveItem>[] = [
    { key: "name", header: t("drive.col.name"), cell: nameCell },
    { key: "owner", header: t("drive.col.owner"), hideSm: true, cell: (r) => <span className="text-muted">{r.ownerUid === me.uid ? t("drive.d.you") : r.ownerName || "—"}</span> },
    {
      key: "date",
      header: inTrash ? t("drive.col.trashed") : t("drive.col.modified"),
      hideSm: true,
      cell: (r) => <span className="text-muted tabular">{when(inTrash ? r.trashedAt : r.updatedAt)}</span>,
    },
    { key: "size", header: t("drive.col.size"), hideMd: true, cell: (r) => <span className="text-muted tabular">{r.type === "file" ? fmtSize(r.size) : "—"}</span> },
    { key: "act", header: "", className: "w-px", cell: actions },
  ];

  const emptyText = query
    ? t("drive.emptySearch")
    : inTrash
      ? t("drive.emptyTrash")
      : view === "recent"
        ? t("drive.emptyRecent")
        : view === "shared"
          ? t("drive.emptyShared")
          : t("drive.empty");

  const empty = (
    <div className={cn("mx-auto my-8 flex max-w-md flex-col items-center rounded-2xl px-6 py-10 text-center", canUpload && !query && "border-2 border-dashed border-border")}>
      <span className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-accent/10 text-accent">
        <HardDrive className="size-6" />
      </span>
      <p className="text-sm font-semibold">{emptyText}</p>
      {canUpload && !query && (
        <>
          <p className="mt-1 text-xs text-muted">{t("drive.emptyHint")}</p>
          <Button className="mt-4" variant="primary" icon={<Upload className="size-4" />} onClick={() => fileInput.current?.click()}>
            {t("drive.upload")}
          </Button>
        </>
      )}
    </div>
  );

  return (
    <div
      className="relative space-y-4"
      onDragOver={(e) => { if (canUpload) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false); }}
      onDrop={onDrop}
    >
      <PageHeader
        title={t("master.nav.drive")}
        description={t("drive.subtitle")}
        actions={
          canUpload ? (
            <div className="flex items-center gap-2">
              <Button icon={<FolderPlus className="size-4" />} onClick={() => { setName(""); setDialog({ kind: "folder" }); }}>
                {t("drive.newFolder")}
              </Button>
              <Button variant="primary" icon={<Upload className="size-4" />} onClick={() => fileInput.current?.click()} loading={!!progress}>
                {t("drive.upload")}
              </Button>
            </div>
          ) : undefined
        }
      />
      <input ref={fileInput} type="file" multiple hidden onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = ""; }} />

      {/* Section tabs (one row, clear selected state) + search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented<DriveView>
          value={view}
          onChange={goView}
          options={[
            { value: "folder", label: <span className="flex items-center gap-1.5"><HardDrive className="size-3.5" />{t("drive.tab.files")}</span> },
            { value: "shared", label: <span className="flex items-center gap-1.5"><Users className="size-3.5" />{t("drive.tab.shared")}</span> },
            { value: "recent", label: <span className="flex items-center gap-1.5"><Clock className="size-3.5" />{t("drive.tab.recent")}</span> },
            { value: "trash", label: <span className="flex items-center gap-1.5"><Trash2 className="size-3.5" />{t("drive.tab.trash")}</span> },
          ]}
        />
        <div className="w-full sm:w-72">
          <Input icon={<Search className="size-4" />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("drive.search")} />
        </div>
      </div>

      {/* Breadcrumb */}
      {view === "folder" && !query && (
        <nav className="flex flex-wrap items-center gap-0.5 text-sm" aria-label="Breadcrumb">
          <button className={cn("rounded-md px-2 py-1 hover:bg-surface-2", !folderId ? "font-semibold" : "text-muted")} onClick={() => setFolderId(null)}>
            {t("drive.root")}
          </button>
          {path.map((p, i) => (
            <span key={p.id} className="flex items-center gap-0.5">
              <ChevronRight className="size-3.5 text-muted" />
              <button className={cn("rounded-md px-2 py-1 hover:bg-surface-2", i === path.length - 1 ? "font-semibold" : "text-muted")} onClick={() => setFolderId(p.id)}>
                {p.name}
              </button>
            </span>
          ))}
        </nav>
      )}

      {/* Type chips with counts + sort */}
      {all.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {TYPE_CHIPS.filter((c) => c.key === "all" || counts[c.key]).map((c) => {
              const active = typeFilter === c.key;
              const n = c.key === "all" ? all.length : counts[c.key];
              return (
                <button
                  key={c.key}
                  onClick={() => setTypeFilter(c.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition",
                    active ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:bg-surface-2 hover:text-text",
                  )}
                >
                  {t(c.label)}
                  <span className="tabular opacity-70">{n}</span>
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2 text-xs text-muted">
            {t("drive.sort")}
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-text"
            >
              <option value="name">{t("drive.sort.name")}</option>
              <option value="modified">{t("drive.sort.modified")}</option>
              <option value="size">{t("drive.sort.size")}</option>
            </select>
          </label>
        </div>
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
          empty={empty}
          card={(r) => (
            <div className="flex items-center gap-2 px-4 py-3" onClick={() => void openItem(r)}>
              <div className="min-w-0 flex-1">
                {nameCell(r)}
                <p className="mt-0.5 pl-11 text-xs text-muted">{[r.type === "file" ? fmtSize(r.size) : t("drive.folder"), when(inTrash ? r.trashedAt : r.updatedAt)].join(" · ")}</p>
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
            <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={submitName}>
              {dialog?.kind === "rename" ? t("act.save") : t("drive.create")}
            </Button>
          </>
        }
      >
        <Input autoFocus value={name} maxLength={120} placeholder={t("drive.folderName")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") submitName(); }} />
      </Modal>

      {dialog?.kind === "move" && (
        <MoveDialog item={dialog.item} startId={folderId} busy={busy} onClose={() => setDialog(null)} onMove={(to) => void run(() => moveDriveItem(dialog.item.id, to))} />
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

      {details && (
        <DetailsDrawer
          item={details}
          canEdit={canEdit}
          onClose={() => setDetails(null)}
          onOpen={() => void openItem(details)}
          onDownload={() => void openItem(details, true)}
        />
      )}
    </div>
  );
}

/** Folder picker: browse folders you can edit (never the item being moved) and move into the one you're in. */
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
              <button className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => setAt(f.id)}>
                <FileBadge item={f} small />
                <span className="truncate">{f.name}</span>
              </button>
            </li>
          ))
        )}
      </ul>
    </Modal>
  );
}
