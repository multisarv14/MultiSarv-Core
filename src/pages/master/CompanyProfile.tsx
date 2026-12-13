import { Building2, Check, Globe, ImagePlus, Mail, MapPin, Phone, ReceiptText, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { rise } from "@/components/ui/motion";
import { PageHeader } from "@/components/ui/data";
import { Button, Card, CardHeader, Input, Label, Skeleton, Textarea } from "@/components/ui/primitives";
import { EMPTY_COMPANY, saveCompany, useCompany, type CompanyProfile as Company } from "@/context/company";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { shrinkImage } from "@/lib/image";

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

function SectionTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center rounded-lg bg-accent/10 text-accent">{icon}</span>
      {children}
    </span>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string | null; children: ReactNode }) {
  return (
    <div>
      <Label hint={error ? <span className="text-rose-500">{error}</span> : hint}>{label}</Label>
      {children}
    </div>
  );
}

function Chip({ icon, mono, children }: { icon: ReactNode; mono?: boolean; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 ${mono ? "font-mono" : ""}`}>
      {icon}
      {children}
    </span>
  );
}

/** Settings → Company: name, logo, address, contact, GST / PAN (brand details, not the legal Company Profile). */
export function CompanyProfile() {
  const me = useAdmin();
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
  const valid = form.name.trim().length >= 2 && !errors.gstin && !errors.pan && !errors.email;

  const tracked = [form.logo, form.name, form.email, form.phone, form.website, form.address, form.city, form.state, form.pincode, form.gstin, form.pan];
  const pct = Math.round((tracked.filter((v) => v && String(v).trim()).length / tracked.length) * 100);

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

  if (!saved) {
    return (
      <>
        <PageHeader title={t("master.nav.companyGroup")} description={t("master.company.subtitle")} />
        <Skeleton className="h-96 rounded-2xl" />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("master.nav.companyGroup")} description={t("master.company.subtitle")} />

      <Card className="animate-rise mb-4 overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-accent/30 via-accent/10 to-transparent sm:h-28" />
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end">
          <div className="-mt-12 shrink-0 sm:-mt-14">
            <button
              type="button"
              onClick={() => file.current?.click()}
              className="group relative flex size-24 items-center justify-center overflow-hidden rounded-2xl border-4 border-surface bg-surface-2 shadow-lg transition hover:border-accent/40 sm:size-28"
            >
              {form.logo ? (
                <img src={form.logo} alt="" className="size-full object-contain p-2" />
              ) : (
                <ImagePlus className="size-8 text-muted transition group-hover:scale-110 group-hover:text-accent" />
              )}
              <span className="absolute inset-x-0 bottom-0 bg-black/60 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100">
                {t("master.company.changeLogo")}
              </span>
            </button>
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pickLogo(e.target.files?.[0])} />
          </div>

          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl font-semibold">{form.name || t("master.company.namePlaceholder")}</h2>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-muted">
              <MapPin className="size-3.5 shrink-0" />
              {[form.city, form.state].filter(Boolean).join(", ") || "—"}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {form.email && <Chip icon={<Mail className="size-3" />}>{form.email}</Chip>}
              {form.phone && <Chip icon={<Phone className="size-3" />}>{form.phone}</Chip>}
              {form.gstin && <Chip mono icon={<ReceiptText className="size-3" />}>{form.gstin}</Chip>}
            </div>
            <p className="mt-2 text-[11px] text-muted">{t("master.company.logoHint")}</p>
          </div>

          <div className="w-full shrink-0 sm:w-52">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="text-muted">{t("master.company.complete")}</span>
              <span className="font-semibold">{pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
            </div>
            {form.logo && (
              <Button size="sm" variant="ghost" className="mt-3 text-rose-500" icon={<Trash2 className="size-3.5" />} onClick={() => set("logo", "")}>
                {t("master.company.removeLogo")}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid items-start gap-4 pb-20 lg:grid-cols-2">
        <div className="space-y-4">
          <Card className="animate-rise" style={rise(1)}>
            <CardHeader title={<SectionTitle icon={<Building2 className="size-4" />}>{t("master.company.basic")}</SectionTitle>} />
            <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label={t("master.company.name")}>
                  <Input value={form.name} maxLength={120} placeholder={t("master.company.namePlaceholder")} onChange={(e) => set("name", e.target.value)} />
                </Field>
              </div>
              <Field label={t("access.login.email")} error={errors.email}>
                <Input type="email" icon={<Mail className="size-4" />} value={form.email} maxLength={120} onChange={(e) => set("email", e.target.value)} placeholder="info@company.com" />
              </Field>
              <Field label={t("master.company.phone")}>
                <Input inputMode="tel" icon={<Phone className="size-4" />} value={form.phone} maxLength={20} onChange={(e) => set("phone", e.target.value)} placeholder="+91 98XXXXXXXX" />
              </Field>
              <div className="sm:col-span-2">
                <Field label={t("master.company.website")}>
                  <Input icon={<Globe className="size-4" />} value={form.website} maxLength={200} onChange={(e) => set("website", e.target.value)} placeholder="https://company.com" />
                </Field>
              </div>
            </div>
          </Card>

          <Card className="animate-rise" style={rise(2)}>
            <CardHeader
              title={<SectionTitle icon={<ReceiptText className="size-4" />}>{t("master.company.tax")}</SectionTitle>}
              subtitle={t("master.company.taxHint")}
            />
            <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
              <Field label="GSTIN" error={errors.gstin}>
                <Input className="font-mono uppercase" value={form.gstin} maxLength={15} placeholder="27AAAAA0000A1Z5" onChange={(e) => set("gstin", e.target.value.toUpperCase())} />
              </Field>
              <Field label="PAN" error={errors.pan}>
                <Input className="font-mono uppercase" value={form.pan} maxLength={10} placeholder="AAAAA0000A" onChange={(e) => set("pan", e.target.value.toUpperCase())} />
              </Field>
            </div>
          </Card>
        </div>

        <Card className="animate-rise" style={rise(3)}>
          <CardHeader title={<SectionTitle icon={<MapPin className="size-4" />}>{t("master.company.address")}</SectionTitle>} />
          <div className="grid gap-4 px-5 pb-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label={t("master.company.street")}>
                <Textarea className="min-h-24" value={form.address} maxLength={300} onChange={(e) => set("address", e.target.value)} />
              </Field>
            </div>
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
      </div>

      {dirty && (
        <div className="fixed inset-x-0 bottom-4 z-30 flex justify-center px-4">
          <div className="flex w-full max-w-xl items-center justify-between gap-3 rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-xl backdrop-blur">
            <span className="text-sm">{t("master.company.unsaved")}</span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setForm(saved)}>
                {t("master.company.discard")}
              </Button>
              <Button variant="primary" icon={<Check className="size-4" />} loading={saving} disabled={!valid} onClick={save}>
                {t("act.save")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
