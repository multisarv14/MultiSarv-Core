import type { ProjectDef } from "@/config/projects";
import { callCore } from "@/lib/firebase";

/**
 * Garage Guru data — core `garageAdmin.ts` callables (Admin SDK ne `multisarv-mobileapps` madhun).
 * Panel Garage Guru cha Firestore thet vachat nahi. Access core Module Access madhla menu.
 */

const ms = (v: number | null | undefined) => (typeof v === "number" ? new Date(v) : null);

const call = <T>(p: ProjectDef, name: string, data: Record<string, unknown> = {}) => callCore<T>(name, { projectId: p.id, ...data });

// ── Types ────────────────────────────────────────────────────────────

interface GarageWire {
  id: string;
  clientId: string;
  name: string;
  ownerUid: string;
  ownerName: string;
  phone: string;
  contactEmail: string;
  city: string;
  state: string;
  gstNumber: string;
  setupCompleted: boolean;
  active: boolean;
  createdAt: number | null;
  lastLoginAt?: number | null;
  users?: number;
}

export interface Garage extends Omit<GarageWire, "createdAt" | "lastLoginAt"> {
  createdAt: Date | null;
  lastLoginAt: Date | null;
}

const garage = (g: GarageWire): Garage => ({ ...g, createdAt: ms(g.createdAt), lastLoginAt: ms(g.lastLoginAt) });

interface UserWire {
  uid: string;
  name: string;
  phone: string;
  login: string;
  role: string;
  garageId: string;
  active: boolean;
  lastLoginAt: number | null;
  createdAt: number | null;
  garageName?: string;
  clientId?: string;
}

export interface GgUser extends Omit<UserWire, "createdAt" | "lastLoginAt"> {
  createdAt: Date | null;
  lastLoginAt: Date | null;
}

const user = (u: UserWire): GgUser => ({ ...u, createdAt: ms(u.createdAt), lastLoginAt: ms(u.lastLoginAt) });

/** `user_9876543210@garageguru.local` → `9876543210`; khari email tashich. */
export const loginLabel = (login: string) => login.replace(/^user_(\d+)@garageguru\.local$/, "$1");

// ── Dashboard ────────────────────────────────────────────────────────

export interface GgOverview {
  garages: number;
  active: number;
  inactive: number;
  setupDone: number;
  newToday: number;
  newMonth: number;
  users: number;
  jobsToday: number;
  jobsMonth: number;
  billedMonth: number;
  latest: Garage[];
}

export const getOverview = async (p: ProjectDef): Promise<GgOverview> => {
  const o = await call<Omit<GgOverview, "latest"> & { latest: GarageWire[] }>(p, "ggOverview");
  return { ...o, latest: o.latest.map(garage) };
};

// ── Garages ──────────────────────────────────────────────────────────

export const listGarages = async (p: ProjectDef) => (await call<GarageWire[]>(p, "ggGarages")).map(garage);

export interface GarageDetail {
  garage: Garage & { address: string; country: string; gstApplicable: boolean; invoicePrefix: string; currency: string };
  users: GgUser[];
  stats: { jobs: number; jobsMonth: number; open: number; billed: number; billedMonth: number; customers: number; alerts: number };
}

export const getGarage = async (p: ProjectDef, garageId: string): Promise<GarageDetail> => {
  const d = await call<{ garage: GarageDetail["garage"] & { createdAt: number | null }; users: UserWire[]; stats: GarageDetail["stats"] }>(p, "ggGarage", {
    garageId,
  });
  return { garage: { ...d.garage, createdAt: ms(d.garage.createdAt), lastLoginAt: null }, users: d.users.map(user), stats: d.stats };
};

export const setGarageActive = (p: ProjectDef, garageId: string, active: boolean) =>
  call<{ ok: boolean; users: number }>(p, "ggSetGarageActive", { garageId, active });

export const setContactEmail = (p: ProjectDef, garageId: string, email: string) => call<{ ok: boolean }>(p, "ggSetContactEmail", { garageId, email });

// ── Users ────────────────────────────────────────────────────────────

export const listUsers = async (p: ProjectDef) => (await call<UserWire[]>(p, "ggUsers")).map(user);

interface FoundGarage {
  id: string;
  name: string;
  clientId: string;
  active: boolean;
}

export type FindResult =
  | { found: false }
  | { found: true; user: GgUser; authDisabled: boolean; garage: FoundGarage | null; resetEmail: string };

/** Mobile number kinva login email — konacha, konte garage, reset mail kuthe jail. */
export const findLogin = async (p: ProjectDef, login: string): Promise<FindResult> => {
  const r = await call<{ found: boolean; user?: UserWire; authDisabled?: boolean; garage?: FoundGarage | null; resetEmail?: string }>(p, "ggFindLogin", {
    login,
  });
  if (!r.found || !r.user) return { found: false };
  return { found: true, user: user(r.user), authDisabled: !!r.authDisabled, garage: r.garage ?? null, resetEmail: r.resetEmail ?? "" };
};

/** Reset link garage chya email var — `email` = jithe gela (masked). */
export const sendReset = (p: ProjectDef, uid: string) => call<{ email: string }>(p, "ggSendReset", { uid });

export const setUserActive = (p: ProjectDef, uid: string, active: boolean) => call<{ ok: boolean }>(p, "ggSetUserActive", { uid, active });
