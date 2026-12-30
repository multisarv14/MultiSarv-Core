/**
 * Sarvi page chat: read-only git data of each project's repo, read from GitHub just before Claude answers.
 *
 * Read only by construction: the one request function here sends GET to `/repos/…` and nothing else, and Claude has no
 * tools (claudeCode.ts), so a chat cannot commit, push or merge. The token never reaches the prompt. What could not be
 * read is written as "not available" with the reason, never as an empty list, so Sarvi does not fill the gap.
 */
import { githubHeaders } from "./githubToken.js";

export interface Repo {
  id: string;
  name: string;
  /** GitHub `owner/name`; empty = no repo recorded for the project. */
  github: string;
  /** Production branch; empty = the repo's default branch. */
  branch: string;
  /** Other ids the owner may call it by (ticket project id). */
  aliases?: string[];
}

export type Got = { ok: true; data: unknown } | { ok: false; why: string };
export type Get = (path: string, signal: AbortSignal) => Promise<Got>;

/** All reads of one answer together; the app gives the whole reply 70 s. */
const READ_MS = 10_000;

export const githubGet: Get = async (path, signal) => {
  let headers: Record<string, string>;
  try {
    headers = await githubHeaders();
  } catch {
    return { ok: false, why: "the GitHub token could not be read (Settings → Integrations → GitHub)" };
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${path}`, { method: "GET", headers, signal });
    if (res.ok) return { ok: true, data: await res.json() };
    if (res.status === 401) return { ok: false, why: "GitHub 401: the saved token is wrong or expired" };
    if (res.status === 403 || res.status === 429) return { ok: false, why: `GitHub ${res.status}: rate limit, or the token lacks read permission` };
    if (res.status === 404) return { ok: false, why: "GitHub 404: not found, or the token has no access to this repo" };
    return { ok: false, why: `GitHub answered ${res.status}` };
  } catch {
    return { ok: false, why: "GitHub did not answer in time" };
  }
};

/** Is this message about git / code work? English, and Marathi / Hindi words in Devanagari. */
const GIT =
  /\b(git|github|repo|repos|repository|branch|branches|commit|commits|committed|merge|merged|merging|conflict|conflicts|push|pushed|pull request|PRs?|claude ?code|code ?base|code changes?|what changed)\b|गिट|रेपो|ब्रँच|ब्रांच|कमिट|मर्ज|कॉन्फ्लिक्ट|क्लॉड कोड/i;
export const aboutGit = (text: string) => GIT.test(text);

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The projects a message names ("Garage Guru", "garageguru", "RealtySarv"). A name inside a longer match does not count. */
export function namedRepos(text: string, repos: Repo[]): Repo[] {
  const said = squash(text);
  const hits = repos.flatMap((repo) => {
    const names = [repo.id, repo.name, repo.github.split("/")[1] ?? "", ...(repo.aliases ?? [])].map(squash);
    const found = names.filter((n) => n.length >= 5 && said.includes(n)).sort((a, b) => b.length - a.length)[0];
    return found ? [{ repo, found }] : [];
  });
  // "MultiSarv Website" must not also pick "multisarv": drop a match that only occurs inside a longer one.
  return hits.filter((h) => !hits.some((o) => o.found.length > h.found.length && o.found.includes(h.found) && !said.replaceAll(o.found, " ").includes(h.found))).map((h) => h.repo);
}

type Obj = Record<string, any>;
const list = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
const ist = (iso: unknown) =>
  typeof iso === "string" ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "date not reported";
const encodePath = (ref: string) => ref.split("/").map(encodeURIComponent).join("/");

/** A commit made with Claude says so in its message (trailer) or author; anything else cannot be told apart. */
const CLAUDE = /co-authored-by:\s*claude|generated with \[?claude code|claude\.ai\/code/i;
const commitLine = (c: Obj) => {
  const message = String(c.commit?.message ?? "");
  const author = String(c.commit?.author?.name ?? c.author?.login ?? "unknown");
  const claude = CLAUDE.test(message) || /^claude$/i.test(author);
  return `  ${String(c.sha ?? "").slice(0, 7)} | ${ist(c.commit?.author?.date)} | ${author} | ${message.split("\n")[0].slice(0, 120)}${claude ? " [Claude mark]" : ""}`;
};
const files = (v: unknown, max: number) => {
  const all = list(v).map((f) => `${f.filename} (${f.status})`);
  return all.length > max ? `${all.slice(0, max).join(", ")} and ${all.length - max}${all.length >= 300 ? "+" : ""} more` : all.join(", ") || "none";
};

/** One section, or why it could not be read. */
const section = (title: string, got: Got, lines: (data: unknown) => string[]) => (got.ok ? [`${title}:`, ...lines(got.data)] : [`${title}: not available (${got.why}).`]);

/** `full` = one or two projects asked about; otherwise a short overview of many. */
async function readRepo(repo: Repo, full: boolean, get: Get, signal: AbortSignal): Promise<string> {
  const head = `REPO ${repo.name} (${repo.id})`;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo.github)) return `${head}: no GitHub repo is recorded for this project.`;
  const read = (path: string) => get(`${repo.github}${path}`, signal);
  let prod = repo.branch;
  if (!prod) {
    const info = await read("");
    if (!info.ok) return `${head}: not available (${info.why}).`;
    prod = String((info.data as Obj).default_branch ?? "main");
  }
  const none: Got = { ok: false, why: "not read" };
  const [branches, commits, open, activity, closed] = await Promise.all([
    read("/branches?per_page=100"),
    read(`/commits?sha=${encodeURIComponent(prod)}&per_page=${full ? 15 : 3}`),
    read("/pulls?state=open&per_page=30"),
    full ? read("/activity?per_page=50") : none,
    full ? read("/pulls?state=closed&sort=updated&direction=desc&per_page=10") : none,
  ]);
  if (![branches, commits, open].some((x) => x.ok)) return `${head}: not available (${(commits as { why: string }).why}).`;

  const out = [`${head} — ${repo.github}, production branch "${prod}"`];

  const names = branches.ok ? list(branches.data).map((b) => String(b.name)) : [];
  // Most recently pushed first, when GitHub's activity list could be read; else open pull requests and claude/ first.
  const pushed = activity.ok ? list(activity.data).map((a) => String(a.ref ?? "").replace("refs/heads/", "")) : [];
  const heads = open.ok ? list(open.data).map((p) => String(p.head?.ref ?? "")) : [];
  const others = [...new Set([...pushed, ...heads, ...names.filter((n) => n.startsWith("claude/")), ...names])].filter((n) => n !== prod && names.includes(n));
  out.push(
    ...section("BRANCHES", branches, () => {
      const shown = others.slice(0, full ? 40 : 10);
      return [`  ${names.length}${names.length === 100 ? "+" : ""} branches. Besides "${prod}": ${shown.join(", ") || "none"}${others.length > shown.length ? ` (${others.length - shown.length} more not listed)` : ""}`];
    }),
  );
  out.push(...section(`LATEST COMMITS on ${prod} (newest first, times IST)`, commits, (d) => list(d).map(commitLine)));

  const pulls = open.ok ? list(open.data) : [];
  const checked = await Promise.all(pulls.slice(0, full ? 8 : 3).map(async (p) => ({ p, got: await read(`/pulls/${p.number}`) })));
  out.push(
    ...section("OPEN PULL REQUESTS", open, () =>
      pulls.length
        ? [
            ...checked.map(({ p, got }) => {
              const m = got.ok ? (got.data as Obj).mergeable : undefined;
              const state = m === false ? "HAS MERGE CONFLICTS" : m === true ? "no merge conflicts" : "conflicts unknown (GitHub has not reported it)";
              return `  #${p.number} ${String(p.title ?? "").slice(0, 120)} | ${p.head?.ref} → ${p.base?.ref} | by ${p.user?.login ?? "unknown"} | updated ${ist(p.updated_at)} | ${state}`;
            }),
            ...(pulls.length > checked.length ? [`  ${pulls.length - checked.length} more open, conflicts not checked.`] : []),
          ]
        : ["  none open, so GitHub shows no pull request with a merge conflict."],
    ),
  );
  if (!full) return out.join("\n");

  if (activity.ok) {
    out.push("RECENT PUSHES (newest first):", ...list(activity.data).slice(0, 15).map((a) => `  ${ist(a.timestamp)} | ${String(a.ref ?? "").replace("refs/heads/", "")} | ${a.activity_type} | by ${a.actor?.login ?? "unknown"}`));
  } else out.push(`RECENT PUSHES: not available (${activity.why}).`);
  out.push(
    ...section("RECENTLY CLOSED PULL REQUESTS", closed, (d) =>
      list(d).map((p) => `  #${p.number} ${String(p.title ?? "").slice(0, 120)} | ${p.head?.ref} | ${p.merged_at ? `merged ${ist(p.merged_at)}` : "closed without merge"}`),
    ),
  );

  // What changed lately on production: the files between the 10th newest commit and the tip.
  const latest = commits.ok ? list(commits.data) : [];
  const base = latest[Math.min(10, latest.length - 1)]?.sha;
  if (latest.length > 1 && base) {
    const diff = await read(`/compare/${base}...${encodePath(prod)}`);
    out.push(...section(`FILES CHANGED on ${prod} since commit ${String(base).slice(0, 7)}`, diff, (d) => [`  ${files((d as Obj).files, 40)}`]));
  }

  // Up to 8 other branches, claude/ ones first: what each holds that production does not.
  const picked = [...new Set([...others.filter((n) => n.startsWith("claude/")).slice(0, 5), ...others])].slice(0, 8);
  const compared = await Promise.all(picked.map(async (name) => ({ name, got: await read(`/compare/${encodePath(prod)}...${encodePath(name)}`) })));
  for (const { name, got } of compared) {
    out.push(
      ...section(`BRANCH ${name} compared with ${prod}`, got, (d) => {
        const x = d as Obj;
        if (!x.ahead_by) return [`  nothing that is not already in ${prod}; ${x.behind_by ?? "?"} commits behind.`];
        return [`  ${x.ahead_by} commits not in ${prod}, ${x.behind_by} behind. Files: ${files(x.files, 12)}`, ...list(x.commits).slice(-6).reverse().map(commitLine)];
      }),
    );
  }
  if (others.length > picked.length) out.push(`${others.length - picked.length} other branches were not compared.`);
  return out.join("\n");
}

/**
 * The GIT block for Claude's DATA; "" when the chat is not about git. The project is the one named in the newest user
 * message that names one, else the selected one, else a short overview of all.
 */
export async function gitData(repos: Repo[], userTexts: string[], selected: string | null, get: Get = githubGet): Promise<string> {
  const recent = userTexts.slice(-3).reverse();
  if (!recent.some(aboutGit)) return "";
  const named = recent.map((t) => namedRepos(t, repos)).find((r) => r.length) ?? repos.filter((r) => r.id === selected);
  const asked = (named.length ? named : repos).slice(0, 15);
  if (!asked.length) return "GIT: no project repo is recorded, so no git data is available.";
  const full = asked.length <= 2;
  const signal = AbortSignal.timeout(READ_MS);
  const read = await Promise.all(asked.map((r) => readRepo(r, full, get, signal).catch(() => `REPO ${r.name} (${r.id}): could not be read just now.`)));
  return [
    `GIT (read from GitHub just now, read only; ${full ? "detail" : "short overview, ask about one project for detail"}).`,
    "Only what is pushed to GitHub is here: local or uncommitted work is not visible. Merge conflicts are known only for open pull requests.",
    ...read,
  ].join("\n\n");
}
