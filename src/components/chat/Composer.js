import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AudioLines, Camera, Check, FileText, Keyboard, Loader2, Mic, Paperclip, Pencil, Reply, SendHorizontal, Smile, Trash2, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CHAT_ACCEPT, CHAT_MAX_BYTES, chatFileOk, chatFileType, chatMaxFor } from "@/api/chat";
import { Avatar } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
import { EmojiPicker } from "./EmojiPicker";
import { dictationSupported, fileSize, MAX_RECORD_SEC, mmss, recordingSupported, useDictation, useRecorder } from "./media";
/** WhatsApp sarkha input: gol "pill" (emoji · text · attach · camera) ani baju la gol mic / send button. */
/** Touch phone var Enter = navin oli (WhatsApp sarkha); keyboard / desktop var Enter = send. */
const coarse = () => window.matchMedia("(pointer: coarse)").matches;
const MAX_LINES_PX = 128;
/** Cursor chya mage `@…` (shabdachya survatila) — mention shodh. */
const MENTION_AT = /(?:^|\s)@([^\s@]{0,30})$/;
export function Composer({ me, reply, onCancelReply, onSend, quote, mentionables, editing = null, onCancelEdit, onEdit, }) {
    const [text, setText] = useState("");
    const [file, setFile] = useState(null);
    const [emoji, setEmoji] = useState(false);
    const [sending, setSending] = useState(false);
    const fileInput = useRef(null);
    const cameraInput = useRef(null);
    const input = useRef(null);
    const [mention, setMention] = useState(null);
    const [active, setActive] = useState(0);
    const matches = useMemo(() => {
        if (!mention || !mentionables?.length)
            return [];
        const q = mention.query.toLowerCase();
        return mentionables.filter((m) => m.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || m.name.toLowerCase().startsWith(q)).slice(0, 6);
    }, [mention, mentionables]);
    /** Cursor paryant `@query` aahe ka. */
    const detect = (value, caret) => {
        if (!mentionables?.length)
            return;
        const m = MENTION_AT.exec(value.slice(0, caret));
        setMention(m ? { start: caret - m[1].length - 1, query: m[1] } : null);
        setActive(0);
    };
    const pickMention = (p) => {
        if (!mention)
            return;
        const el = input.current;
        const caret = el?.selectionStart ?? text.length;
        const tag = `@${p.name} `;
        const next = text.slice(0, mention.start) + tag + text.slice(caret);
        setText(next);
        setMention(null);
        const at = mention.start + tag.length;
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(at, at);
        });
    };
    const deliver = async (m) => {
        setSending(true);
        try {
            return await onSend(m);
        }
        finally {
            setSending(false);
        }
    };
    const recorder = useRecorder((r) => {
        // 5 min zale — apoaap pathva.
        if (r.file.size > CHAT_MAX_BYTES)
            return toast.error(t("chat.tooBig", { max: fileSize(CHAT_MAX_BYTES) }));
        deliver({ text: "", file: r.file, duration: r.duration });
    });
    const dictation = useDictation((said) => said && setText((v) => (v && !/\s$/.test(v) ? `${v} ${said}` : v + said)), (code) => toast.error(code === "not-allowed" || code === "service-not-allowed" ? t("chat.micBlocked") : t("chat.speechFailed")));
    // Text pramane uncha (WhatsApp sarkha), kamal ~5 oli mag scroll.
    useLayoutEffect(() => {
        const el = input.current;
        if (!el)
            return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, MAX_LINES_PX)}px`;
        el.style.overflowY = el.scrollHeight > MAX_LINES_PX ? "auto" : "hidden";
    }, [text]);
    // Reply nivadla ki lagech lihayla.
    useLayoutEffect(() => {
        if (reply)
            input.current?.focus();
    }, [reply]);
    // Edit — juna text input madhe (cursor shevti); edit sampla ki rikama.
    const editingId = editing?.id ?? null;
    useLayoutEffect(() => {
        if (!editing)
            return setText("");
        setText(editing.text);
        setFile(null);
        const el = input.current;
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(editing.text.length, editing.text.length);
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editingId]);
    const cancelEdit = () => {
        setText("");
        onCancelEdit?.();
    };
    const pick = (f) => {
        if (fileInput.current)
            fileInput.current.value = "";
        if (cameraInput.current)
            cameraInput.current.value = "";
        if (!f)
            return;
        if (!chatFileOk(f))
            return toast.error(t("chat.badType"));
        if (f.size > chatMaxFor(chatFileType(f)))
            return toast.error(t("chat.tooBig", { max: fileSize(chatMaxFor(chatFileType(f))) }));
        setFile(f);
        input.current?.focus();
    };
    /** Emoji cursor chya jagi. */
    const insert = (e) => {
        const el = input.current;
        const at = el?.selectionStart ?? text.length;
        const end = el?.selectionEnd ?? at;
        setText(text.slice(0, at) + e + text.slice(end));
        requestAnimationFrame(() => {
            el?.focus();
            el?.setSelectionRange(at + e.length, at + e.length);
        });
    };
    const send = async () => {
        const body = text.trim();
        if (editing) {
            if (sending || (!body && !editing.attachment) || !onEdit)
                return;
            dictation.stop();
            setEmoji(false);
            const mentions = (mentionables ?? []).filter((m) => body.includes(`@${m.name}`)).map((m) => m.uid);
            setSending(true);
            try {
                await onEdit(body, mentions);
            }
            finally {
                setSending(false);
            }
            return;
        }
        if (sending || (!body && !file))
            return;
        dictation.stop();
        setEmoji(false);
        // WhatsApp sarkha — lagech rikama; fail zala tar parat.
        const f = file;
        const mentions = (mentionables ?? []).filter((m) => body.includes(`@${m.name}`)).map((m) => m.uid);
        setText("");
        setFile(null);
        setMention(null);
        if (!(await deliver({ text: body, file: f, mentions }))) {
            setText((v) => v || body);
            setFile((x) => x ?? f);
        }
    };
    const startRecording = async () => {
        dictation.stop();
        setEmoji(false);
        try {
            await recorder.start();
        }
        catch {
            toast.error(t("chat.micBlocked"));
        }
    };
    const sendRecording = async () => {
        const r = await recorder.stop();
        if (!r)
            return;
        if (r.file.size > CHAT_MAX_BYTES)
            return toast.error(t("chat.tooBig", { max: fileSize(CHAT_MAX_BYTES) }));
        await deliver({ text: "", file: r.file, duration: r.duration });
    };
    const empty = !text.trim() && !file && !editing?.attachment;
    const showMic = empty && recordingSupported && !editing;
    const roundBtn = "flex size-11 shrink-0 items-center justify-center rounded-full bg-[#00a884] text-white shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-60";
    // 44px oli madhe madhyavar (ekach oli), anek oli asel tar khali (WhatsApp sarkha).
    const pillBase = "flex size-9 shrink-0 items-center justify-center rounded-full text-muted transition hover:text-text";
    const pillIcon = `${pillBase} mb-1`;
    return (_jsxs("div", { className: "relative px-2 pt-1 pb-2", children: [emoji && _jsx(EmojiPicker, { onPick: insert, onClose: () => setEmoji(false) }), matches.length > 0 && (_jsx("ul", { role: "listbox", className: "animate-pop absolute bottom-full left-2 z-20 mb-2 w-[min(18rem,calc(100%-1rem))] overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-pop", children: matches.map((m, i) => (_jsx("li", { children: _jsxs("button", { type: "button", role: "option", "aria-selected": i === active, onMouseDown: (e) => e.preventDefault(), onClick: () => pickMention(m), className: cn("flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm", i === active ? "bg-accent/10" : "hover:bg-surface-2"), children: [_jsx(Avatar, { name: m.name, seed: m.uid, size: "sm" }), _jsx("span", { className: "truncate", children: m.name })] }) }, m.uid))) })), recorder.recording ? (_jsxs("div", { className: "flex items-end gap-2", children: [_jsxs("div", { className: "flex min-h-11 flex-1 items-center gap-2 rounded-3xl bg-surface px-2 shadow-sm", children: [_jsx("button", { type: "button", onClick: recorder.cancel, className: cn(pillBase, "text-rose-500 hover:text-rose-600"), title: t("chat.recordCancel"), "aria-label": t("chat.recordCancel"), children: _jsx(Trash2, { className: "size-5" }) }), _jsx("span", { className: "size-2.5 shrink-0 animate-pulse rounded-full bg-rose-500" }), _jsx("span", { className: "font-medium tabular text-text", children: mmss(recorder.seconds) }), _jsx("span", { className: "min-w-0 truncate text-xs text-muted", children: t("chat.recording", { max: mmss(MAX_RECORD_SEC) }) })] }), _jsx("button", { type: "button", onClick: sendRecording, disabled: sending, className: roundBtn, "aria-label": t("chat.send"), children: sending ? _jsx(Loader2, { className: "size-5 animate-spin" }) : _jsx(SendHorizontal, { className: "size-5" }) })] })) : (_jsxs("div", { className: "flex items-end gap-2", children: [_jsxs("div", { className: "min-w-0 flex-1 overflow-hidden rounded-3xl bg-surface shadow-sm", children: [editing && (_jsxs("div", { className: "m-1.5 mb-0 flex items-start gap-2 rounded-xl border-l-4 border-[#00a884] bg-surface-2 px-3 py-1.5 text-xs", children: [_jsx(Pencil, { className: "mt-0.5 size-3.5 shrink-0 text-[#00a884]" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "font-semibold text-[#00a884]", children: t("chat.editing") }), _jsx("p", { className: "truncate text-muted", children: quote(editing) })] }), _jsx("button", { type: "button", onClick: cancelEdit, className: "shrink-0 text-muted hover:text-text", "aria-label": t("act.cancel"), children: _jsx(X, { className: "size-4" }) })] })), reply && !editing && (_jsxs("div", { className: "m-1.5 mb-0 flex items-start gap-2 rounded-xl border-l-4 border-[#00a884] bg-surface-2 px-3 py-1.5 text-xs", children: [_jsx(Reply, { className: "mt-0.5 size-3.5 shrink-0 text-[#00a884]" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "font-semibold text-[#00a884]", children: reply.by === me ? t("chat.you") : reply.byName }), _jsx("p", { className: "truncate text-muted", children: quote(reply) })] }), _jsx("button", { type: "button", onClick: onCancelReply, className: "shrink-0 text-muted hover:text-text", "aria-label": t("act.cancel"), children: _jsx(X, { className: "size-4" }) })] })), file && (_jsxs("div", { className: "m-1.5 mb-0 flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs", children: [_jsx(FileText, { className: "size-4 shrink-0 text-muted" }), _jsx("span", { className: "min-w-0 flex-1 truncate font-medium", children: file.name }), _jsx("span", { className: "shrink-0 text-muted", children: fileSize(file.size) }), _jsx("button", { type: "button", onClick: () => setFile(null), className: "shrink-0 text-muted hover:text-text", "aria-label": t("act.cancel"), children: _jsx(X, { className: "size-4" }) })] })), _jsxs("div", { className: "flex items-end px-1", children: [_jsx("button", { type: "button", className: pillIcon, title: t("chat.emoji"), "aria-label": t("chat.emoji"), onClick: () => {
                                            setEmoji((v) => !v);
                                            if (emoji)
                                                input.current?.focus();
                                        }, children: emoji ? _jsx(Keyboard, { className: "size-5" }) : _jsx(Smile, { className: "size-5" }) }), _jsx("textarea", { ref: input, rows: 1, value: text, maxLength: 4000, placeholder: dictation.listening ? dictation.interim || t("chat.listening") : t("chat.placeholder"), className: "block max-h-32 min-h-11 min-w-0 flex-1 resize-none border-0 bg-transparent px-1 py-[11px] text-[15px] leading-snug text-text shadow-none placeholder:text-muted/70 focus:outline-none pointer-coarse:text-base", 
                                        // Global `*:focus-visible` outline (index.css, layer baher) Tailwind utility la harvto —
                                        // gol "pill" madhe to kaplela resha disto. Pill swatahch input ahe (WhatsApp sarkha).
                                        style: { outline: "none" }, onChange: (e) => {
                                            setText(e.target.value);
                                            detect(e.target.value, e.target.selectionStart ?? e.target.value.length);
                                        }, onSelect: (e) => detect(e.currentTarget.value, e.currentTarget.selectionStart ?? 0), onBlur: () => setMention(null), onKeyDown: (e) => {
                                            if (matches.length) {
                                                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                                                    e.preventDefault();
                                                    setActive((a) => (a + (e.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
                                                    return;
                                                }
                                                if (e.key === "Enter" || e.key === "Tab") {
                                                    e.preventDefault();
                                                    pickMention(matches[active] ?? matches[0]);
                                                    return;
                                                }
                                                if (e.key === "Escape") {
                                                    e.preventDefault();
                                                    setMention(null);
                                                    return;
                                                }
                                            }
                                            if (e.key === "Escape" && editing) {
                                                e.preventDefault();
                                                cancelEdit();
                                                return;
                                            }
                                            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !coarse()) {
                                                e.preventDefault();
                                                send();
                                            }
                                        } }), dictationSupported && (_jsx("button", { type: "button", onClick: dictation.listening ? dictation.stop : dictation.start, title: dictation.listening ? t("chat.dictateStop") : t("chat.dictate"), "aria-label": dictation.listening ? t("chat.dictateStop") : t("chat.dictate"), className: cn(pillIcon, dictation.listening && "animate-pulse text-rose-500 hover:text-rose-600"), children: _jsx(AudioLines, { className: "size-5" }) })), !editing && (_jsx("button", { type: "button", className: cn(pillIcon, "-rotate-45"), title: t("chat.attach"), "aria-label": t("chat.attach"), onClick: () => fileInput.current?.click(), children: _jsx(Paperclip, { className: "size-5" }) })), !text && !editing && (_jsx("button", { type: "button", className: cn(pillIcon, "pointer-fine:hidden"), title: t("chat.camera"), "aria-label": t("chat.camera"), onClick: () => cameraInput.current?.click(), children: _jsx(Camera, { className: "size-5" }) })), _jsx("input", { ref: fileInput, type: "file", accept: CHAT_ACCEPT, className: "hidden", onChange: (e) => pick(e.target.files?.[0]) }), _jsx("input", { ref: cameraInput, type: "file", accept: "image/*", capture: "environment", className: "hidden", onChange: (e) => pick(e.target.files?.[0]) })] })] }), showMic ? (_jsx("button", { type: "button", onClick: startRecording, className: roundBtn, title: t("chat.record"), "aria-label": t("chat.record"), children: _jsx(Mic, { className: "size-5" }) })) : (_jsx("button", { type: "button", onClick: send, disabled: sending || empty, className: roundBtn, "aria-label": editing ? t("chat.saveEdit") : t("chat.send"), children: sending ? _jsx(Loader2, { className: "size-5 animate-spin" }) : editing ? _jsx(Check, { className: "size-5" }) : _jsx(SendHorizontal, { className: "size-5" }) }))] }))] }));
}
