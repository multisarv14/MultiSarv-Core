import { MessageCircle } from "lucide-react";
import { useLocation } from "react-router-dom";

import { Button } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

import { toggleDock, useDock } from "./dockStore";

/** Header madhla Messaging button — unread count, click ne chats chi list (dock). */
export function MessagesButton() {
  const { open, unread } = useDock();
  const { pathname } = useLocation();
  if (pathname.startsWith("/chat")) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      data-dock-toggle
      className={cn("relative", open && "bg-surface-2 text-accent")}
      title={t("chat.messaging")}
      aria-label={t("chat.messaging")}
      aria-expanded={open}
      onClick={toggleDock}
    >
      <MessageCircle className="size-4" />
      {unread > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex min-w-4.5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] leading-4.5 font-bold text-white tabular ring-2 ring-surface">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Button>
  );
}
