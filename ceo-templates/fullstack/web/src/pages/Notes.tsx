import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { notesApi } from "@/lib/api";

/** Udaharan page — list + form + delete. Navin pages yach padhatine (react-query + `lib/api`). */
export function Notes() {
  const qc = useQueryClient();
  const notes = useQuery({ queryKey: ["notes"], queryFn: notesApi.list });
  const [title, setTitle] = useState("");
  const refresh = () => qc.invalidateQueries({ queryKey: ["notes"] });
  const create = useMutation({ mutationFn: notesApi.create, onSuccess: () => (setTitle(""), refresh()) });
  const remove = useMutation({ mutationFn: notesApi.remove, onSuccess: refresh });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim()) create.mutate({ title });
  };

  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">Notes</h1>
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Navin note"
          aria-label="Note title"
          className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2"
        />
        <button
          disabled={create.isPending}
          className="rounded-md bg-indigo-600 px-4 py-2 text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {create.isError && <p className="text-sm text-red-600">{create.error.message}</p>}
      {notes.isPending ? (
        <p className="text-slate-500">Load hot ahe…</p>
      ) : notes.isError ? (
        <p className="text-red-600">{notes.error.message}</p>
      ) : notes.data.length === 0 ? (
        <p className="text-slate-500">Ajun notes nahit.</p>
      ) : (
        <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
          {notes.data.map((n) => (
            <li key={n.id} className="flex items-center justify-between px-4 py-3">
              <span>{n.title}</span>
              <button onClick={() => remove.mutate(n.id)} className="text-sm text-slate-500 hover:text-red-600">
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
