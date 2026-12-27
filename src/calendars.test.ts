import { describe, expect, it } from "bun:test";
import { readFile } from "node:fs/promises";
import { buildFeedPath, handler as calendarsHandler } from "../server/calendars.js";

function createMemoryStorage() {
  const store = new Map<string, unknown>();
  return {
    async get(key: string, scope?: string) {
      return store.get(`${scope ?? "global"}:${key}`) ?? null;
    },
    async set(key: string, value: unknown, scope?: string) {
      store.set(`${scope ?? "global"}:${key}`, value);
    },
    async delete(key: string, scope?: string) {
      store.delete(`${scope ?? "global"}:${key}`);
    },
  };
}

describe("oryven-plugin-ics-calendar active calendars routes", () => {
  it("lists empty subscriptions initially and never exposes raw tokens in list responses", async () => {
    const storage = createMemoryStorage();
    const ctx = { storage };

    const emptyRes = await calendarsHandler({ method: "GET", path: "/calendars" }, ctx);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers?.["Cache-Control"]).toBe("no-store");
    expect(emptyRes.body).toEqual({ items: [] });

    const createRes = await calendarsHandler(
      {
        method: "POST",
        path: "/calendars",
        body: {
          apiKeyId: "key-1",
          name: "My Movies & Shows",
          token: "ory_pat_secret_token_123456",
          keyPrefix: "ory_pat_secret_t",
          createdAt: "2026-12-27T10:00:00.000Z",
        },
      },
      ctx,
    );
    expect(createRes.status).toBe(201);
    expect(createRes.body.item).toEqual({
      id: "key-1",
      apiKeyId: "key-1",
      name: "My Movies & Shows",
      keyPrefix: "ory_pat_secret_t",
      createdAt: "2026-12-27T10:00:00.000Z",
      hasUrl: true,
    });
    expect(JSON.stringify(createRes.body)).not.toContain("ory_pat_secret_token_123456");

    const listRes = await calendarsHandler({ method: "GET", path: "/calendars" }, ctx);
    expect(listRes.status).toBe(200);
    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items?.[0]?.name).toBe("My Movies & Shows");
    expect(listRes.body.items?.[0]?.hasUrl).toBe(true);
    expect(JSON.stringify(listRes.body)).not.toContain("ory_pat_secret_token_123456");
  });

  it("retrieves private feedPath on demand and supports deletion", async () => {
    const storage = createMemoryStorage();
    const ctx = { storage };

    await calendarsHandler(
      {
        method: "POST",
        path: "/calendars",
        body: {
          apiKeyId: "key-2",
          name: "Anime & TV",
          token: "ory_pat_anime_token_999",
          createdAt: "2026-12-27T11:00:00.000Z",
        },
      },
      ctx,
    );

    const urlRes = await calendarsHandler(
      { method: "GET", path: "/calendars/key-2/url", params: { id: "key-2" } },
      ctx,
    );
    expect(urlRes.status).toBe(200);
    expect(urlRes.headers?.["Cache-Control"]).toBe("no-store");
    expect(urlRes.body.feedPath).toBe(buildFeedPath("ory_pat_anime_token_999", "Anime & TV"));
    expect(urlRes.body.feedPath).toContain("token=ory_pat_anime_token_999");
    expect(urlRes.body.feedPath).toContain("calName=Anime%20%26%20TV");

    const missingRes = await calendarsHandler(
      { method: "GET", path: "/calendars/missing/url", params: { id: "missing" } },
      ctx,
    );
    expect(missingRes.status).toBe(404);

    const delRes = await calendarsHandler(
      { method: "DELETE", path: "/calendars/key-2", params: { id: "key-2" } },
      ctx,
    );
    expect(delRes.status).toBe(200);
    expect(delRes.body).toEqual({ ok: true, removed: true });

    const afterDel = await calendarsHandler({ method: "GET", path: "/calendars" }, ctx);
    expect(afterDel.body.items).toEqual([]);
  });

  it("validates POST /calendars payload strictly", async () => {
    const ctx = { storage: createMemoryStorage() };

    const missingKey = await calendarsHandler(
      { method: "POST", path: "/calendars", body: { name: "Test", token: "ory_pat_abc" } },
      ctx,
    );
    expect(missingKey.status).toBe(400);

    const badToken = await calendarsHandler(
      { method: "POST", path: "/calendars", body: { apiKeyId: "k1", name: "Test", token: "bad" } },
      ctx,
    );
    expect(badToken.status).toBe(400);

    const emptyName = await calendarsHandler(
      {
        method: "POST",
        path: "/calendars",
        body: { apiKeyId: "k1", name: "   ", token: "ory_pat_abc" },
      },
      ctx,
    );
    expect(emptyName.status).toBe(400);
  });

  it("manifest declares storage permissions and calendar management routes", async () => {
    const manifest = JSON.parse(await readFile("oryven-plugin.json", "utf8"));
    expect(manifest.permissions).toContain("storage.read");
    expect(manifest.permissions).toContain("storage.write");
    const routeIds = manifest.routes.map((r: { id: string }) => r.id);
    expect(routeIds).toContain("ics.feed");
    expect(routeIds).toContain("ics.calendars.list");
    expect(routeIds).toContain("ics.calendars.create");
    expect(routeIds).toContain("ics.calendars.url");
    expect(routeIds).toContain("ics.calendars.delete");
  });

  it("UI includes Active Calendars section without unsafe innerHTML", async () => {
    const html = await readFile("ui/index.html", "utf8");
    expect(html).toContain("Calendari attivi");
    expect(html).toContain("Active calendars");
    expect(html).toContain("Conferma revoca");
    expect(html).not.toContain("innerHTML");
  });
});
