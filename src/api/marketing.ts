import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc } from "firebase/firestore";
import { useEffect, useState } from "react";

import { toDate } from "@/context/session";
import { core } from "@/lib/firebase";

/**
 * Marketing (phase 1) — settings + post queue only.
 * Nothing here talks to Facebook / Instagram / LinkedIn / YouTube: there is no posting code yet,
 * so even with every switch ON nothing can be published. Real connect + posting arrive in phase 2.
 */

export const PLATFORMS = ["facebook", "instagram", "linkedin", "youtube", "x"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_LABEL: Record<Platform, string> = {
  facebook: "Facebook Page",
  instagram: "Instagram",
  linkedin: "LinkedIn Page",
  youtube: "YouTube",
  x: "X (Twitter)",
};

export interface MarketingSettings {
  /** Master Auto Post Start / Stop. Default OFF. */
  autoPost: boolean;
  /** Per-platform switch. Default OFF. */
  platforms: Record<Platform, boolean>;
  /** Hours between posts. Default 3. */
  intervalHours: number;
  /** A post goes out only after the owner approves it. Default ON. */
  requireApproval: boolean;
}

export const DEFAULT_MARKETING: MarketingSettings = {
  autoPost: false,
  platforms: { facebook: false, instagram: false, linkedin: false, youtube: false, x: false },
  intervalHours: 3,
  requireApproval: true,
};

export const INTERVAL_OPTIONS = [1, 2, 3, 4, 6, 8, 12, 24] as const;

const settingsRef = () => doc(core().db, "settings", "marketing");

export function useMarketingSettings(): MarketingSettings | null {
  const [s, setS] = useState<MarketingSettings | null>(null);
  useEffect(
    () =>
      onSnapshot(
        settingsRef(),
        (snap) => {
          const d = (snap.data() ?? {}) as Partial<MarketingSettings>;
          setS({
            autoPost: d.autoPost === true,
            platforms: { ...DEFAULT_MARKETING.platforms, ...(d.platforms ?? {}) },
            intervalHours: typeof d.intervalHours === "number" ? d.intervalHours : DEFAULT_MARKETING.intervalHours,
            requireApproval: d.requireApproval !== false,
          });
        },
        () => setS(DEFAULT_MARKETING),
      ),
    [],
  );
  return s;
}

export const saveMarketingSettings = (s: MarketingSettings, uid: string) =>
  setDoc(settingsRef(), { ...s, updatedBy: uid, updatedAt: serverTimestamp() });

// ── Posts ─────────────────────────────────────────────────────────────

/** draft → approved (owner OK) → posted | failed. The client can only write draft / approved. */
export type PostStatus = "draft" | "approved" | "posted" | "failed";
export type PostTopic = "company" | "technology" | "tips" | "internships";

/** Brand a post belongs to: "multisarv" (the company) or a project id. */
export const DEFAULT_BRAND = "multisarv";

export const TOPICS: PostTopic[] = ["company", "technology", "tips", "internships"];

export interface MarketingPost {
  id: string;
  platforms: Platform[];
  topic: PostTopic;
  brand: string;
  headline: string;
  text: string;
  status: PostStatus;
  scheduledAt: Date | null;
  postedAt: Date | null;
  failReason: string;
  createdAt: Date | null;
}

const postsCol = () => collection(core().db, "marketingPosts");

export function useMarketingPosts(): { posts: MarketingPost[] | null; error: unknown } {
  const [posts, setPosts] = useState<MarketingPost[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(
    () =>
      onSnapshot(
        query(postsCol(), orderBy("createdAt", "desc"), limit(300)),
        (snap) =>
          setPosts(
            snap.docs.map((d) => {
              const x = d.data();
              return {
                id: d.id,
                platforms: (x.platforms ?? []) as Platform[],
                topic: (x.topic ?? "company") as PostTopic,
                brand: String(x.brand ?? DEFAULT_BRAND),
                headline: String(x.headline ?? ""),
                text: String(x.text ?? ""),
                status: (x.status ?? "draft") as PostStatus,
                scheduledAt: toDate(x.scheduledAt),
                postedAt: toDate(x.postedAt),
                failReason: String(x.failReason ?? ""),
                createdAt: toDate(x.createdAt),
              };
            }),
          ),
        (e) => {
          setError(e);
          setPosts([]);
        },
      ),
    [],
  );
  return { posts, error };
}

export interface PostInput {
  platforms: Platform[];
  topic: PostTopic;
  brand: string;
  headline: string;
  text: string;
}

/** New posts always start as drafts — never approved automatically. */
export const createPost = (p: PostInput, uid: string) =>
  addDoc(postsCol(), { ...p, status: "draft", createdBy: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });

/** Editing a post sends it back to draft: the owner must approve the new wording again. */
export const updatePost = (id: string, p: PostInput) =>
  updateDoc(doc(postsCol(), id), { ...p, status: "draft", updatedAt: serverTimestamp() });

export const approvePost = (id: string, uid: string) =>
  updateDoc(doc(postsCol(), id), { status: "approved", approvedBy: uid, approvedAt: serverTimestamp(), updatedAt: serverTimestamp() });

export const unapprovePost = (id: string) => updateDoc(doc(postsCol(), id), { status: "draft", updatedAt: serverTimestamp() });

export const deletePost = (id: string) => deleteDoc(doc(postsCol(), id));

// ── Content rules ─────────────────────────────────────────────────────

/** Product names that must never appear in a post. */
const BANNED = ["noai", "societysarv", "evermind", "garage guru", "garageguru", "multisarv core"];

/**
 * Problems found in a draft (empty = clean). Rules: no product name, no phone number,
 * no invented numbers / clients. Founder names cannot be detected automatically,
 * so the owner still reviews every post before it can be approved.
 */
export function contentProblems(text: string): string[] {
  const out: string[] = [];
  const low = text.toLowerCase();
  const hit = BANNED.find((w) => low.includes(w));
  if (hit) out.push(`Mentions a product name ("${hit}")`);
  if (/\+?\d[\d\s\-()]{8,}\d/.test(text)) out.push("Contains a phone number");
  if (/\d+\s?(%|\+)|\b\d{2,}\s+(clients?|customers?|users?|projects?|companies)\b/i.test(text)) out.push("Contains a number or claim that needs a source");
  if (/\b(clients?|customers?)\s+(like|such as)\b/i.test(text)) out.push("Names or hints at clients");
  return out;
}
