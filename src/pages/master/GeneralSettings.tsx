import { Moon, Sun } from "lucide-react";
import { toast } from "sonner";

import { ALERT_EVENTS, useSetTicketAlert, useTicketAlerts } from "@/api/ticketAlerts";
import { PageHeader } from "@/components/ui/data";
import { Button, Card } from "@/components/ui/primitives";
import { useAdmin } from "@/context/session";
import { useTheme } from "@/context/theme";
import { LANGUAGES, t, useLang } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";

/** DEV-000226: the owner (Master) switches each ticket event on or off — bell and phone push. Default all on. */
function TicketAlerts() {
  const alerts = useTicketAlerts();
  const set = useSetTicketAlert();
  return (
    <Card className="max-w-xl space-y-3 p-5">
      <div>
        <p className="text-sm font-semibold">Ticket alerts</p>
        <p className="text-xs text-muted">Notify me in the bell and on my phone when a ticket reaches one of these.</p>
      </div>
      {alerts.isError && <p className="text-sm text-rose-500">{errorMessage(alerts.error)}</p>}
      {ALERT_EVENTS.map((e) => {
        const on = alerts.data?.[e.key] ?? true;
        return (
          <label key={e.key} className="flex cursor-pointer items-center justify-between gap-4">
            <span>
              <span className="block text-sm font-medium">{e.label}</span>
              <span className="block text-xs text-muted">{e.hint}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="size-4 accent-[var(--accent,#2563eb)]"
              checked={on}
              disabled={!alerts.data || set.isPending}
              onChange={(ev) => set.mutate({ event: e.key, on: ev.target.checked }, { onError: (err) => toast.error(errorMessage(err)) })}
            />
          </label>
        );
      })}
    </Card>
  );
}

/** Settings → General: the two personal display choices (language, theme). Same switches as the profile menu. */
export function GeneralSettings() {
  const [lang, setLang] = useLang();
  const { theme, toggle } = useTheme();
  const me = useAdmin();
  return (
    <>
      <PageHeader title={t("master.nav.general")} />
      <Card className="max-w-xl space-y-5 p-5">
        <div>
          <p className="mb-2 text-sm font-semibold">{t("shell.language")}</p>
          <div className="flex flex-wrap gap-2">
            {LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                aria-pressed={l.code === lang}
                onClick={() => setLang(l.code)}
                className={cn(
                  "rounded-lg border px-3 py-1.5 text-sm font-medium transition",
                  l.code === lang ? "border-accent bg-accent/10 text-accent" : "border-border text-muted hover:bg-surface-2 hover:text-text",
                )}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">{t("shell.theme")}</p>
          <Button variant="secondary" icon={theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />} onClick={toggle}>
            {theme === "dark" ? "Light" : "Dark"}
          </Button>
        </div>
      </Card>
      {me.role === "master" && (
        <div className="mt-4">
          <TicketAlerts />
        </div>
      )}
    </>
  );
}
