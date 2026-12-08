import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";
/** Common emojis (WhatsApp sarkhe gat) — library nako, halka. */
const GROUPS = [
    {
        key: "emoji.smileys",
        icon: "😀",
        list: "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬",
    },
    {
        key: "emoji.gestures",
        icon: "👍",
        list: "👍 👎 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 🫡 🫶 🙋 🙆 🙅 🤷 🤦 💁 🙇",
    },
    {
        key: "emoji.hearts",
        icon: "❤️",
        list: "❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 ✨ 🔥 ⭐ 🌟 💫 🎉 🎊 🎈 🎁 🏆 🥇",
    },
    {
        key: "emoji.work",
        icon: "💼",
        list: "💼 📁 📂 📄 📝 📌 📎 🔗 📅 📆 ⏰ ⌛ ⏳ 📊 📈 📉 💻 🖥️ 📱 ☎️ 📞 📧 ✉️ 📨 🔒 🔓 🔑 🛠️ 🔧 🐞 🚀 ✅ ☑️ ❌ ⚠️ ❓ ❗ 💡 📣 🔔",
    },
    {
        key: "emoji.food",
        icon: "☕",
        list: "☕ 🍵 🥤 🍺 🍻 🥂 🍕 🍔 🍟 🌭 🥪 🌮 🍜 🍛 🍚 🍱 🍩 🍪 🎂 🍰 🍫 🍬 🍎 🍌 🍉 🍇 🥭 🍓",
    },
];
/** Input chya var popover — click kela ki emoji text madhe. */
export function EmojiPicker({ onPick, onClose, placement = "above" }) {
    const [tab, setTab] = useState(0);
    const box = useRef(null);
    useEffect(() => {
        const down = (e) => !box.current?.contains(e.target) && onClose();
        const esc = (e) => e.key === "Escape" && onClose();
        // Ughadnara click lagech band karu naye.
        const id = setTimeout(() => document.addEventListener("pointerdown", down), 0);
        document.addEventListener("keydown", esc);
        return () => {
            clearTimeout(id);
            document.removeEventListener("pointerdown", down);
            document.removeEventListener("keydown", esc);
        };
    }, [onClose]);
    const g = GROUPS[tab];
    return (_jsxs("div", { ref: box, className: cn("animate-pop absolute left-0 z-20 w-[min(20rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-surface shadow-pop", placement === "above" ? "bottom-full mb-2" : "top-full mt-1"), children: [_jsx("div", { className: "flex border-b border-border px-1", children: GROUPS.map((x, i) => (_jsx("button", { type: "button", title: t(x.key), "aria-label": t(x.key), onClick: () => setTab(i), className: cn("flex-1 py-2 text-lg transition", i === tab ? "border-b-2 border-accent" : "opacity-60 hover:opacity-100"), children: x.icon }, x.key))) }), _jsx("p", { className: "px-3 pt-2 text-[10px] font-semibold tracking-wide text-muted uppercase", children: t(g.key) }), _jsx("div", { className: "grid max-h-52 grid-cols-8 gap-0.5 overflow-y-auto p-2", children: g.list.split(" ").map((e) => (_jsx("button", { type: "button", onClick: () => onPick(e), className: "flex aspect-square items-center justify-center rounded-lg text-xl transition hover:bg-surface-2 active:scale-90", children: e }, e))) })] }));
}
