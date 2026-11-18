import { useQuery } from "@tanstack/react-query";

import { api } from "@/lib/api";

export function Home() {
  const health = useQuery({ queryKey: ["health"], queryFn: () => api<{ status: string }>("/health") });

  return (
    <section className="space-y-2">
      <h1 className="text-2xl font-semibold">Swagat</h1>
      <p className="text-slate-600">
        Backend:{" "}
        {health.isPending ? "tapasat ahe…" : health.isError ? "connect nahi" : <strong>{health.data.status}</strong>}
      </p>
    </section>
  );
}
