import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { callCore } from "@/lib/firebase";

/** DEV-000223: the GitHub token Sarvi and the Core functions use. The token itself never comes back — only the last 4 characters. */
export interface GithubTokenTest {
  ok: boolean;
  login?: string | null;
  scopes?: string | null;
  expires?: string | null;
  error?: string | null;
  at?: number | null;
}

export interface GithubTokenStatus {
  hasToken: boolean;
  last4: string | null;
  account: string | null;
  version: string | null;
  setByName: string | null;
  setAt: number | null;
  scopesNote: string | null;
  lastTest: GithubTokenTest | null;
}

const KEY = ["githubToken"];

export const useGithubToken = (enabled: boolean) => useQuery({ queryKey: KEY, enabled, queryFn: () => callCore<GithubTokenStatus>("githubTokenStatus", {}) });

export function useSaveGithubToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { token: string; account: string; scopesNote: string }) => callCore<{ last4: string }>("githubTokenSet", v),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useTestGithubToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => callCore<GithubTokenTest>("githubTokenTest", {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
