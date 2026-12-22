import { File, FileArchive, FileImage, FileSpreadsheet, FileText, FileVideo, Folder, Presentation, type LucideIcon } from "lucide-react";

import type { DriveItem } from "@/api/drive";
import { cn } from "@/lib/utils";

export type Kind = "folder" | "pdf" | "doc" | "sheet" | "slide" | "image" | "video" | "zip" | "other";

/** File type from the MIME type, falling back to the extension (browsers often send an empty / generic type). */
export function kindOf(item: Pick<DriveItem, "type" | "mime" | "name">): Kind {
  if (item.type === "folder") return "folder";
  const mime = item.mime.toLowerCase();
  const ext = item.name.toLowerCase().split(".").pop() ?? "";
  if (mime === "application/pdf" || ext === "pdf") return "pdf";
  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "heic", "svg"].includes(ext)) return "image";
  if (mime.startsWith("video/") || ["mp4", "mov", "webm", "mkv", "avi", "m4v"].includes(ext)) return "video";
  if (/spreadsheet|ms-excel|csv/.test(mime) || ["xls", "xlsx", "csv"].includes(ext)) return "sheet";
  if (/presentation|powerpoint/.test(mime) || ["ppt", "pptx"].includes(ext)) return "slide";
  if (/word|msword|text\/plain/.test(mime) || ["doc", "docx", "txt", "rtf"].includes(ext)) return "doc";
  if (/zip|compressed/.test(mime) || ["zip", "rar", "7z"].includes(ext)) return "zip";
  return "other";
}

/** Filter-chip group: slides count as documents, archives as other. */
export const groupOf = (item: Pick<DriveItem, "type" | "mime" | "name">): Kind => {
  const k = kindOf(item);
  return k === "slide" ? "doc" : k === "zip" ? "other" : k;
};

const STYLE: Record<Kind, { icon: LucideIcon; tint: string }> = {
  folder: { icon: Folder, tint: "bg-amber-500/12 text-amber-600 dark:text-amber-400" },
  pdf: { icon: FileText, tint: "bg-rose-500/12 text-rose-600 dark:text-rose-400" },
  doc: { icon: FileText, tint: "bg-blue-500/12 text-blue-600 dark:text-blue-400" },
  sheet: { icon: FileSpreadsheet, tint: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" },
  slide: { icon: Presentation, tint: "bg-orange-500/12 text-orange-600 dark:text-orange-400" },
  image: { icon: FileImage, tint: "bg-violet-500/12 text-violet-600 dark:text-violet-400" },
  video: { icon: FileVideo, tint: "bg-pink-500/12 text-pink-600 dark:text-pink-400" },
  zip: { icon: FileArchive, tint: "bg-slate-500/12 text-slate-600 dark:text-slate-300" },
  other: { icon: File, tint: "bg-slate-500/10 text-muted" },
};

/** Rounded, tinted type icon (folder = amber, PDF = red, Word = blue, Excel = green …). */
export function FileBadge({ item, small, large }: { item: Pick<DriveItem, "type" | "mime" | "name">; small?: boolean; large?: boolean }) {
  const { icon: Icon, tint } = STYLE[kindOf(item)];
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-lg", tint, large ? "size-12" : small ? "size-7" : "size-8")}>
      <Icon className={large ? "size-6" : small ? "size-3.5" : "size-4"} />
    </span>
  );
}
