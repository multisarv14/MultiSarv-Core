import { Moon, Sun } from "lucide-react";

import { PageHeader } from "@/components/ui/data";
import { Button, Card } from "@/components/ui/primitives";
import { useTheme } from "@/context/theme";
import { LANGUAGES, t, useLang } from "@/i18n";
import { cn } from "@/lib/utils";

/** Settings → General: the two personal display choices (language, theme). Same switches as the profile menu. */
export function GeneralSettings() {
  const [lang, setLang] = useLang();
  const { theme, toggle } = useTheme();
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
    </>
  );
}
