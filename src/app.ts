import { createHmac, randomUUID } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { extname, join, normalize, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { createServer as createHttpServer, IncomingMessage, ServerResponse } from "node:http";
import { openDatabase, type DbClient, type Couple, type Link, type Collection } from "./db.js";

// ── Constants ─────────────────────────────────────────────────────────────

const PUBLIC_DIR = resolve("public");
const MAX_BODY_BYTES = 1_000_000;
const MIME_TYPES = new Map<string, string>([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
]);

// ── Public types ──────────────────────────────────────────────────────────

export interface PageMetadata {
  title: string;
  description: string;
  image: string;
  siteName: string;
  favicon: string;
}

export type MetadataFetcher = (url: string) => Promise<PageMetadata>;

export interface AppOptions {
  db?: DbClient;
  /** Pass a connection string directly (used in tests). */
  dbPath?: string;
  publicDir?: string;
  metadataFetcher?: MetadataFetcher;
  codeSecret?: string;
}

export type AppHandler = {
  (req: IncomingMessage, res: ServerResponse): Promise<void>;
  db: DbClient;
};

// ── App factory ───────────────────────────────────────────────────────────

export function createApp(options: AppOptions = {}): AppHandler {
  const db = options.db ?? openDatabase(options.dbPath);
  const publicDir = options.publicDir ? resolve(options.publicDir) : PUBLIC_DIR;
  const metadataFetcher = options.metadataFetcher ?? fetchPageMetadata;
  const codeSecret =
    options.codeSecret ?? process.env["CODE_HASH_SECRET"] ?? "local-development-secret";

  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const url = new URL(req.url ?? "/", `http://${req.headers["host"] ?? "localhost"}`);

      if (url.pathname.startsWith("/api/")) {
        await routeApi(req, res, url, { db, metadataFetcher, codeSecret });
        return;
      }

      await serveStatic(req, res, url, publicDir);
    } catch (error) {
      console.error(error);
      sendJson(res, 500, { error: "Something went wrong. Please try again." });
    }
  };

  (handler as AppHandler).db = db;
  return handler as AppHandler;
}

export function createServer(options: AppOptions = {}) {
  return createHttpServer(createApp(options));
}

// ── API router ────────────────────────────────────────────────────────────

interface RouteContext {
  db: DbClient;
  metadataFetcher: MetadataFetcher;
  codeSecret: string;
}

