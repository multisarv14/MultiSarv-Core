import { clsx } from "clsx";
export const cn = (...inputs) => clsx(inputs);
/** Rows → CSV download (Excel sathi UTF-8 BOM sobat). */
export function downloadCsv(filename, rows) {
    if (rows.length === 0)
        return;
    const headers = Object.keys(rows[0]);
    const cell = (v) => {
        const s = v instanceof Date ? v.toISOString() : v == null ? "" : String(v);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: filename });
    a.click();
    URL.revokeObjectURL(url);
}
export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch {
        return false;
    }
}
export function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size)
        out.push(list.slice(i, i + size));
    return out;
}
