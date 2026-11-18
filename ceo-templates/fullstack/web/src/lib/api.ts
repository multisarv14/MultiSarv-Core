/** Sagle backend calls ithun. Default `/api` = same origin (Hosting rewrite / Vite proxy). */
const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, "") ?? "/api";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, body.error ?? "Request failed");
  return body as T;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

export const notesApi = {
  list: () => api<{ notes: Note[] }>("/notes").then((r) => r.notes),
  create: (input: { title: string; body?: string }) =>
    api<{ note: Note }>("/notes", { method: "POST", body: JSON.stringify(input) }).then((r) => r.note),
  remove: (id: string) => api<void>(`/notes/${id}`, { method: "DELETE" }),
};