async function routeApi(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  ctx: RouteContext
): Promise<void> {
  // POST /api/session — open the shared shelf without creating a member.
  if (req.method === "POST" && url.pathname === "/api/session") {
    const body = await readJsonBody(req);
    const code = normalizeCode((body as Record<string, unknown> | null)?.["code"]);
    if (code.length < 4 || code.length > 80) {
      sendJson(res, 400, { error: "Shared code must be between 4 and 80 characters." });
      return;
    }
    const couple = await getOrCreateCouple(ctx.db, hashCode(code, ctx.codeSecret));
    if (!couple) { sendJson(res, 500, { error: "Couldn’t open that shelf." }); return; }
    sendJson(res, 200, { people: await listPeople(ctx.db, couple.id), ownerName: await getOwnerName(ctx.db, couple.id) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/people") {
    const auth = await authenticateCodeRequest(req, ctx.db, ctx.codeSecret);
    if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
    sendJson(res, 200, { people: await listPeople(ctx.db, auth.couple.id), ownerName: await getOwnerName(ctx.db, auth.couple.id) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/people") {
    const auth = await authenticateCodeRequest(req, ctx.db, ctx.codeSecret);
    if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const name = normalizeName(body?.["name"]);
    if (!name || name.length > 60) {
      sendJson(res, 400, { error: "Enter a name up to 60 characters long." });
      return;
    }

    const people = await listPeople(ctx.db, auth.couple.id);
    const nameKey = normalizedNameKey(name);
    const exact = people.find((person) => normalizedNameKey(person.name) === nameKey);
    if (exact) { sendJson(res, 200, { person: exact, existing: true, ownerName: await getOwnerName(ctx.db, auth.couple.id) }); return; }

    const similar = people.filter((person) => namesOneSlipApart(nameKey, normalizedNameKey(person.name)));
    if (similar.length && body?.["confirmSimilar"] !== true) {
      sendJson(res, 409, {
        error: "A similar name is already here.",
        similarPeople: similar.map(({ name: personName, linkCount }) => ({ name: personName, linkCount })),
      });
      return;
    }

    const person = await ctx.db.get<{ id: number; name: string }>(`
      INSERT INTO members (couple_id, name)
      VALUES ($1, $2)
      ON CONFLICT DO NOTHING
      RETURNING id, name
    `, [auth.couple.id, name]) ?? await ctx.db.get<{ id: number; name: string }>(
      "SELECT id, name FROM members WHERE couple_id = $1 AND name = $2 AND active",
      [auth.couple.id, name]
    );
    if (person) await ctx.db.query("UPDATE couples SET owner_name = $2 WHERE id = $1 AND owner_name IS NULL", [auth.couple.id, person.name]);
    sendJson(res, 201, { person, existing: false, ownerName: await getOwnerName(ctx.db, auth.couple.id) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/people/merge") {
    const auth = await authenticateOwnerRequest(req, ctx.db, ctx.codeSecret);
    if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const keepName = normalizeName(body?.["keepName"]);
    const sourceNames = [...new Set(Array.isArray(body?.["sourceNames"]) ? body["sourceNames"].map(normalizeName).filter(Boolean) : [])];
    if (!keepName || sourceNames.length === 0 || sourceNames.includes(keepName) || sourceNames.some((name) => name.length > 60)) {
      sendJson(res, 400, { error: "Choose a name to keep and at least one different name to merge." });
      return;
    }

    const result = await ctx.db.get<{ valid: boolean; merged: number }>(`
      WITH requested AS (
        SELECT DISTINCT unnest($2::text[]) AS name
      ), selected AS (
        SELECT m.name FROM members m
        WHERE m.couple_id = $1 AND m.active AND (m.name = $3 OR m.name IN (SELECT name FROM requested))
      ), valid AS (
        SELECT COUNT(*) = (SELECT COUNT(*) FROM requested) + 1 AS ok FROM selected
      ), moved AS (
        UPDATE links SET saver_name = $3
        WHERE couple_id = $1 AND saver_name IN (SELECT name FROM requested)
          AND (SELECT ok FROM valid)
        RETURNING id
      ), deleted AS (
        UPDATE members SET active = FALSE
        WHERE couple_id = $1 AND name IN (SELECT name FROM requested)
          AND (SELECT ok FROM valid)
        RETURNING name
      ), owner_changed AS (
        UPDATE couples SET owner_name = $3
        WHERE id = $1 AND owner_name IN (SELECT name FROM requested) AND (SELECT ok FROM valid)
        RETURNING id
      )
      SELECT (SELECT ok FROM valid) AS valid, (SELECT COUNT(*)::int FROM deleted) AS merged
    `, [auth.couple.id, sourceNames, keepName]);
    if (!result?.valid || result.merged !== sourceNames.length) {
      sendJson(res, 400, { error: "Those names changed. Refresh the people list and try again." });
      return;
    }
    sendJson(res, 200, { keepName, merged: result.merged, people: await listPeople(ctx.db, auth.couple.id), ownerName: await getOwnerName(ctx.db, auth.couple.id) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/people/rename") {
    const auth = await authenticateOwnerRequest(req, ctx.db, ctx.codeSecret);
    if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const oldName = normalizeName(body?.["oldName"]);
    const newName = normalizeName(body?.["newName"]);
    if (!oldName || !newName || newName.length > 60) { sendJson(res, 400, { error: "Enter a name up to 60 characters long." }); return; }
    const source = await ctx.db.get<{ id: number; name: string }>(
      "SELECT id, name FROM members WHERE couple_id = $1 AND name = $2 AND active",
      [auth.couple.id, oldName]
    );
    if (!source) { sendJson(res, 404, { error: "That person is no longer on the shelf." }); return; }
    const existing = (await listPeople(ctx.db, auth.couple.id)).find((person) => person.name !== oldName && normalizedNameKey(person.name) === normalizedNameKey(newName));
    if (existing) { sendJson(res, 409, { error: `${existing.name} is already on the shelf. Merge these names instead.` }); return; }
    if (oldName !== newName) {
      await ctx.db.query(`
        WITH moved_links AS (
          UPDATE links SET saver_name = $3 WHERE couple_id = $1 AND saver_name = $2 RETURNING id
        ), copied_favorites AS (
          INSERT INTO link_favorites (link_id, user_name)
          SELECT f.link_id, $3 FROM link_favorites f
          JOIN links l ON l.id = f.link_id AND l.couple_id = $1
          WHERE f.user_name = $2
          ON CONFLICT (link_id, user_name) DO NOTHING RETURNING link_id
        ), removed_old_favorites AS (
          DELETE FROM link_favorites WHERE user_name = $2
            AND link_id IN (SELECT id FROM links WHERE couple_id = $1) RETURNING link_id
        ), renamed_member AS (
          UPDATE members SET name = $3 WHERE id = $4 RETURNING id
        )
        UPDATE couples SET owner_name = $3 WHERE id = $1 AND owner_name = $2
      `, [auth.couple.id, oldName, newName, source.id]);
    }
    sendJson(res, 200, { oldName, newName, people: await listPeople(ctx.db, auth.couple.id), ownerName: await getOwnerName(ctx.db, auth.couple.id) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/people/remove") {
    const auth = await authenticateOwnerRequest(req, ctx.db, ctx.codeSecret);
    if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const name = normalizeName(body?.["name"]);
    const keepLinks = body?.["keepLinks"] !== false;
    if (!name || name === auth.name) { sendJson(res, 400, { error: "The shelf owner can’t remove themselves." }); return; }
    const person = await ctx.db.get<{ id: number; name: string; linkCount: number }>(`
      SELECT m.id, m.name, COUNT(l.id)::int AS "linkCount"
      FROM members m LEFT JOIN links l ON l.couple_id = m.couple_id AND l.saver_name = m.name
      WHERE m.couple_id = $1 AND m.name = $2 AND m.active
      GROUP BY m.id, m.name
    `, [auth.couple.id, name]);
    if (!person) { sendJson(res, 404, { error: "That person is no longer on the shelf." }); return; }

    if (keepLinks) {
      const token = randomUUID();
      const result = await ctx.db.get<{ token: string; linkCount: number }>(`
        WITH source_member AS (
          SELECT id FROM members WHERE couple_id = $1 AND name = $2 AND active
        ), affected_links AS (
          SELECT id FROM links WHERE couple_id = $1 AND saver_name = $2
        ), moved_links AS (
          UPDATE links SET saver_name = 'Former member'
          WHERE id IN (SELECT id FROM affected_links) AND EXISTS (SELECT 1 FROM source_member)
          RETURNING id
        ), removed_favorites AS (
          DELETE FROM link_favorites WHERE user_name = $2
            AND link_id IN (SELECT id FROM links WHERE couple_id = $1) RETURNING link_id
        ), removal_record AS (
          INSERT INTO member_removals (token, couple_id, member_id, member_name, link_ids, favorite_link_ids)
          SELECT $3, $1, (SELECT id FROM source_member), $2,
            COALESCE((SELECT array_agg(id) FROM moved_links), '{}'::int[]),
            COALESCE((SELECT array_agg(link_id) FROM removed_favorites), '{}'::int[])
          WHERE EXISTS (SELECT 1 FROM source_member)
          RETURNING token, link_ids
        ), inactive_member AS (
          UPDATE members SET active = FALSE WHERE id = (SELECT id FROM source_member) RETURNING id
        )
        SELECT token, cardinality(link_ids)::int AS "linkCount" FROM removal_record
      `, [auth.couple.id, name, token]);
      if (!result) { sendJson(res, 409, { error: "Couldn’t remove that person. Refresh and try again." }); return; }
      sendJson(res, 200, { name, keptLinks: result.linkCount, undoToken: result.token, people: await listPeople(ctx.db, auth.couple.id) });
      return;
    }

    const result = await ctx.db.get<{ deletedCount: number }>(`
      WITH deleted_links AS (
        DELETE FROM links WHERE couple_id = $1 AND saver_name = $2 RETURNING id
      ), deleted_favorites AS (
        DELETE FROM link_favorites WHERE user_name = $2
          AND link_id IN (SELECT id FROM links WHERE couple_id = $1) RETURNING link_id
      ), inactive_member AS (
        UPDATE members SET active = FALSE WHERE couple_id = $1 AND name = $2 AND active RETURNING id
      )
      SELECT COUNT(*)::int AS "deletedCount" FROM deleted_links
    `, [auth.couple.id, name]);
    sendJson(res, 200, { name, deletedLinks: result?.deletedCount ?? 0, people: await listPeople(ctx.db, auth.couple.id) });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/people/undo-remove") {
    const auth = await authenticateOwnerRequest(req, ctx.db, ctx.codeSecret);
    if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const token = typeof body?.["token"] === "string" ? body["token"] : "";
    const result = await ctx.db.get<{ memberName: string; linkCount: number }>(`
      WITH removal AS (
        SELECT * FROM member_removals WHERE token = $2 AND couple_id = $1
          AND created_at > NOW() - INTERVAL '10 minutes'
      ), restored_member AS (
        UPDATE members SET active = TRUE
        WHERE id = (SELECT member_id FROM removal)
          AND NOT EXISTS (SELECT 1 FROM members other WHERE other.couple_id = $1 AND other.active AND other.name = (SELECT member_name FROM removal))
        RETURNING id
      ), restored_links AS (
        UPDATE links SET saver_name = (SELECT member_name FROM removal)
        WHERE couple_id = $1 AND id = ANY((SELECT link_ids FROM removal))
          AND saver_name = 'Former member' AND EXISTS (SELECT 1 FROM restored_member)
        RETURNING id
      ), restored_favorites AS (
        INSERT INTO link_favorites (link_id, user_name)
        SELECT unnest(favorite_link_ids), member_name FROM removal
        WHERE EXISTS (SELECT 1 FROM restored_member)
        ON CONFLICT (link_id, user_name) DO NOTHING RETURNING link_id
      ), consumed AS (
        DELETE FROM member_removals WHERE token = $2 AND EXISTS (SELECT 1 FROM restored_member)
        RETURNING member_name
      )
      SELECT member_name AS "memberName", cardinality(link_ids)::int AS "linkCount" FROM removal
      WHERE EXISTS (SELECT 1 FROM consumed)
    `, [auth.couple.id, token]);
    if (!result) { sendJson(res, 409, { error: "Undo isn’t available anymore. The name may have been reused, or the 10-minute window ended." }); return; }
    sendJson(res, 200, { name: result.memberName, restoredLinks: result.linkCount, people: await listPeople(ctx.db, auth.couple.id) });
    return;
  }

  // All other routes require authentication
  const auth = await authenticateRequest(req, ctx.db, ctx.codeSecret);
  if (!auth.ok) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  if (url.pathname === "/api/collections" && req.method === "GET") {
    const collections = await ctx.db.all<Collection>(
      'SELECT c.id, c.name, c.position, COUNT(l.id)::int AS "linkCount" FROM collections c LEFT JOIN links l ON l.collection_id = c.id AND l.couple_id = c.couple_id WHERE c.couple_id = $1 GROUP BY c.id ORDER BY c.position, c.name',
      [auth.couple.id]
    );
    sendJson(res, 200, { collections });
    return;
  }

  if (url.pathname === "/api/collections" && req.method === "POST") {
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const name = normalizeName(body?.["name"]);
    if (!name || name.length > 40) { sendJson(res, 400, { error: "Collection names must be 1 to 40 characters." }); return; }
    const duplicate = await ctx.db.get<{ id: number }>(
      "SELECT id FROM collections WHERE couple_id = $1 AND LOWER(name) = LOWER($2)",
      [auth.couple.id, name]
    );
    if (duplicate) { sendJson(res, 409, { error: "That collection already exists." }); return; }
    const created = await ctx.db.get<{ id: number }>(
      "INSERT INTO collections (couple_id, name, position) SELECT $1, $2, COALESCE(MAX(position), -1) + 1 FROM collections WHERE couple_id = $1 RETURNING id",
      [auth.couple.id, name]
    );
    sendJson(res, 201, { collection: { id: created?.id, name, position: 0, linkCount: 0 } });
    return;
  }

  const collectionMatch = url.pathname.match(/^\/api\/collections\/(\d+)$/);
  if (collectionMatch && req.method === "PATCH") {
    const id = Number(collectionMatch[1]);
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const name = body?.["name"] === undefined ? undefined : normalizeName(body["name"]);
    const position = body?.["position"] === undefined ? undefined : Number(body["position"]);
    if (name !== undefined && (!name || name.length > 40)) { sendJson(res, 400, { error: "Collection names must be 1 to 40 characters." }); return; }
    if (position !== undefined && (!Number.isInteger(position) || position < 0 || position > 1000)) { sendJson(res, 400, { error: "Choose a valid collection order." }); return; }
    if (name !== undefined) {
      const duplicate = await ctx.db.get<{ id: number }>(
        "SELECT id FROM collections WHERE couple_id = $1 AND LOWER(name) = LOWER($2) AND id <> $3",
        [auth.couple.id, name, id]
      );
      if (duplicate) { sendJson(res, 409, { error: "That collection already exists." }); return; }
    }
    const changed = await ctx.db.get<{ id: number }>(
      "UPDATE collections SET name = COALESCE($3, name), position = COALESCE($4, position) WHERE id = $1 AND couple_id = $2 RETURNING id",
      [id, auth.couple.id, name ?? null, position ?? null]
    );
    if (!changed) { sendJson(res, 404, { error: "Collection not found." }); return; }
    sendJson(res, 200, { updated: true });
    return;
  }

  if (collectionMatch && req.method === "DELETE") {
    const id = Number(collectionMatch[1]);
    const collection = await ctx.db.get<{ id: number }>("SELECT id FROM collections WHERE id = $1 AND couple_id = $2", [id, auth.couple.id]);
    if (!collection) { sendJson(res, 404, { error: "Collection not found." }); return; }
    await ctx.db.query("UPDATE links SET collection_id = NULL WHERE couple_id = $1 AND collection_id = $2", [auth.couple.id, id]);
    await ctx.db.query("DELETE FROM collections WHERE id = $1 AND couple_id = $2", [id, auth.couple.id]);
    sendJson(res, 200, { deleted: true });
    return;
  }

  const seenMatch = url.pathname.match(/^\/api\/links\/(\d+)\/seen$/);
  if (seenMatch && req.method === "POST") {
    const linkId = Number(seenMatch[1]);
    const exists = await ctx.db.get<{ id: number }>("SELECT id FROM links WHERE id = $1 AND couple_id = $2", [linkId, auth.couple.id]);
    if (!exists) { sendJson(res, 404, { error: "Link not found." }); return; }
    await ctx.db.query("INSERT INTO link_seen (link_id, member_id) VALUES ($1, $2) ON CONFLICT (link_id, member_id) DO NOTHING", [linkId, auth.memberId]);
    sendJson(res, 200, { seen: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/preview-metadata") {
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const targetUrl = normalizeUrl(body?.["url"]);
    if (!targetUrl) { sendJson(res, 400, { error: "Enter a valid http or https URL." }); return; }
    let metadata = emptyPageMetadata();
    try { metadata = await ctx.metadataFetcher(targetUrl); } catch { /* Preview still shows its domain if a site blocks metadata. */ }
    sendJson(res, 200, { metadata });
    return;
  }

  // GET /api/links
  if (req.method === "GET" && url.pathname === "/api/links") {
    const rows = await ctx.db.all<Link>(`
      SELECT links.id, url, title, og_title AS "ogTitle", note, tags,
             EXISTS (
               SELECT 1 FROM link_favorites
               WHERE link_id = links.id AND user_name = $2
             ) AS "isFavorite",
             is_pinned AS "isPinned", is_archived AS "isArchived",
             collection_id AS "collectionId",
             (saver_name <> $2 AND saver_name <> 'Former member' AND NOT EXISTS (
               SELECT 1 FROM link_seen WHERE link_id = links.id AND member_id = $3
             )) AS "isUnseen",
             preview_image AS "previewImage", favicon_url AS "faviconUrl",
             description, site_name AS "siteName", metadata_fetched_at AS "metadataFetchedAt",
             saver_name AS "saverName",
             created_at AS "createdAt",
             updated_at AS "updatedAt"
      FROM links
      WHERE couple_id = $1
      ORDER BY is_pinned DESC, created_at DESC, id DESC
    `, [auth.couple.id, auth.name, auth.memberId]);
    sendJson(res, 200, { links: rows });
    return;
  }

  // POST /api/links
  if (req.method === "POST" && url.pathname === "/api/links") {
    const body = await readJsonBody(req);
    const parsed = validateLinkBody(body, { requireUrl: true });
    if (!parsed.ok) {
      sendJson(res, 400, { error: parsed.error });
      return;
    }
    if (parsed.collectionId !== undefined && parsed.collectionId !== null) {
      const collection = await ctx.db.get<{ id: number }>(
        "SELECT id FROM collections WHERE id = $1 AND couple_id = $2",
        [parsed.collectionId, auth.couple.id]
      );
      if (!collection) { sendJson(res, 400, { error: "Choose a collection on this shelf." }); return; }
    }

    const existingLinks = await ctx.db.all<{ id: number; url: string; title: string; saverName: string; createdAt: string }>(
      'SELECT id, url, title, saver_name AS "saverName", created_at AS "createdAt" FROM links WHERE couple_id = $1', [auth.couple.id]
    );
    const duplicate = existingLinks.find((link) => canonicalizeUrl(link.url) === canonicalizeUrl(parsed.url!));
    if (duplicate) {
      sendJson(res, 200, { duplicate: true, link: duplicate });
      return;
    }

    let metadata = emptyPageMetadata();
    try { metadata = await ctx.metadataFetcher(parsed.url!); } catch { /* Saving the URL still succeeds without metadata. */ }
    const title = parsed.title || metadata.title || parsed.url!;
    const row = await ctx.db.get<{ id: number }>(`
      INSERT INTO links (
        couple_id, url, title, og_title, note, saver_name, tags, preview_image, description,
        site_name, favicon_url, metadata_fetched_at, collection_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING id
    `, [
      auth.couple.id,
      parsed.url,
      title,
      normalizeText(metadata.title, 140) ?? "",
      parsed.note ?? "",
      auth.name,
      parsed.tags ?? [],
      normalizeUrl(metadata.image) ?? null,
      normalizeText(metadata.description, 400) ?? "",
      normalizeText(metadata.siteName, 100) ?? "",
      normalizeUrl(metadata.favicon) ?? null,
      Object.values(metadata).some(Boolean) ? new Date() : null,
      parsed.collectionId ?? null,
    ]);

    const link = await getLink(ctx.db, auth.couple.id, row!.id, auth.name);
    sendJson(res, 201, { link });
    return;
  }

  // GET /api/links/:id  or  PATCH /api/links/:id  or  DELETE /api/links/:id
  const favoriteMatch = url.pathname.match(/^\/api\/links\/(\d+)\/favorite$/);
  if (favoriteMatch && req.method === "POST") {
    const id = Number(favoriteMatch[1]);
    const existing = await getLink(ctx.db, auth.couple.id, id, auth.name);
    if (!existing) { sendJson(res, 404, { error: "Link not found." }); return; }

    // Vercel's Node adapter can omit the streamed body. Accept the same
    // explicit headers used by the link PATCH fallback, while keeping JSON
    // bodies supported for the local server and existing clients.
    const vercelQuery = (req as IncomingMessage & { query?: Record<string, unknown> }).query;
    const headerFavorite = req.headers["x-sharelink-favorite"];
    const headerAction = req.headers["x-sharelink-action"];
    const favoriteParam = headerAction === "favorite" &&
      (headerFavorite === "true" || headerFavorite === "false")
      ? headerFavorite
      : url.searchParams.get("favorite") ??
        (typeof vercelQuery?.["favorite"] === "string" ? vercelQuery["favorite"] : null);
    if (favoriteParam === "true" || favoriteParam === "false") {
      await setFavorite(ctx.db, id, auth.name, favoriteParam === "true");
      sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
      return;
    }

    const body = await readJsonBody(req) as Record<string, unknown> | null;
    if (typeof body?.["isFavorite"] !== "boolean") {
      sendJson(res, 400, { error: "Choose whether this link is a favorite." });
      return;
    }
    await setFavorite(ctx.db, id, auth.name, body["isFavorite"]);
    sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
    return;
  }

  const metadataMatch = url.pathname.match(/^\/api\/links\/(\d+)\/metadata$/);
  if (metadataMatch && req.method === "POST") {
    const id = Number(metadataMatch[1]);
    const existing = await getLink(ctx.db, auth.couple.id, id, auth.name);
    if (!existing) { sendJson(res, 404, { error: "Link not found." }); return; }
    // Cache both complete metadata and image-less attempts so hovering does
    // not fetch the same page repeatedly. Retry stale metadata once per day.
    const fetchedAt = Date.parse(existing.metadataFetchedAt ?? "");
    if (Number.isFinite(fetchedAt) && Date.now() - fetchedAt < 24 * 60 * 60 * 1000) {
      sendJson(res, 200, { link: existing });
      return;
    }

    let metadata = emptyPageMetadata();
    try { metadata = await ctx.metadataFetcher(existing.url); } catch { /* Keep the saved link usable without metadata. */ }
    await ctx.db.query(`
      UPDATE links
      SET og_title = COALESCE(NULLIF($1, ''), og_title),
          preview_image = COALESCE($2, preview_image),
          description = COALESCE(NULLIF($3, ''), description),
          site_name = COALESCE(NULLIF($4, ''), site_name),
          favicon_url = COALESCE($5, favicon_url), metadata_fetched_at = NOW()
      WHERE id = $6 AND couple_id = $7
    `, [
      normalizeText(metadata.title, 140) ?? "",
      normalizeUrl(metadata.image) ?? null,
      normalizeText(metadata.description, 400) ?? "",
      normalizeText(metadata.siteName, 100) ?? "",
      normalizeUrl(metadata.favicon) ?? null,
      id,
      auth.couple.id,
    ]);
    sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
    return;
  }

  const stateMatch = url.pathname.match(/^\/api\/links\/(\d+)\/state$/);
  if (stateMatch && req.method === "PATCH") {
    const id = Number(stateMatch[1]);
    const existing = await getLink(ctx.db, auth.couple.id, id, auth.name);
    if (!existing) { sendJson(res, 404, { error: "Link not found." }); return; }
    const body = await readJsonBody(req) as Record<string, unknown> | null;
    const hasCollection = Object.prototype.hasOwnProperty.call(body ?? {}, "collectionId");
    const hasPin = typeof body?.["isPinned"] === "boolean";
    const hasArchive = typeof body?.["isArchived"] === "boolean";
    if (!hasCollection && !hasPin && !hasArchive) { sendJson(res, 400, { error: "Choose a shelf change." }); return; }
    if (hasCollection && body?.["collectionId"] !== null &&
        (!Number.isInteger(body?.["collectionId"]) || Number(body?.["collectionId"]) < 1)) {
      sendJson(res, 400, { error: "Choose a valid collection." }); return;
    }
    if (hasCollection && body?.["collectionId"] !== null) {
      const collection = await ctx.db.get<{ id: number }>("SELECT id FROM collections WHERE id = $1 AND couple_id = $2", [body?.["collectionId"], auth.couple.id]);
      if (!collection) { sendJson(res, 400, { error: "Choose a collection on this shelf." }); return; }
    }
    await ctx.db.query("UPDATE links SET is_pinned = COALESCE($3, is_pinned), is_archived = COALESCE($4, is_archived), collection_id = CASE WHEN $5 THEN $6 ELSE collection_id END WHERE id = $1 AND couple_id = $2",
      [id, auth.couple.id, hasPin ? body?.["isPinned"] : null, hasArchive ? body?.["isArchived"] : null, hasCollection, hasCollection ? body?.["collectionId"] : null]);
    sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
    return;
  }
  const match = url.pathname.match(/^\/api\/links\/(\d+)$/);
  if (match) {
    const id = Number(match[1]);

    if (req.method === "GET") {
      const existing = await getLink(ctx.db, auth.couple.id, id, auth.name);
      if (!existing) { sendJson(res, 404, { error: "Link not found." }); return; }
      sendJson(res, 200, { link: existing });
      return;
    }

    if (req.method === "PATCH") {
      const existing = await getLink(ctx.db, auth.couple.id, id, auth.name);
      if (!existing) { sendJson(res, 404, { error: "Link not found." }); return; }

      // The Vercel adapter may not expose a streamed JSON body to this Node
      // handler. Accept the favorite value in the query string as well.
      const vercelQuery = (req as IncomingMessage & { query?: Record<string, unknown> }).query;
      const headerFavorite = req.headers["x-sharelink-favorite"];
      const favoriteParam =
        req.headers["x-sharelink-action"] === "favorite" &&
        (headerFavorite === "true" || headerFavorite === "false")
          ? headerFavorite
          : url.searchParams.get("favorite") ??
            (typeof vercelQuery?.["favorite"] === "string" ? vercelQuery["favorite"] : null);
      if (favoriteParam === "true" || favoriteParam === "false") {
        const isFavorite = favoriteParam === "true";
        await setFavorite(ctx.db, id, auth.name, isFavorite);
        sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
        return;
      }

      const body = await readJsonBody(req) as Record<string, unknown> | null;
      if (typeof body?.["isFavorite"] === "boolean") {
        await setFavorite(ctx.db, id, auth.name, body["isFavorite"]);
        sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
        return;
      }

      if (existing.saverName !== auth.name) {
        sendJson(res, 403, { error: "Only the partner who saved this link can edit it." });
        return;
      }

      const parsed = validateLinkBody(body, { requireUrl: false });
      if (!parsed.ok) { sendJson(res, 400, { error: parsed.error }); return; }

      const nextUrl   = parsed.url   ?? existing.url;
      const nextTitle = parsed.title ?? existing.title;
      const nextNote  = parsed.note  ?? existing.note;
      const nextTags  = parsed.tags  ?? existing.tags ?? [];
      await ctx.db.query(`
        UPDATE links
        SET url = $1, title = $2, note = $3, tags = $4,
            og_title = CASE WHEN url <> $1 THEN '' ELSE og_title END,
            preview_image = CASE WHEN url <> $1 THEN NULL ELSE preview_image END,
            description = CASE WHEN url <> $1 THEN '' ELSE description END,
            site_name = CASE WHEN url <> $1 THEN '' ELSE site_name END,
            favicon_url = CASE WHEN url <> $1 THEN NULL ELSE favicon_url END,
            metadata_fetched_at = CASE WHEN url <> $1 THEN NULL ELSE metadata_fetched_at END,
            updated_at = NOW()
        WHERE id = $5 AND couple_id = $6
      `, [nextUrl, nextTitle || nextUrl, nextNote, nextTags, id, auth.couple.id]);

      sendJson(res, 200, { link: await getLink(ctx.db, auth.couple.id, id, auth.name) });
      return;
    }

    if (req.method === "DELETE") {
      const existing = await getLink(ctx.db, auth.couple.id, id, auth.name);
      if (!existing) { sendJson(res, 404, { error: "Link not found." }); return; }
      if (existing.saverName !== auth.name) {
        sendJson(res, 403, { error: "Only the partner who saved this link can delete it." });
        return;
      }
      await ctx.db.query("DELETE FROM links WHERE id = $1 AND couple_id = $2", [id, auth.couple.id]);
      sendJson(res, 200, { deleted: true });
      return;
    }
  }

  sendJson(res, 404, { error: "Not found." });
}

// ── Validation ────────────────────────────────────────────────────────────

type AuthOk  = { ok: true;  name: string; code: string };
type AuthErr = { ok: false; error: string };
type AuthResult = AuthOk | AuthErr;

function validateAuthBody(body: unknown): AuthResult {
  const raw = body as Record<string, unknown> | null | undefined;
  const name = normalizeName(raw?.["name"]);
  const code = normalizeCode(raw?.["code"]);

  if (!name)                            return { ok: false, error: "Enter your name." };
  if (name.length > 60)                 return { ok: false, error: "Name must be 60 characters or fewer." };
  if (!code)                            return { ok: false, error: "Enter the shared code." };
  if (code.length < 4 || code.length > 80)
    return { ok: false, error: "Shared code must be between 4 and 80 characters." };

  return { ok: true, name, code };
}

type LinkBodyOk = {
  ok: true;
  url?: string | undefined;
  title?: string | undefined;
  note?: string | undefined;
  tags?: string[] | undefined;
  collectionId?: number | null | undefined;
};
type LinkBodyErr = { ok: false; error: string };
type LinkBodyResult = LinkBodyOk | LinkBodyErr;

function validateLinkBody(
  body: unknown,
  { requireUrl }: { requireUrl: boolean }
): LinkBodyResult {
  const raw = body as Record<string, unknown> | null | undefined;
  const url   = raw?.["url"]   === undefined ? undefined : normalizeUrl(raw["url"]);
  const title = raw?.["title"] === undefined ? undefined : normalizeText(raw["title"], 140);
  const note  = raw?.["note"]  === undefined ? undefined : normalizeText(raw["note"], 600);
  const tags  = raw?.["tags"]  === undefined ? undefined : normalizeTags(raw["tags"]);
  const collectionId = raw?.["collectionId"] === undefined ? undefined
    : raw["collectionId"] === null ? null
      : typeof raw["collectionId"] === "number" && Number.isInteger(raw["collectionId"]) && raw["collectionId"] > 0
        ? raw["collectionId"] : Number.NaN;

  if (requireUrl && !url)  return { ok: false, error: "Enter a valid http or https URL." };
  if (url === null)        return { ok: false, error: "Enter a valid http or https URL." };
  if (title === null)      return { ok: false, error: "Title must be 140 characters or fewer." };
  if (note === null)       return { ok: false, error: "Note must be 600 characters or fewer." };
  if (tags === null)       return { ok: false, error: "Use up to 10 tags, each 24 characters or fewer." };
  if (Number.isNaN(collectionId)) return { ok: false, error: "Choose a valid collection." };

  return {
    ok: true,
    url: url ?? undefined,
    title: title ?? undefined,
    note: note ?? undefined,
    tags: tags ?? undefined,
    collectionId,
  };
}

function normalizeTags(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 10) return null;
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== "string") return null;
    const tag = entry.trim().replace(/\s+/g, " ");
    if (!tag || tag.length > 24) return null;
    const key = tag.toLocaleLowerCase();
    if (!seen.has(key)) {
      tags.push(tag);
      seen.add(key);
    }
  }
  return tags;
}

// ── Auth ──────────────────────────────────────────────────────────────────

type RequestAuthOk  = { ok: true;  name: string; memberId: number; couple: Couple };
type RequestAuthErr = { ok: false; status: number; error: string };
type RequestAuthResult = RequestAuthOk | RequestAuthErr;

async function authenticateRequest(
  req: IncomingMessage,
  db: DbClient,
  codeSecret: string
): Promise<RequestAuthResult> {
  const raw = {
    name: req.headers["x-partner-name"],
    code: req.headers["x-couple-code"],
  };
  const auth = validateAuthBody(raw);
  if (!auth.ok) {
    return { ok: false, status: 401, error: "Enter your name and shared code again." };
  }

  const codeHash = hashCode(auth.code, codeSecret);
  const couple = await db.get<Couple>("SELECT id FROM couples WHERE code_hash = $1", [codeHash]);
  if (!couple) {
    return { ok: false, status: 401, error: "That shared code does not have a space yet." };
  }

  const person = await db.get<{ id: number; name: string }>(
    "SELECT id, name FROM members WHERE couple_id = $1 AND name = $2 AND active",
    [couple.id, auth.name]
  );
  if (!person) {
    return { ok: false, status: 401, error: "Choose an existing name or create a new one first." };
  }

  return { ok: true, name: person.name, memberId: person.id, couple };
}

async function authenticateOwnerRequest(
  req: IncomingMessage,
  db: DbClient,
  codeSecret: string
): Promise<RequestAuthResult> {
  const auth = await authenticateRequest(req, db, codeSecret);
  if (!auth.ok) return auth;
  const ownerName = await getOwnerName(db, auth.couple.id);
  if (ownerName !== auth.name) {
    return { ok: false, status: 403, error: "Only the shelf owner can manage people." };
  }
  return auth;
}

async function authenticateCodeRequest(
  req: IncomingMessage,
  db: DbClient,
  codeSecret: string
): Promise<{ ok: true; couple: Couple } | { ok: false; status: number; error: string }> {
  const code = normalizeCode(req.headers["x-couple-code"]);
  if (code.length < 4 || code.length > 80) {
    return { ok: false, status: 401, error: "Enter the shared code again." };
  }
  const couple = await db.get<Couple>("SELECT id FROM couples WHERE code_hash = $1", [hashCode(code, codeSecret)]);
  if (!couple) {
    return { ok: false, status: 401, error: "That shared code does not have a space yet." };
  }
  return { ok: true, couple };
}

async function listPeople(db: DbClient, coupleId: number): Promise<{ name: string; linkCount: number }[]> {
  return db.all<{ name: string; linkCount: number }>(`
    SELECT m.name, COUNT(l.id)::int AS "linkCount"
    FROM members m
    LEFT JOIN links l ON l.couple_id = m.couple_id AND l.saver_name = m.name
    WHERE m.couple_id = $1 AND m.active
    GROUP BY m.id, m.name
    ORDER BY m.name
  `, [coupleId]);
}

async function getOwnerName(db: DbClient, coupleId: number): Promise<string | null> {
  const result = await db.get<{ ownerName: string | null }>(
    'SELECT owner_name AS "ownerName" FROM couples WHERE id = $1',
    [coupleId]
  );
  return result?.ownerName ?? null;
}

async function getOrCreateCouple(db: DbClient, codeHash: string): Promise<Couple | undefined> {
  await db.query(
    "INSERT INTO couples (code_hash) VALUES ($1) ON CONFLICT (code_hash) DO NOTHING",
    [codeHash]
  );
  return db.get<Couple>("SELECT id FROM couples WHERE code_hash = $1", [codeHash]);
}

async function getLink(db: DbClient, coupleId: number, linkId: number, userName: string): Promise<Link | undefined> {
  return db.get<Link>(`
    SELECT id, url, title, og_title AS "ogTitle", note, tags,
           EXISTS (
             SELECT 1 FROM link_favorites
             WHERE link_id = links.id AND user_name = $3
           ) AS "isFavorite",
             is_pinned AS "isPinned", is_archived AS "isArchived", collection_id AS "collectionId", FALSE AS "isUnseen",
           preview_image AS "previewImage", favicon_url AS "faviconUrl",
           description, site_name AS "siteName", metadata_fetched_at AS "metadataFetchedAt",
           saver_name AS "saverName",
           created_at AS "createdAt",
           updated_at AS "updatedAt"
    FROM links
    WHERE id = $1 AND couple_id = $2
  `, [linkId, coupleId, userName]);
}

async function setFavorite(db: DbClient, linkId: number, userName: string, isFavorite: boolean): Promise<void> {
  if (isFavorite) {
    await db.query(
      "INSERT INTO link_favorites (link_id, user_name) VALUES ($1, $2) ON CONFLICT (link_id, user_name) DO NOTHING",
      [linkId, userName]
    );
  } else {
    await db.query(
      "DELETE FROM link_favorites WHERE link_id = $1 AND user_name = $2",
      [linkId, userName]
    );
  }
}

function canonicalizeUrl(value: string): string {
  try {
    const parsed = new URL(value);
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    for (const key of [...parsed.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ["fbclid", "gclid", "mc_cid", "mc_eid"].includes(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.searchParams.sort();
    parsed.pathname = parsed.pathname.replace(/\/+$/, "") || "/";
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return value.trim().toLowerCase();
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────

function hashCode(code: string, secret: string): string {
  return createHmac("sha256", secret).update(normalizeCode(code)).digest("hex");
}

function normalizeName(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

function normalizeCode(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizedNameKey(value: unknown): string {
  return normalizeName(value).normalize("NFKC").toLocaleLowerCase().replace(/\s+/gu, "");
}

function namesOneSlipApart(a: string, b: string): boolean {
  const left = [...a];
  const right = [...b];
  if (Math.min(left.length, right.length) < 4 || Math.abs(left.length - right.length) > 1 || a === b) return false;

  if (left.length === right.length) {
    const differences: number[] = [];
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) differences.push(i);
    if (differences.length === 1) return true;
    if (differences.length !== 2) return false;
    const first = differences[0]!;
    const second = differences[1]!;
    return second === first + 1 && left[first] === right[second] && left[second] === right[first];
  }

  const shorter = left.length < right.length ? left : right;
  const longer = left.length < right.length ? right : left;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) { i++; j++; }
    else if (!skipped) { skipped = true; j++; }
    else return false;
  }
  return true;
}

function normalizeText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text.length <= maxLength ? text : null;
}

function normalizeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:"].includes(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function emptyPageMetadata(): PageMetadata {
  return { title: "", description: "", image: "", siteName: "", favicon: "" };
}

async function fetchPageMetadata(url: string): Promise<PageMetadata> {
  const empty = emptyPageMetadata();
  try {
    let currentUrl = new URL(url);
    let response: SafeFetchResponse | undefined;
    for (let redirects = 0; redirects <= 4; redirects++) {
      response = await requestPublicPage(currentUrl);
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.location;
      if (!location || redirects === 4) return empty;
      currentUrl = new URL(location, currentUrl);
    }
    if (!response || response.status < 200 || response.status >= 300 ||
        !(response.headers["content-type"] ?? "").toLowerCase().includes("text/html")) return empty;
    const html = response.body.toString("utf8");
    const metaValues = new Map<string, string>();
    for (const tagMatch of html.matchAll(/<meta\b[^>]*>/gi)) {
      const tag = tagMatch[0];
      const key = readHtmlAttribute(tag, "property") || readHtmlAttribute(tag, "name");
      const value = readHtmlAttribute(tag, "content");
      if (key && value) metaValues.set(key.toLowerCase(), decodeHtml(value).trim());
    }
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const pageUrl = currentUrl.toString();
    const imageValue = metaValues.get("og:image") || metaValues.get("og:image:secure_url") ||
      metaValues.get("twitter:image") || metaValues.get("twitter:image:src") || "";
    const title = metaValues.get("og:title") || metaValues.get("twitter:title") ||
      (titleMatch ? decodeHtml(titleMatch[1]!).trim() : "");
    const description = metaValues.get("og:description") || metaValues.get("twitter:description") ||
      metaValues.get("description") || "";
    const iconTag = [...html.matchAll(/<link\b[^>]*>/gi)].find((match) => {
      const rel = readHtmlAttribute(match[0], "rel").toLowerCase().split(/\s+/);
      return rel.some((value) => value === "icon" || value === "shortcut");
    })?.[0];
    const faviconValue = iconTag ? readHtmlAttribute(iconTag, "href") : "";
    const siteName = metaValues.get("og:site_name") || (() => {
      try { return new URL(pageUrl).hostname.replace(/^www\./, ""); } catch { return ""; }
    })();
    return {
      title: decodeHtml(title).replace(/\s+/g, " ").slice(0, 140),
      description: decodeHtml(description).replace(/\s+/g, " ").slice(0, 400),
      image: resolveMetadataUrl(pageUrl, imageValue),
      siteName: decodeHtml(siteName).replace(/\s+/g, " ").slice(0, 100),
      favicon: resolveMetadataUrl(pageUrl, faviconValue || "/favicon.ico"),
    };
  } catch { return empty; }
}

interface SafeFetchResponse {
  status: number;
  headers: import("node:http").IncomingHttpHeaders;
  body: Buffer;
}

async function requestPublicPage(target: URL): Promise<SafeFetchResponse> {
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password ||
      (target.protocol === "http:" && target.port && target.port !== "80") ||
      (target.protocol === "https:" && target.port && target.port !== "443")) {
    throw new Error("Metadata requests only support public HTTP and HTTPS sites.");
  }
  const host = target.hostname.replace(/^\[|\]$/g, "");
  const resolved = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true, verbatim: true });
  if (!resolved.length || resolved.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Metadata requests cannot reach private or reserved network addresses.");
  }

  // Connect to the checked IP directly so DNS cannot change between
  // validation and the socket connection.
  const address = resolved[0]!;
  const client = target.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise<SafeFetchResponse>((resolve, reject) => {
    const request = client({
      protocol: target.protocol,
      hostname: address.address,
      family: address.family,
      port: target.port || (target.protocol === "https:" ? 443 : 80),
      path: target.pathname + target.search,
      method: "GET",
      servername: isIP(host) ? undefined : host,
      headers: {
        host: target.host,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        "user-agent": "ShareLink metadata preview",
      },
      timeout: 7000,
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > 512_000) {
          request.destroy(new Error("Metadata response is too large."));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body: Buffer.concat(chunks),
      }));
    });
    request.on("timeout", () => request.destroy(new Error("Metadata request timed out.")));
    request.on("error", reject);
    request.end();
  });
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split(".").map(Number);
    if (a === undefined || b === undefined || c === undefined) return false;
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b! >= 64 && b! <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b! >= 16 && b! <= 31) ||
      (a === 192 && (b === 0 || b === 168 || b === 2 || b === 88 && c === 99)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (family !== 6) return false;
  const normalized = address.toLowerCase();
  if (!/^[23]/.test(normalized)) return false; // Only globally routed IPv6 unicast is eligible.
  if (normalized.startsWith("3fff:") || normalized.startsWith("2001:0:") ||
      normalized.startsWith("2001:10:") || normalized.startsWith("2001:2:") ||
      normalized.startsWith("2001:db8:") || normalized.startsWith("2002:")) return false;
  return true;
}

function resolveMetadataUrl(base: string, value: string): string {
  try {
    const resolved = new URL(value, base);
    return ["http:", "https:"].includes(resolved.protocol) ? resolved.toString() : "";
  } catch {
    return "";
  }
}

function readHtmlAttribute(tag: string, name: string): string {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = tag.match(new RegExp(`\\b${escapedName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
}

function decodeHtml(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'");
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  // Vercel may expose an already parsed body on its IncomingMessage adapter.
  // Prefer it when present; otherwise read the raw stream for the local server.
  const parsedBody = (req as IncomingMessage & { body?: unknown }).body;
  if (parsedBody !== undefined) {
    if (typeof parsedBody === "string") {
      try { return JSON.parse(parsedBody) as unknown; } catch { return {}; }
    }
    return parsedBody;
  }

  let body = "";
  for await (const chunk of req) {
    body += chunk as string;
    if (body.length > MAX_BODY_BYTES) {
      const error = Object.assign(new Error("Request body is too large."), { status: 413 });
      throw error;
    }
  }
  if (!body) return {};
  try { return JSON.parse(body) as unknown; } catch { return {}; }
}

async function serveStatic(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  publicDir: string
): Promise<void> {
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { error: "Method not allowed." });
    return;
  }

  const requested = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = normalize(join(publicDir, decodeURIComponent(requested)));
  if (!filePath.startsWith(publicDir)) {
    sendJson(res, 403, { error: "Forbidden." });
    return;
  }

  try {
    const content = await readFile(filePath);
    res.writeHead(200, {
      "content-type": MIME_TYPES.get(extname(filePath)) ?? "application/octet-stream",
      "cache-control": "no-store",
    });
    if (req.method !== "HEAD") res.end(content);
    else res.end();
  } catch {
    const fallback = await readFile(join(publicDir, "index.html"));
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(fallback);
  }
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

// ── Vercel default export ─────────────────────────────────────────────────

let vercelApp: AppHandler | undefined;

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (!vercelApp) vercelApp = createApp();
  return vercelApp(req, res);
}
