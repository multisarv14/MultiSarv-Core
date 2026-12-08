import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bell, BellOff, Camera, Check, ChevronRight, FileText, Link2, LogOut, MessageCircle, Pencil, Search, Settings2, ShieldCheck, Star, UserMinus, UserPlus, Users, X, } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { attachmentUrl, createChatGroup, GROUP_DESC_MAX, GROUP_MAX_MEMBERS, GROUP_NAME_MAX, groupPhotoUrl, leaveChatGroup, notifyModeOf, setChatNotify, setGroupPhoto, updateChatGroup, useChatMessages, } from "@/api/chat";
import { ConfirmDialog, Drawer, Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Input, Label, Segmented, Spinner, Textarea, Toggle } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { dateTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { AttachmentLink, hrefOf, linksIn, MessageText } from "./bubble";
import { openChatWith } from "./ChatDock";
import { jumpToMessage, loadChatUsers, openChatSearch } from "./parts";
/**
 * Internal Chat → Groups (WhatsApp sarkhe): photo / naav / description, members picker,
 * Group info (settings). Sagle niyam (fakt active Core Users, admin-only badal) server tapasto —
 * ithe fakt UI.
 */
const PHOTO_ACCEPT = "image/png,image/jpeg,image/webp";
const photoOk = (f) => /^image\/(png|jpe?g|webp)$/.test(f.type);
/** Nivadleli mool image (nantar 512px JPEG hote; server pan tapasto). */
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
// ── Avatar ────────────────────────────────────────────────────────────
const AVATAR_SIZE = { sm: "size-7", md: "size-9", xl: "size-24" };
/** Group photo kinva 👥 icon. */
export function GroupAvatar({ photo, seed, size = "md", preview }) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        setUrl(null);
        if (!photo)
            return;
        let alive = true;
        groupPhotoUrl(photo)
            .then((u) => alive && setUrl(u))
            .catch(() => { });
        return () => {
            alive = false;
        };
    }, [photo]);
    const src = preview ?? url;
    return (_jsx("span", { className: cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent/15 text-accent", AVATAR_SIZE[size]), "data-seed": seed, children: src ? _jsx("img", { src: src, alt: "", className: "size-full object-cover" }) : _jsx(Users, { className: size === "xl" ? "size-10" : size === "md" ? "size-4.5" : "size-3.5" }) }));
}
// ── Member picker ─────────────────────────────────────────────────────
/** Core Users madhun anek nivadne — search, chips; `exclude` (adhich group madhe) nivadta yet nahi. */
function MemberPicker({ users, selected, onChange, exclude = [], max, }) {
    const [q, setQ] = useState("");
    const term = q.trim().toLowerCase();
    const list = term ? users.filter((u) => u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term) || u.role?.toLowerCase().includes(term)) : users;
    const byId = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);
    const toggle = (uid) => onChange(selected.includes(uid) ? selected.filter((x) => x !== uid) : selected.length < max ? [...selected, uid] : selected);
    return (_jsxs("div", { className: "space-y-3", children: [_jsx("p", { className: "text-xs text-muted", children: t("group.addPeopleHint") }), selected.length > 0 && (_jsx("div", { className: "flex max-h-24 flex-wrap gap-1.5 overflow-y-auto", children: selected.map((uid) => (_jsxs("span", { className: "inline-flex items-center gap-1.5 rounded-full bg-accent/10 py-0.5 pr-1 pl-0.5 text-xs font-medium", children: [_jsx(Avatar, { name: byId.get(uid)?.name ?? "?", seed: uid, size: "sm" }), _jsx("span", { className: "max-w-32 truncate", children: byId.get(uid)?.name }), _jsx("button", { type: "button", onClick: () => toggle(uid), className: "rounded-full p-0.5 text-muted hover:bg-surface-2 hover:text-text", "aria-label": t("act.cancel"), children: _jsx(X, { className: "size-3.5" }) })] }, uid))) })), _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("group.searchPeople"), value: q, onChange: (e) => setQ(e.target.value), autoFocus: true }), _jsx("ul", { className: "max-h-[min(22rem,45dvh)] space-y-0.5 overflow-y-auto overscroll-contain", children: list.length === 0 ? (_jsx("li", { className: "py-8 text-center text-xs text-muted", children: t("group.noMatches") })) : (list.map((u) => {
                    const already = exclude.includes(u.uid);
                    const on = already || selected.includes(u.uid);
                    return (_jsx("li", { children: _jsxs("button", { type: "button", disabled: already, onClick: () => toggle(u.uid), className: cn("flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-surface-2 disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"), children: [_jsx(Avatar, { name: u.name || u.email, seed: u.uid, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm font-medium", children: u.name }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: already ? t("group.alreadyIn") : (u.role ?? u.email) })] }), _jsx("span", { className: cn("flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition", on ? "border-accent bg-accent text-accent-fg" : "border-border"), children: on && _jsx(Check, { className: "size-3", strokeWidth: 3 }) })] }) }, u.uid));
                })) })] }));
}
// ── New group ─────────────────────────────────────────────────────────
/** Pahila members, mag photo / naav / description (WhatsApp sarkha). */
export function NewGroupDialog({ me, users, onClose, onCreated, }) {
    const [step, setStep] = useState("members");
    const [members, setMembers] = useState([]);
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [photo, setPhoto] = useState(null);
    const [busy, setBusy] = useState(false);
    const preview = usePreview(photo);
    const photoInput = useRef(null);
    const create = async () => {
        setBusy(true);
        try {
            const { chatId } = await createChatGroup({ name: name.trim(), description: description.trim(), members });
            if (photo)
                await setGroupPhoto(me, chatId, photo).catch(() => toast.error(t("group.photoFailed")));
            toast.success(t("group.created"));
            onCreated(chatId);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: true, onClose: busy ? () => { } : onClose, title: step === "members" ? t("group.addPeople") : t("group.details"), description: step === "members" ? t("group.selected", { n: members.length }) : t("group.members", { n: members.length + 1 }), footer: step === "members" ? (_jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: t("act.cancel") }), _jsx(Button, { variant: "primary", disabled: !members.length, onClick: () => setStep("details"), icon: _jsx(ChevronRight, { className: "size-4" }), children: t("group.next") })] })) : (_jsxs(_Fragment, { children: [_jsx(Button, { onClick: () => setStep("members"), disabled: busy, children: t("group.back") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !name.trim(), onClick: create, children: t("group.create") })] })), children: step === "members" ? (_jsx(MemberPicker, { users: users, selected: members, onChange: setMembers, max: GROUP_MAX_MEMBERS - 1 })) : (_jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "flex flex-col items-center gap-2", children: [_jsxs("button", { type: "button", onClick: () => photoInput.current?.click(), className: "group relative rounded-full", "aria-label": t("group.photo"), children: [_jsx(GroupAvatar, { photo: null, preview: preview, seed: "new", size: "xl" }), _jsx("span", { className: "absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white opacity-0 transition group-hover:opacity-100 pointer-coarse:opacity-100", children: _jsx(Camera, { className: "size-6" }) })] }), photo ? (_jsx("button", { type: "button", className: "text-xs text-muted hover:text-text", onClick: () => setPhoto(null), children: t("group.removePhoto") })) : (_jsx("span", { className: "text-xs text-muted", children: t("group.photo") })), _jsx(PhotoInput, { inputRef: photoInput, onPick: setPhoto })] }), _jsxs("div", { children: [_jsx(Label, { hint: `${name.length}/${GROUP_NAME_MAX}`, children: t("group.name") }), _jsx(Input, { value: name, maxLength: GROUP_NAME_MAX, placeholder: t("group.namePlaceholder"), onChange: (e) => setName(e.target.value), autoFocus: true })] }), _jsxs("div", { children: [_jsx(Label, { hint: `${description.length}/${GROUP_DESC_MAX}`, children: t("group.description") }), _jsx(Textarea, { value: description, maxLength: GROUP_DESC_MAX, placeholder: t("group.descriptionPlaceholder"), onChange: (e) => setDescription(e.target.value) })] })] })) }));
}
function PhotoInput({ inputRef, onPick }) {
    return (_jsx("input", { ref: inputRef, type: "file", accept: PHOTO_ACCEPT, className: "hidden", onChange: (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f)
                return;
            if (!photoOk(f))
                return void toast.error(t("group.photoType"));
            if (f.size > PHOTO_MAX_BYTES)
                return void toast.error(t("group.photoTooBig", { max: "10 MB" }));
            onPick(f);
        } }));
}
function usePreview(file) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!file)
            return setUrl(null);
        const u = URL.createObjectURL(file);
        setUrl(u);
        return () => URL.revokeObjectURL(u);
    }, [file]);
    return url;
}
// ── Group info ────────────────────────────────────────────────────────
/** Group info / settings — sagle pahu shaktat; badal fakt admin (server pan tapasto). */
export function GroupInfo({ me, chat, onClose }) {
    const g = chat.group;
    const isAdmin = g.admins.includes(me);
    const [users, setUsers] = useState(null);
    const [busy, setBusy] = useState(null);
    const [editing, setEditing] = useState(null);
    const [draft, setDraft] = useState("");
    const [adding, setAdding] = useState(false);
    const [toAdd, setToAdd] = useState([]);
    const [profile, setProfile] = useState(null);
    const [removing, setRemoving] = useState(null);
    const [leaving, setLeaving] = useState(false);
    const [memberQ, setMemberQ] = useState("");
    const photoInput = useRef(null);
    // Nivadlela navin photo — adhi preview, mag "Save".
    const [newPhoto, setNewPhoto] = useState(null);
    const newPreview = usePreview(newPhoto);
    const messages = useChatMessages(chat.id, me);
    useEffect(() => {
        let alive = true;
        loadChatUsers()
            .then((u) => alive && setUsers(u))
            .catch(() => alive && setUsers([]));
        return () => {
            alive = false;
        };
    }, []);
    const byId = useMemo(() => new Map((users ?? []).map((u) => [u.uid, u])), [users]);
    const run = async (key, f, ok) => {
        setBusy(key);
        try {
            await f();
            if (ok)
                toast.success(ok);
            return true;
        }
        catch (err) {
            toast.error(errorMessage(err));
            return false;
        }
        finally {
            setBusy(null);
        }
    };
    const patch = (key, p) => run(key, () => updateChatGroup(chat.id, p), t("group.updated"));
    const saveDraft = async () => {
        if (!editing)
            return;
        if (await patch(editing, editing === "name" ? { name: draft.trim() } : { description: draft.trim() }))
            setEditing(null);
    };
    const nameOf = (uid) => (uid === me ? t("chat.you") : (g.names[uid] ?? byId.get(uid)?.name ?? "—"));
    // "You" adhi, mag admins, mag naav.
    const term = memberQ.trim().toLowerCase();
    const members = [...g.members]
        .filter((u) => !term || nameOf(u).toLowerCase().includes(term) || !!byId.get(u)?.email.toLowerCase().includes(term))
        .sort((a, b) => {
        if (a === me)
            return -1;
        if (b === me)
            return 1;
        const x = Number(g.admins.includes(b)) - Number(g.admins.includes(a));
        return x || nameOf(a).localeCompare(nameOf(b));
    });
    const adminNames = g.admins.filter((a) => g.members.includes(a)).map(nameOf);
    const mode = notifyModeOf(g, me);
    const starred = (messages ?? []).filter((m) => m.starred && !m.deleted).reverse();
    /** Drawer band karun conversation madhe. */
    const goTo = (f) => {
        onClose();
        setTimeout(f, 50);
    };
    return (_jsxs(Drawer, { open: true, onClose: onClose, title: t("group.info"), width: "max-w-md", children: [_jsxs("div", { className: "-m-5 divide-y divide-border", children: [_jsxs("section", { className: "space-y-3 bg-surface px-5 py-6 text-center", children: [_jsxs("div", { className: "relative mx-auto w-fit", children: [_jsx(GroupAvatar, { photo: g.photo, seed: chat.id, size: "xl" }), isAdmin && (_jsx("button", { type: "button", onClick: () => photoInput.current?.click(), disabled: !!busy, title: g.photo ? t("group.changePhoto") : t("group.addPhoto"), "aria-label": g.photo ? t("group.changePhoto") : t("group.addPhoto"), className: "absolute right-0 bottom-0 flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg shadow-pop ring-4 ring-surface transition hover:brightness-110", children: busy === "photo" ? _jsx(Spinner, { className: "size-4" }) : _jsx(Camera, { className: "size-4" }) })), _jsx(PhotoInput, { inputRef: photoInput, onPick: setNewPhoto })] }), isAdmin && g.photo && (_jsx("button", { type: "button", className: "text-xs text-muted hover:text-rose-500", disabled: !!busy, onClick: () => patch("photo", { photo: null }), children: t("group.removePhoto") })), editing === "name" ? (_jsx(InlineEdit, { busy: busy === "name", onSave: saveDraft, onCancel: () => setEditing(null), disabled: !draft.trim(), children: _jsx(Input, { value: draft, maxLength: GROUP_NAME_MAX, onChange: (e) => setDraft(e.target.value), autoFocus: true, onKeyDown: (e) => e.key === "Enter" && draft.trim() && saveDraft() }) })) : (_jsxs("div", { className: "flex items-center justify-center gap-1", children: [_jsx("h3", { className: "min-w-0 text-xl font-semibold break-words", children: g.name }), isAdmin && _jsx(EditButton, { onClick: () => (setDraft(g.name), setEditing("name")) })] })), _jsx("p", { className: "text-xs text-muted", children: t("group.groupMembers", { n: g.members.length }) }), _jsx("div", { className: "flex justify-center", children: _jsx(Button, { size: "sm", icon: _jsx(Search, { className: "size-3.5" }), onClick: () => goTo(() => openChatSearch(chat.id)), children: t("group.search") }) })] }), _jsxs("section", { className: "space-y-3 bg-surface px-5 py-4", children: [editing === "description" ? (_jsx(InlineEdit, { busy: busy === "description", onSave: saveDraft, onCancel: () => setEditing(null), children: _jsx(Textarea, { value: draft, maxLength: GROUP_DESC_MAX, placeholder: t("group.descriptionPlaceholder"), onChange: (e) => setDraft(e.target.value), autoFocus: true }) })) : g.description ? (_jsxs("div", { className: "flex items-start gap-2", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "mb-1 text-xs font-medium text-muted", children: t("group.description") }), _jsx("p", { className: "text-sm break-words whitespace-pre-wrap", children: _jsx(MessageText, { text: g.description, mentions: [], names: {}, me: me, mine: false }) })] }), isAdmin && _jsx(EditButton, { onClick: () => (setDraft(g.description), setEditing("description")) })] })) : isAdmin ? (_jsx("button", { type: "button", className: "text-sm font-medium text-accent hover:underline", onClick: () => (setDraft(""), setEditing("description")), children: t("group.addDescription") })) : (_jsx("p", { className: "text-xs text-muted", children: t("group.noDescription") })), _jsxs("dl", { className: "space-y-1 text-xs", children: [_jsxs("div", { className: "flex gap-2", children: [_jsx("dt", { className: "w-24 shrink-0 text-muted", children: t("group.createdByLabel") }), _jsx("dd", { className: "min-w-0", children: nameOf(g.createdBy) })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx("dt", { className: "w-24 shrink-0 text-muted", children: t("group.createdOn") }), _jsx("dd", { children: dateTime(g.createdAt) })] }), _jsxs("div", { className: "flex gap-2", children: [_jsx("dt", { className: "w-24 shrink-0 text-muted", children: t("group.admins") }), _jsx("dd", { className: "min-w-0", children: adminNames.join(", ") || "—" })] })] })] }), _jsx(GroupMedia, { me: me, chatId: chat.id, messages: messages }), starred.length > 0 && (_jsxs("section", { className: "space-y-2 bg-surface px-5 py-4", children: [_jsxs("p", { className: "flex items-center gap-1.5 text-xs font-medium text-muted", children: [_jsx(Star, { className: "size-3.5" }), " ", t("group.starred", { n: starred.length })] }), _jsx("ul", { className: "space-y-1", children: starred.slice(0, 5).map((m) => (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => goTo(() => jumpToMessage(chat.id, m.id)), className: "w-full rounded-lg px-2 py-1.5 text-left hover:bg-surface-2", children: [_jsxs("span", { className: "flex justify-between gap-2 text-[11px] text-muted", children: [_jsx("span", { className: "truncate font-medium text-text", children: m.by === me ? t("chat.you") : m.byName }), _jsx("span", { className: "shrink-0", children: dateTime(m.at) })] }), _jsx("span", { className: "line-clamp-1 text-sm", children: m.text || (m.attachment ? `📎 ${m.attachment.name}` : "") })] }) }, m.id))) })] })), _jsxs("section", { className: "space-y-2 bg-surface px-5 py-4", children: [_jsxs("p", { className: "flex items-center gap-1.5 text-sm font-medium", children: [mode === "off" ? _jsx(BellOff, { className: "size-4" }) : _jsx(Bell, { className: "size-4" }), " ", t("group.notificationsTitle")] }), _jsx(Segmented, { value: mode, onChange: (v) => v !== mode && run("notify", () => setChatNotify(chat.id, v)), options: [
                                    { value: "all", label: t("group.notifyAll") },
                                    { value: "mentions", label: t("group.notifyMentions") },
                                    { value: "off", label: t("group.notifyOff") },
                                ] }), _jsx("p", { className: "text-xs text-muted", children: t(`group.notifyHint.${mode}`) })] }), _jsxs("section", { className: "space-y-3 bg-surface px-5 py-4", children: [_jsxs("p", { className: "flex items-center gap-1.5 text-sm font-medium", children: [_jsx(Settings2, { className: "size-4" }), " ", t("group.settings")] }), _jsxs("div", { className: "flex items-center gap-3", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-sm", children: t("group.onlyAdminsSend") }), _jsx("p", { className: "text-xs text-muted", children: g.onlyAdminsSend ? t("group.onlyAdminsSendOn") : t("group.onlyAdminsSendOff") })] }), _jsx(Toggle, { checked: g.onlyAdminsSend, disabled: !isAdmin || busy === "send", onChange: (v) => patch("send", { onlyAdminsSend: v }) })] }), _jsx("p", { className: "text-xs text-muted", children: isAdmin ? t("group.adminsEditInfo") : t("group.onlyAdminsEdit") })] }), _jsxs("section", { className: "bg-surface py-3", children: [_jsx("div", { className: "flex items-center justify-between gap-3 px-5 pb-2", children: _jsx("p", { className: "text-xs font-medium text-muted", children: t("group.members", { n: g.members.length }) }) }), _jsx("div", { className: "px-5 pb-2", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("group.searchMembers"), value: memberQ, onChange: (e) => setMemberQ(e.target.value) }) }), isAdmin && g.members.length < GROUP_MAX_MEMBERS && !term && (_jsxs("button", { type: "button", onClick: () => (setToAdd([]), setAdding(true)), className: "flex w-full items-center gap-3 px-5 py-2 text-left hover:bg-surface-2", children: [_jsx("span", { className: "flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg", children: _jsx(UserPlus, { className: "size-4" }) }), _jsx("span", { className: "text-sm font-medium text-accent", children: t("group.addPeople") })] })), _jsxs("ul", { children: [members.length === 0 && _jsx("li", { className: "px-5 py-4 text-center text-xs text-muted", children: t("group.noMatches") }), members.map((uid) => {
                                        const u = byId.get(uid);
                                        return (_jsx("li", { children: _jsxs("button", { type: "button", disabled: uid === me, onClick: () => setProfile(uid), className: "flex w-full items-center gap-3 px-5 py-2 text-left enabled:hover:bg-surface-2", children: [_jsx(Avatar, { name: nameOf(uid), seed: uid, size: "md" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm font-medium", children: nameOf(uid) }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: u ? (u.role ?? u.email) : "" })] }), g.admins.includes(uid) && _jsx(Badge, { tone: "accent", children: t("group.admin") })] }) }, uid));
                                    })] })] }), _jsx("section", { className: "bg-surface px-5 py-3", children: _jsxs("button", { type: "button", onClick: () => setLeaving(true), className: "flex w-full items-center gap-3 py-2 text-left text-sm font-medium text-rose-600 hover:text-rose-500", children: [_jsx(LogOut, { className: "size-4" }), " ", t("group.leave")] }) })] }), newPhoto && (_jsx(Modal, { open: true, onClose: busy === "photo" ? () => { } : () => setNewPhoto(null), title: t("group.photo"), size: "sm", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: () => photoInput.current?.click(), disabled: busy === "photo", children: t("group.changePhoto") }), _jsx(Button, { variant: "primary", loading: busy === "photo", onClick: async () => {
                                if (await run("photo", () => setGroupPhoto(me, chat.id, newPhoto), t("group.updated")))
                                    setNewPhoto(null);
                            }, children: t("act.save") })] }), children: _jsxs("div", { className: "flex flex-col items-center gap-2 py-2", children: [newPreview && _jsx("img", { src: newPreview, alt: "", className: "size-48 rounded-full object-cover shadow-pop" }), _jsx("p", { className: "max-w-full truncate text-xs text-muted", children: newPhoto.name })] }) })), profile && (_jsx(MemberProfile, { uid: profile, name: nameOf(profile), user: byId.get(profile) ?? null, admin: g.admins.includes(profile), canManage: isAdmin, busy: busy, onClose: () => setProfile(null), onMessage: () => {
                    setProfile(null);
                    goTo(() => openChatWith(profile));
                }, onToggleAdmin: () => patch(`admin-${profile}`, g.admins.includes(profile) ? { demote: [profile] } : { promote: [profile] }).then((ok) => ok && setProfile(null)), onRemove: () => setRemoving(profile) })), adding && (_jsx(Modal, { open: true, onClose: () => setAdding(false), title: t("group.addPeople"), description: t("group.selected", { n: toAdd.length }), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: () => setAdding(false), children: t("act.cancel") }), _jsx(Button, { variant: "primary", disabled: !toAdd.length, loading: busy === "add", onClick: async () => {
                                if (await patch("add", { add: toAdd }))
                                    setAdding(false);
                            }, children: t("group.add") })] }), children: users ? (_jsx(MemberPicker, { users: users, selected: toAdd, onChange: setToAdd, exclude: g.members, max: GROUP_MAX_MEMBERS - g.members.length })) : (_jsx("div", { className: "flex justify-center py-10", children: _jsx(Spinner, {}) })) })), _jsx(ConfirmDialog, { open: !!removing, onClose: () => setRemoving(null), title: t("group.removeTitle", { name: removing ? nameOf(removing) : "" }), description: t("group.removeHint"), confirmLabel: t("group.remove"), tone: "danger", loading: busy === "remove", onConfirm: async () => {
                    if (removing && (await patch("remove", { remove: [removing] }))) {
                        setRemoving(null);
                        setProfile(null);
                    }
                } }), _jsx(ConfirmDialog, { open: leaving, onClose: () => setLeaving(false), title: `${t("group.leave")}?`, description: t("group.leaveHint"), confirmLabel: t("group.leave"), tone: "danger", loading: busy === "leave", onConfirm: async () => {
                    if (await run("leave", () => leaveChatGroup(chat.id)))
                        onClose();
                } })] }));
}
/** Employee profile (Core User) — message, ani admin asel tar admin / remove. */
function MemberProfile({ uid, name, user, admin, canManage, busy, onClose, onMessage, onToggleAdmin, onRemove, }) {
    return (_jsx(Modal, { open: true, onClose: onClose, title: t("group.profile"), size: "sm", children: _jsxs("div", { className: "space-y-4 text-center", children: [_jsxs("div", { className: "flex flex-col items-center gap-2", children: [_jsx(Avatar, { name: name, seed: uid, size: "lg" }), _jsxs("div", { children: [_jsx("p", { className: "text-base font-semibold", children: name }), user?.role && _jsx("p", { className: "text-xs text-muted", children: user.role }), user?.email && (_jsx("a", { href: `mailto:${user.email}`, className: "text-xs text-accent hover:underline", children: user.email })), !user && _jsx("p", { className: "text-xs text-muted", children: t("group.inactiveUser") })] }), admin && _jsx(Badge, { tone: "accent", children: t("group.admin") })] }), _jsxs("div", { className: "flex flex-col gap-2", children: [user && (_jsx(Button, { variant: "primary", className: "justify-center", icon: _jsx(MessageCircle, { className: "size-4" }), onClick: onMessage, children: t("group.messageMember", { name }) })), canManage && (_jsxs(_Fragment, { children: [_jsx(Button, { className: "justify-center", icon: _jsx(ShieldCheck, { className: "size-4" }), loading: busy === `admin-${uid}`, disabled: !!busy, onClick: onToggleAdmin, children: admin ? t("group.dismissAdmin") : t("group.makeAdmin") }), _jsx(Button, { variant: "ghost", className: "justify-center text-rose-600 hover:text-rose-600", icon: _jsx(UserMinus, { className: "size-4" }), disabled: !!busy, onClick: onRemove, children: t("group.remove") })] }))] })] }) }));
}
function EditButton({ onClick }) {
    return (_jsx(Button, { variant: "ghost", size: "icon", className: "size-8 shrink-0", onClick: onClick, "aria-label": t("group.edit"), title: t("group.edit"), children: _jsx(Pencil, { className: "size-3.5" }) }));
}
function InlineEdit({ children, busy, disabled, onSave, onCancel }) {
    return (_jsxs("div", { className: "space-y-2 text-left", children: [children, _jsxs("div", { className: "flex justify-end gap-2", children: [_jsx(Button, { size: "sm", onClick: onCancel, disabled: busy, children: t("act.cancel") }), _jsx(Button, { size: "sm", variant: "primary", loading: busy, disabled: disabled, onClick: onSave, children: t("act.save") })] })] }));
}
/** Group madhe share zalele photos / videos, files ani links (load zalelya messages madhun) — shodh, ughda, message var ja. */
function GroupMedia({ me, chatId, messages }) {
    const [tab, setTab] = useState("media");
    const [q, setQ] = useState("");
    const [all, setAll] = useState(false);
    const live = useMemo(() => (messages ?? []).filter((m) => !m.deleted && !m.system).reverse(), [messages]);
    const media = live.filter((m) => m.attachment && /^(image|video)\//.test(m.attachment.type));
    const files = live.filter((m) => m.attachment && !/^(image|video)\//.test(m.attachment.type));
    const links = live.flatMap((m) => linksIn(m.text).map((url) => ({ url, m })));
    const term = q.trim().toLowerCase();
    const who = (m) => (m.by === me ? t("chat.you") : m.byName).toLowerCase();
    const fMedia = term ? media.filter((m) => m.attachment.name.toLowerCase().includes(term) || who(m).includes(term) || m.text.toLowerCase().includes(term)) : media;
    const fFiles = term ? files.filter((m) => m.attachment.name.toLowerCase().includes(term) || who(m).includes(term)) : files;
    const fLinks = term ? links.filter((l) => l.url.toLowerCase().includes(term) || who(l.m).includes(term) || l.m.text.toLowerCase().includes(term)) : links;
    const cap = all ? Infinity : tab === "media" ? 9 : 5;
    return (_jsxs("section", { className: "space-y-3 bg-surface px-5 py-4", children: [_jsx("div", { className: "flex items-center justify-between gap-2", children: _jsx(Segmented, { value: tab, onChange: (v) => (setTab(v), setAll(false)), options: [
                        { value: "media", label: t("group.tabMedia"), count: media.length },
                        { value: "files", label: t("group.tabFiles"), count: files.length },
                        { value: "links", label: t("group.tabLinks"), count: links.length },
                    ] }) }), (media.length > 0 || files.length > 0 || links.length > 0) && (_jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("group.searchShared"), value: q, onChange: (e) => setQ(e.target.value) })), !messages ? (_jsx(Spinner, {})) : tab === "media" ? (fMedia.length === 0 ? (_jsx("p", { className: "text-xs text-muted", children: t("group.mediaEmpty") })) : (_jsx("div", { className: "grid grid-cols-3 gap-1.5", children: fMedia.slice(0, cap).map((m) => (_jsx(Thumb, { a: m.attachment }, m.id))) }))) : tab === "files" ? (fFiles.length === 0 ? (_jsx("p", { className: "text-xs text-muted", children: t("group.filesEmpty") })) : (_jsx("div", { className: "space-y-1.5", children: fFiles.slice(0, cap).map((m) => (_jsxs("div", { children: [_jsx(AttachmentLink, { a: m.attachment, mine: false }), _jsxs("p", { className: "mt-0.5 px-1 text-[10px] text-muted", children: [m.by === me ? t("chat.you") : m.byName, " \u00B7 ", dateTime(m.at)] })] }, m.id))) }))) : fLinks.length === 0 ? (_jsx("p", { className: "text-xs text-muted", children: t("group.linksEmpty") })) : (_jsx("ul", { className: "space-y-1.5", children: fLinks.slice(0, cap).map(({ url, m }, i) => (_jsxs("li", { className: "flex items-start gap-2 rounded-lg bg-surface-2/60 px-2.5 py-2", children: [_jsx(Link2, { className: "mt-0.5 size-4 shrink-0 text-accent" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("a", { href: hrefOf(url), target: "_blank", rel: "noopener noreferrer", className: "block truncate text-sm text-accent hover:underline", children: url }), _jsxs("button", { type: "button", onClick: () => jumpToMessage(chatId, m.id), className: "text-[10px] text-muted hover:text-text", children: [m.by === me ? t("chat.you") : m.byName, " \u00B7 ", dateTime(m.at)] })] })] }, `${m.id}-${i}`))) })), !all && (tab === "media" ? fMedia.length : tab === "files" ? fFiles.length : fLinks.length) > cap && (_jsx("button", { type: "button", className: "text-xs font-medium text-accent hover:underline", onClick: () => setAll(true), children: t("group.showAll", { n: tab === "media" ? fMedia.length : tab === "files" ? fFiles.length : fLinks.length }) }))] }));
}
function Thumb({ a }) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        let alive = true;
        attachmentUrl(a.path)
            .then((u) => alive && setUrl(u))
            .catch(() => { });
        return () => {
            alive = false;
        };
    }, [a.path]);
    const video = a.type.startsWith("video/");
    return (_jsxs("a", { href: url ?? undefined, target: "_blank", rel: "noreferrer", title: a.name, className: "relative flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-surface-2", children: [!url ? (_jsx(FileText, { className: "size-4 text-muted" })) : video ? (_jsx("video", { src: url, preload: "metadata", muted: true, className: "size-full object-cover" })) : (_jsx("img", { src: url, alt: a.name, loading: "lazy", className: "size-full object-cover" })), video && _jsx("span", { className: "absolute right-1 bottom-1 rounded bg-black/60 px-1 text-[9px] font-semibold text-white", children: "\u25B6" })] }));
}
