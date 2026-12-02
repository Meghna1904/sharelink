import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createServer, isPublicAddress } from "../src/app.js";

describe("ShareLink API", () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createServer({
      dbPath: ":memory:",
      codeSecret: "test-secret",
      metadataFetcher: async () => ({ title: "", description: "", image: "", siteName: "", favicon: "" })
    });
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("opens the shelf with a PIN without creating a member, then lets people choose names", async () => {
    const shelf = await request("/api/session", {
      method: "POST",
      body: { code: "0101" },
      auth: false
    });
    assert.equal(shelf.status, 200);
    assert.deepEqual(shelf.body.people, []);

    const whiskey = await request("/api/people", {
      method: "POST",
      body: { name: "Whiskey" },
      auth: false,
      code: "0101"
    });
    const matilda = await request("/api/people", {
      method: "POST",
      body: { name: "Matilda" },
      auth: false,
      code: "0101"
    });

    assert.equal(whiskey.status, 201);
    assert.equal(matilda.status, 201);
    assert.equal(whiskey.body.person.name, "Whiskey");
    assert.equal(matilda.body.person.name, "Matilda");
  });

  it("adds and lists links for both partners in one couple", async () => {
    const created = await request("/api/links", {
      method: "POST",
      name: "Whiskey",
      code: "0101",
      body: {
        url: "https://example.com/thing",
        title: "A good thing",
        note: "Maybe for the kitchen."
      }
    });

    assert.equal(created.status, 201);
    assert.equal(created.body.link.saverName, "Whiskey");

    const listed = await request("/api/links", {
      name: "Matilda",
      code: "0101"
    });

    assert.equal(listed.status, 200);
    assert.equal(listed.body.links.length, 1);
    assert.equal(listed.body.links[0].title, "A good thing");
    assert.equal(listed.body.links[0].note, "Maybe for the kitchen.");
  });

  it("fetches a single link detail by ID", async () => {
    const created = await request("/api/links", {
      method: "POST",
      name: "Whiskey",
      code: "0101",
      body: {
        url: "https://example.com/detail-test",
        title: "Detail Item",
        note: "Note for detail test"
      }
    });
    assert.equal(created.status, 201);
    const id = created.body.link.id;

    const fetched = await request(`/api/links/${id}`, {
      name: "Matilda",
      code: "0101"
    });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.link.title, "Detail Item");
    assert.equal(fetched.body.link.note, "Note for detail test");
  });

  it("edits and deletes only the link saved by the current partner", async () => {
    const created = await request("/api/links", {
      method: "POST",
      name: "Matilda",
      code: "0101",
      body: {
        url: "https://example.com/book",
        title: "Book",
        note: ""
      }
    });
    const id = created.body.link.id;

    const denied = await request(`/api/links/${id}`, {
      method: "PATCH",
      name: "Whiskey",
      code: "0101",
      body: { title: "Different book" }
    });
    assert.equal(denied.status, 403);

    const edited = await request(`/api/links/${id}`, {
      method: "PATCH",
      name: "Matilda",
      code: "0101",
      body: { title: "Gift book", note: "Hardcover" }
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.link.title, "Gift book");
    assert.equal(edited.body.link.note, "Hardcover");

    const deleted = await request(`/api/links/${id}`, {
      method: "DELETE",
      name: "Matilda",
      code: "0101"
    });
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.deleted, true);

    const listed = await request("/api/links", {
      name: "Matilda",
      code: "0101"
    });
    assert.equal(listed.body.links.some((link) => link.id === id), false);
  });

  it("rejects malformed URLs", async () => {
    const response = await request("/api/links", {
      method: "POST",
      name: "Whiskey",
      code: "0101",
      body: { url: "not-a-url" }
    });

    assert.equal(response.status, 400);
    assert.match(response.body.error, /valid http or https URL/);
  });

  it("warns about duplicate URLs and supports collections, pinning, archiving, and unseen links", async () => {
    const collection = await request("/api/collections", {
      method: "POST", name: "Whiskey", code: "0101", body: { name: "Recipes" }
    });
    assert.equal(collection.status, 201);

    const created = await request("/api/links", {
      method: "POST", name: "Whiskey", code: "0101",
      body: { url: "https://example.com/shared-feature", title: "Shared feature", collectionId: collection.body.collection.id }
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.link.collectionId, collection.body.collection.id);

    const duplicate = await request("/api/links", {
      method: "POST", name: "Whiskey", code: "0101",
      body: { url: "https://example.com/shared-feature/", title: "Duplicate" }
    });
    assert.equal(duplicate.status, 200);
    assert.equal(duplicate.body.duplicate, true);

    const unseen = await request("/api/links", { name: "Matilda", code: "0101" });
    assert.equal(unseen.body.links.find((link) => link.id === created.body.link.id).isUnseen, true);

    const pinned = await request(`/api/links/${created.body.link.id}/state`, {
      method: "PATCH", name: "Matilda", code: "0101", body: { isPinned: true }
    });
    assert.equal(pinned.body.link.isPinned, true);
    const archived = await request(`/api/links/${created.body.link.id}/state`, {
      method: "PATCH", name: "Matilda", code: "0101", body: { isArchived: true }
    });
    assert.equal(archived.body.link.isArchived, true);

    const seen = await request(`/api/links/${created.body.link.id}/seen`, {
      method: "POST", name: "Matilda", code: "0101"
    });
    assert.equal(seen.body.seen, true);
    const afterSeen = await request("/api/links", { name: "Matilda", code: "0101" });
    assert.equal(afterSeen.body.links.find((link) => link.id === created.body.link.id).isUnseen, false);
  });

  async function request(path, options = {}) {
    const headers = { "content-type": "application/json" };
    if (options.auth !== false) {
      headers["x-partner-name"] = options.name ?? "Whiskey";
      headers["x-couple-code"] = options.code ?? "0101";
    } else if (options.code) {
      headers["x-couple-code"] = options.code;
    }

    const response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    return {
      status: response.status,
      body: await response.json()
    };
  }
});

describe("metadata destination filtering", () => {
  it("allows public addresses and blocks private or reserved ranges", () => {
    for (const address of ["10.1.2.3", "127.0.0.1", "169.254.10.20", "192.0.2.1", "198.51.100.2", "203.0.113.3", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1"]) {
      assert.equal(isPublicAddress(address), false, `${address} should be blocked`);
    }
    for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) {
      assert.equal(isPublicAddress(address), true, `${address} should be allowed`);
    }
  });
});
