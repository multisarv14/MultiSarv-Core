import { HardDriveUpload } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { saveToDrive, useDriveRefresh } from "@/api/drive";
import { Button } from "@/components/ui/primitives";
import { canModule, useSession } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";

/**
 * "Save to SarvDrive" for a Storage attachment (Corporate file, Ticket attachment, Chat attachment).
 * Shown only to users with Edit on the Drive module. The server re-checks that you can see the source,
 * then copies it into your drive's "From Core" folder.
 */
export function SaveToDrive({ path, name, className }: { path: string; name?: string; className?: string }) {
  const session = useSession();
  const refresh = useDriveRefresh();
  const [busy, setBusy] = useState(false);
  if (session.status !== "ready" || !canModule(session.profile, "drive", "edit")) return null;

  return (
    <Button
      size="icon"
      variant="ghost"
      className={cn("size-8", className)}
      title={t("drive.save")}
      aria-label={t("drive.save")}
      loading={busy}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setBusy(true);
        try {
          await saveToDrive(path, name);
          toast.success(t("drive.saved"));
          await refresh();
        } catch (err) {
          toast.error(errorMessage(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <HardDriveUpload className="size-4" />
    </Button>
  );
}
