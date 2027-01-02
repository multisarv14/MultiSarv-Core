/**
 * DEV-000269: Finance → Services — MultiSarv's own list of services (name, SAC, default rate, unit), picked
 * into Quotation / Proforma / Invoice lines. Not tied to a project (e.g. publishing a client's app on the
 * MultiSarv Play Store account). Rates start at ₹0: the owner fills real prices.
 */
export const SERVICE_UNITS = ["one-time", "month", "year", "hour", "item"] as const;
export type ServiceUnit = (typeof SERVICE_UNITS)[number];

export interface ServiceSeed {
  id: string;
  name: string;
  group: string;
  sac: string;
  unit: ServiceUnit;
}

/** Starter list, written once (fixed ids, so it can never be added twice). */
export const SERVICE_SEED: ServiceSeed[] = [
  {
    id: "svc-website",
    name: "Website development",
    group: "Development",
    sac: "998314",
    unit: "one-time",
  },
  {
    id: "svc-mobile-app",
    name: "Mobile app development (Android / iOS)",
    group: "Development",
    sac: "998314",
    unit: "one-time",
  },
  {
    id: "svc-custom-software",
    name: "Web app / custom software development",
    group: "Development",
    sac: "998314",
    unit: "one-time",
  },
  {
    id: "svc-uiux",
    name: "UI / UX design",
    group: "Design",
    sac: "998314",
    unit: "one-time",
  },
  {
    id: "svc-play-publish",
    name: "App publishing on MultiSarv Play Store account",
    group: "App stores",
    sac: "998319",
    unit: "one-time",
  },
  {
    id: "svc-appstore-publish",
    name: "App publishing on MultiSarv App Store account",
    group: "App stores",
    sac: "998319",
    unit: "one-time",
  },
  {
    id: "svc-store-updates",
    name: "Play Store / App Store listing & update management",
    group: "App stores",
    sac: "998319",
    unit: "month",
  },
  {
    id: "svc-hosting",
    name: "Web hosting",
    group: "Hosting & cloud",
    sac: "998315",
    unit: "year",
  },
  {
    id: "svc-cloud",
    name: "Cloud server setup & management",
    group: "Hosting & cloud",
    sac: "998316",
    unit: "month",
  },
  {
    id: "svc-domain",
    name: "Domain registration / renewal",
    group: "Domain & email",
    sac: "998319",
    unit: "year",
  },
  {
    id: "svc-email",
    name: "Business email setup",
    group: "Domain & email",
    sac: "998319",
    unit: "one-time",
  },
  {
    id: "svc-amc",
    name: "Annual maintenance (AMC)",
    group: "Support",
    sac: "998313",
    unit: "year",
  },
  {
    id: "svc-support",
    name: "Support & bug fixing",
    group: "Support",
    sac: "998313",
    unit: "hour",
  },
  {
    id: "svc-saas-month",
    name: "SaaS subscription (monthly)",
    group: "SaaS",
    sac: "998315",
    unit: "month",
  },
  {
    id: "svc-saas-year",
    name: "SaaS subscription (yearly)",
    group: "SaaS",
    sac: "998315",
    unit: "year",
  },
  {
    id: "svc-seo",
    name: "SEO & digital marketing",
    group: "Marketing",
    sac: "998361",
    unit: "month",
  },
  {
    id: "svc-consulting",
    name: "IT consulting",
    group: "Consulting",
    sac: "998313",
    unit: "hour",
  },
];

/** SAC / HSN: 4 to 8 digits, or empty. */
export const isSac = (s: string) => s === "" || /^\d{4,8}$/.test(s);
