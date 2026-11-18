import { afterEach, describe, expect, it, vi } from "vitest";

import { api, ApiError } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("api", () => {
  it("/api prefix lavto ani JSON parat deto", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await expect(api("/health")).resolves.toEqual({ status: "ok" });
    expect(fetch.mock.calls[0][0]).toBe("/api/health");
  });

  it("server cha error message ApiError madhe", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: "Nahi" }), { status: 404 })));
    await expect(api("/x")).rejects.toEqual(new ApiError(404, "Nahi"));
  });
});
