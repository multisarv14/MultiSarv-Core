import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { getBlob, ref, uploadBytes } from "firebase/storage";
import { STORAGE_PREFIX } from "@/lib/env";
import { getLang, t, tMaybe } from "@/i18n";
import { callCore, core, errorMessage } from "@/lib/firebase";
import { KINDS, PATTERNS, SECTIONS } from "../../core/functions/src/corporateSchema";
/**
 * Corporate Affairs — fakt super admin. Sagle reads / writes core `corp*` callables madhun
 * (Firestore rules client la `corp_*` detch nahit). Schema `corporateSchema.ts` — server ani web
 * ekach file vachtat; web la te network var magavave lagat nahi (phone app `corpSchema` callable vaparto).
 */
/** Schema code madhech: page la ek function (cold start) kami vat pahavi lagte. */
const LOCAL_SCHEMA = { sections: SECTIONS, kinds: KINDS, patterns: PATTERNS };
/**
 * Corporate reads: 20 s nantar error (Firebase cha default 70 s), ani ekach retry — page kayam
 * skeleton var adkun rahat nahi, Retry button lavkar disto.
 */
const READ = { timeout: 20_000 };
const RETRY = { retry: 1 };
const read = (name, data) => callCore(name, data, READ);
// ── Labels ───────────────────────────────────────────────────────────
// English = server cha label (field-nihay, "Investor name"); itar bhasha = key-nihay
// bhashantar (`corp.f.name`) — nasel tar server cha English.
const local = (key, en) => (getLang() === "en" ? en : tMaybe(key, en));
export const kindLabel = (k) => local(`corp.k.${k.kind}`, k.label);
export const kindSingular = (k) => local(`corp.k1.${k.kind}`, k.singular);
export const sectionLabel = (s) => local(`corp.s.${s.key}`, s.label);
export const fieldLabel = (f) => local(`corp.f.${f.key}`, f.label);
export const optionLabel = (f, v) => {
    const o = f.options?.find((x) => x.value === v);
    return o ? local(`corp.o.${o.value}`, o.label) : String(v ?? "");
};
/** Server `corpBadField` (details.field) → "PAN: tapasa". */
export function corpError(err, kind) {
    const field = err?.details?.field;
    if (field && kind) {
        const f = kind.fields.find((x) => x.key === field);
        if (f)
            return t("corp.err.field", { field: fieldLabel(f) });
    }
    return errorMessage(err);
}
// ── Queries ──────────────────────────────────────────────────────────
const KEY = "corp";
export function useCorpSchema() {
    return useQuery({
        queryKey: [KEY, "schema"],
        queryFn: () => LOCAL_SCHEMA,
        initialData: LOCAL_SCHEMA,
        staleTime: Infinity,
    });
}
export function useCorpList(params) {
    return useQuery({
        queryKey: [KEY, "list", params],
        queryFn: () => read("corpList", { ...params }),
        ...RETRY,
        placeholderData: keepPreviousData,
    });
}
/** CSV export — filter lavlele sagle rows. */
export const fetchCorpAll = (params) => callCore("corpList", { ...params, all: true });
export function useCorpRecord(kind, id) {
    return useQuery({
        queryKey: [KEY, "record", kind, id],
        queryFn: () => read("corpGet", { kind, id }),
        ...RETRY,
        enabled: !!kind && (!!id || id === ""),
    });
}
export function useCorpOptions(kind) {
    return useQuery({
        queryKey: [KEY, "options", kind],
        queryFn: () => read("corpOptions", { kind }),
        ...RETRY,
        enabled: !!kind,
    });
}
export function useCorpReport() {
    return useQuery({ queryKey: [KEY, "report"], queryFn: () => read("corpReport", {}), ...RETRY });
}
export function useCorpHistory(params) {
    return useQuery({
        queryKey: [KEY, "history", params],
        queryFn: () => read("corpHistory", { ...params }),
        ...RETRY,
        placeholderData: keepPreviousData,
    });
}
/** Kontyahi badal nantar — list, record, report, history sagle taje. */
export function useCorpRefresh() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: [KEY], predicate: (q) => q.queryKey[1] !== "schema" });
}
// ── Mutations ────────────────────────────────────────────────────────
export const saveCorpRecord = (kind, id, data) => callCore("corpSave", { kind, id, data });
export const archiveCorpRecord = (kind, id, archived, reason = "") => callCore("corpArchive", { kind, id, archived, reason });
/** Storage rules sobat same (25 MB, documents / images). */
export const CORP_MAX_FILE = 25 * 1024 * 1024;
export const CORP_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.gif,.heic,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip";
export async function uploadCorpFile(kind, id, file) {
    if (file.size > CORP_MAX_FILE)
        throw new Error(t("corp.file.tooBig"));
    const safe = file.name.replace(/[^\w.\-() ]+/g, "_").slice(-120);
    const path = `${STORAGE_PREFIX}corporate/${kind}/${id}/${Date.now()}-${safe}`;
    await uploadBytes(ref(core().storage, path), file, { contentType: file.type || "application/octet-stream" });
    return callCore("corpAttach", { kind, id, path, name: file.name });
}
export const removeCorpFile = (kind, id, fileId) => callCore("corpDetach", { kind, id, fileId });
/**
 * Ughadne / download — adhi `corpFileOpen` (audit), mag Storage (rules: fakt super admin).
 * Public download URL (token) vaparat nahi, mhanun link baher gela tari chalat nahi.
 */
export async function openCorpFile(kind, id, file, download = false) {
    const meta = await callCore("corpFileOpen", { kind, id, fileId: file.id });
    const blob = await getBlob(ref(core().storage, meta.path));
    const url = URL.createObjectURL(new Blob([blob], { type: meta.type }));
    if (download || !/^(application\/pdf|image\/|text\/)/.test(meta.type)) {
        const a = Object.assign(document.createElement("a"), { href: url, download: meta.name });
        a.click();
    }
    else {
        window.open(url, "_blank", "noopener");
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
