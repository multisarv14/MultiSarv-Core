import { Check, ImagePlus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Button, Card, CardHeader, Input, Label, Skeleton, Textarea } from "@/components/ui/primitives";
import { EMPTY_COMPANY, saveCompany, useCompany, type CompanyProfile as Company } from "@/context/company";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { shrinkImage } from "@/lib/image";

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function Field({ label, error, wide, children }: { label: string; error?: string | null; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <Label hint={error ? <span className="text-rose-500">{error}</span> : undefined}>{label}</Label>
      {children}
    </div>
  );
}

/**
 * Brand & contact (`settings/company`): logo, Marketing company name, contact, GST / PAN, office address.
 * DEV-000268: shown only inside Founder Hub → Company Profile, above the legal details (one page for the company).
 * Only a super admin may save (Firestore rules); others see it read-only.
 */
export function BrandDetails() {
  const me = useAdmin();
  const canEdit = me.role === "master" || me.role === "superAdmin";
  const saved = useCompany();
  const [form, setForm] = useState<Company>(EMPTY_COMPANY);
  const [saving, setSaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (saved) setForm(saved);
  }, [saved]);

  const set = <K extends keyof Company>(k: K, v: Company[K]) => setForm((f) => ({ ...f, [k]: v }));
  const dirty = !!saved && JSON.stringify(form) !== JSON.stringify(saved);

  const errors = {
    gstin: form.gstin && !GSTIN.test(form.gstin) ? t("master.company.badGstin") : null,
    pan: form.pan && !PAN.test(form.pan) ? t("master.company.badPan") : null,
    email: form.email && !/^\S+@\S+\.\S+$/.test(form.email) ? t("core.err.badEmail") : null,
  };
  const valid = canEdit && form.name.trim().length >= 2 && !errors.gstin && !errors.pan && !errors.email;

  const pickLogo = async (f: File | undefined) => {
    if (!f) return;
    try {
      set("logo", await shrinkImage(f));
    } catch {
      toast.error(t("master.company.logoType"));
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v])) as Company;
      await saveCompany(clean, me.uid);
      toast.success(t("master.company.saved"));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const saveButton = (
    <div className="flex items-center gap-2">
      {dirty && (
        <Button variant="ghost" disabled={saving} onClick={() => saved && setForm(saved)}>
          {t("master.company.discard")}
        </Button>
      )}
      <Button variant="primary" icon={<Check className="size-4" />} loading={saving} disabled={!dirty || !valid} onClick={save}>
        {t("act.save")}
      </Button>
    </div>
  );

  if (!saved) return <Skeleton className="h-96 rounded-2xl" />;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{t("master.company.brandTitle")}</h2>
          <p className="text-sm text-muted">{t("master.company.brandHint")}</p>
        </div>
        {canEdit && saveButton}
      </div>

      <fieldset disabled={!canEdit} className="space-y-4">
        <Card>
          <CardHeader title={t("master.company.basic")} />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <div className="flex items-center gap-4 sm:col-span-2">
              <button
                type="button"
                onClick={() => file.current?.click()}
                title={t("master.company.changeLogo")}
                className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-surface-2 transition hover:border-accent/40"
              >
                {form.logo ? <img src={form.logo} alt="" className="size-full object-contain p-2" /> : <ImagePlus className="size-6 text-muted" />}
              </button>
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickLogo(e.target.files?.[0])} />
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => file.current?.click()}>
                    {t("master.company.changeLogo")}
                  </Button>
                  {form.logo && (
                    <Button size="sm" variant="ghost" className="text-rose-500" icon={<Trash2 className="size-3.5" />} onClick={() => set("logo", "")}>
                      {t("master.company.removeLogo")}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-muted">{t("master.company.logoHint")}</p>
              </div>
            </div>
            <Field label={t("master.company.name")} wide>
              <Input value={form.name} maxLength={120} placeholder={t("master.company.namePlaceholder")} onChange={(e) => set("name", e.target.value)} />
              <p className="mt-1 text-xs text-muted">{t("master.company.nameHint")}</p>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t("master.company.contact")} />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field label={t("access.login.email")} error={errors.email}>
              <Input type="email" value={form.email} maxLength={120} onChange={(e) => set("email", e.target.value)} placeholder="info@company.com" />
            </Field>
            <Field label={t("master.company.phone")}>
              <Input inputMode="tel" value={form.phone} maxLength={20} onChange={(e) => set("phone", e.target.value)} placeholder="+91 98XXXXXXXX" />
            </Field>
            <Field label={t("master.company.website")} wide>
              <Input value={form.website} maxLength={200} onChange={(e) => set("website", e.target.value)} placeholder="https://company.com" />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t("master.company.tax")} subtitle={t("master.company.taxHint")} />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field label="GSTIN" error={errors.gstin}>
              <Input className="font-mono uppercase" value={form.gstin} maxLength={15} placeholder="27AAAAA0000A1Z5" onChange={(e) => set("gstin", e.target.value.toUpperCase())} />
            </Field>
            <Field label="PAN" error={errors.pan}>
              <Input className="font-mono uppercase" value={form.pan} maxLength={10} placeholder="AAAAA0000A" onChange={(e) => set("pan", e.target.value.toUpperCase())} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title={t("master.company.address")} />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <Field label={t("master.company.street")} wide>
              <Textarea className="min-h-24" value={form.address} maxLength={300} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label={t("master.company.city")}>
              <Input value={form.city} maxLength={60} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label={t("master.company.state")}>
              <Input value={form.state} maxLength={60} onChange={(e) => set("state", e.target.value)} />
            </Field>
            <Field label={t("master.company.pincode")}>
              <Input inputMode="numeric" value={form.pincode} maxLength={10} onChange={(e) => set("pincode", e.target.value.replace(/[^\d]/g, ""))} />
            </Field>
            <Field label={t("master.company.country")}>
              <Input value={form.country} maxLength={60} onChange={(e) => set("country", e.target.value)} />
            </Field>
          </div>
        </Card>

      </fieldset>
      {/* Save is always in view at the bottom too (header button can scroll away on phones). */}
      {canEdit && <div className="flex justify-end">{saveButton}</div>}
    </section>
  );
}
