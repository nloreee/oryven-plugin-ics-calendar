const STORAGE_KEY = "subscriptions";
const MAX_SUBSCRIPTIONS = 100;
const PLUGIN_ID = "oryven-plugin-ics-calendar";

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeStoredList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((entry) => isRecord(entry) && typeof entry.apiKeyId === "string" && entry.apiKeyId.trim())
    .map((entry) => ({
      id: typeof entry.id === "string" && entry.id.trim() ? entry.id.trim() : entry.apiKeyId.trim(),
      apiKeyId: entry.apiKeyId.trim(),
      name:
        typeof entry.name === "string" && entry.name.trim()
          ? entry.name.trim().slice(0, 100)
          : "Oryven Releases",
      token: typeof entry.token === "string" ? entry.token.trim() : "",
      keyPrefix: typeof entry.keyPrefix === "string" ? entry.keyPrefix.trim().slice(0, 32) : "",
      createdAt:
        typeof entry.createdAt === "string" && entry.createdAt.trim()
          ? entry.createdAt.trim()
          : new Date().toISOString(),
    }));
}

function toPublicSummary(entry) {
  return {
    id: entry.id,
    apiKeyId: entry.apiKeyId,
    name: entry.name,
    keyPrefix: entry.keyPrefix,
    createdAt: entry.createdAt,
    hasUrl: Boolean(entry.token && entry.token.startsWith("ory_pat_")),
  };
}

export function buildFeedPath(token, calendarName) {
  const safeName = (calendarName || "Oryven Releases").trim() || "Oryven Releases";
  return `/api/v1/p/${PLUGIN_ID}/feed.ics?token=${encodeURIComponent(token)}&calName=${encodeURIComponent(safeName)}`;
}

/**
 * Oryven Plugin API handler for managing active ICS calendar subscriptions per user.
 *
 * Routes:
 * - GET    /calendars          -> list active stored calendar metadata (never exposes raw tokens)
 * - POST   /calendars          -> persist a newly created calendar subscription
 * - GET    /calendars/:id/url  -> retrieve private subscription feed path on demand
 * - DELETE /calendars/:id      -> remove a calendar subscription from plugin storage
 */
export async function handler(req, ctx) {
  const method = String(req?.method || "GET").toUpperCase();
  const path = String(req?.path || "/calendars");
  const noStoreHeaders = { "Cache-Control": "no-store" };

  if (method === "GET" && path === "/calendars") {
    const raw = await ctx.storage.get(STORAGE_KEY, "user");
    const items = normalizeStoredList(raw)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toPublicSummary);
    return {
      status: 200,
      headers: noStoreHeaders,
      body: { items },
    };
  }

  if (method === "POST" && path === "/calendars") {
    const body = isRecord(req?.body) ? req.body : {};
    const apiKeyId = typeof body.apiKeyId === "string" ? body.apiKeyId.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const keyPrefix =
      typeof body.keyPrefix === "string" && body.keyPrefix.trim()
        ? body.keyPrefix.trim().slice(0, 32)
        : token.slice(0, 16);
    const createdAt =
      typeof body.createdAt === "string" && body.createdAt.trim()
        ? body.createdAt.trim()
        : new Date().toISOString();

    if (!apiKeyId || apiKeyId.length > 128) {
      return {
        status: 400,
        headers: noStoreHeaders,
        body: { error: { code: "VALIDATION_ERROR", message: "Valid apiKeyId is required" } },
      };
    }
    if (!name) {
      return {
        status: 400,
        headers: noStoreHeaders,
        body: { error: { code: "VALIDATION_ERROR", message: "Calendar name is required" } },
      };
    }
    if (!token.startsWith("ory_pat_") || token.length > 256) {
      return {
        status: 400,
        headers: noStoreHeaders,
        body: { error: { code: "VALIDATION_ERROR", message: "Valid Personal API Key token is required" } },
      };
    }

    const current = normalizeStoredList(await ctx.storage.get(STORAGE_KEY, "user"));
    const nextEntry = {
      id: apiKeyId,
      apiKeyId,
      name,
      token,
      keyPrefix,
      createdAt,
    };
    const filtered = current.filter((item) => item.apiKeyId !== apiKeyId && item.id !== apiKeyId);
    const updated = [nextEntry, ...filtered].slice(0, MAX_SUBSCRIPTIONS);
    await ctx.storage.set(STORAGE_KEY, updated, "user");

    return {
      status: 201,
      headers: noStoreHeaders,
      body: { item: toPublicSummary(nextEntry) },
    };
  }

  if (method === "GET" && path.endsWith("/url")) {
    const id = typeof req?.params?.id === "string" ? req.params.id.trim() : "";
    if (!id) {
      return {
        status: 400,
        headers: noStoreHeaders,
        body: { error: { code: "VALIDATION_ERROR", message: "Calendar ID is required" } },
      };
    }
    const current = normalizeStoredList(await ctx.storage.get(STORAGE_KEY, "user"));
    const match = current.find((item) => item.id === id || item.apiKeyId === id);
    if (!match || !match.token) {
      return {
        status: 404,
        headers: noStoreHeaders,
        body: { error: { code: "NOT_FOUND", message: "Calendar subscription not found" } },
      };
    }
    return {
      status: 200,
      headers: noStoreHeaders,
      body: {
        id: match.id,
        apiKeyId: match.apiKeyId,
        name: match.name,
        feedPath: buildFeedPath(match.token, match.name),
      },
    };
  }

  if (method === "DELETE") {
    const id = typeof req?.params?.id === "string" ? req.params.id.trim() : "";
    if (!id) {
      return {
        status: 400,
        headers: noStoreHeaders,
        body: { error: { code: "VALIDATION_ERROR", message: "Calendar ID is required" } },
      };
    }
    const current = normalizeStoredList(await ctx.storage.get(STORAGE_KEY, "user"));
    const next = current.filter((item) => item.id !== id && item.apiKeyId !== id);
    const removed = next.length !== current.length;
    if (removed) {
      await ctx.storage.set(STORAGE_KEY, next, "user");
    }
    return {
      status: 200,
      headers: noStoreHeaders,
      body: { ok: true, removed },
    };
  }

  return {
    status: 405,
    headers: noStoreHeaders,
    body: { error: { code: "METHOD_NOT_ALLOWED", message: `Unsupported route ${method} ${path}` } },
  };
}

export default handler;
