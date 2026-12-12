import { RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/primitives";
import { t } from "@/i18n";

const CHECK_EVERY = 5 * 60_000;

/**
 * Release nantar ughadlelya tab la juna app dakhvu naye — `version.json` (build id) tapasto ani
 * navin version aslyas "New version available — Reload" dakhvto. Dev madhe (id nahi) band.
 */
export function UpdatePrompt() {
  const [stale, setStale] = useState(false);

  useEffect(() => {
    const current = import.meta.env.VITE_BUILD_ID as string | undefined;
    if (!current) return;
    let done = false;
    const check = async () => {
      if (done || document.visibilityState === "hidden") return;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}version.json?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return;
        const { id } = (await res.json()) as { id?: string };
        if (id && id !== current) {
          done = true;
          setStale(true);
        }
      } catch {
        // offline — pudhchya veli parat tapasu
      }
    };
    void check();
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      done = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, []);

  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-3 top-3 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-lg">
      <RefreshCw className="size-4 shrink-0 text-accent" />
      <p className="min-w-0 flex-1 text-sm font-medium">{t("app.update.available")}</p>
      <Button size="sm" variant="primary" onClick={() => location.reload()}>
        {t("app.update.reload")}
      </Button>
    </div>
  );
}
