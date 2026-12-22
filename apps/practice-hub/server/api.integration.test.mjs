import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.HUB_DB = ":memory:"; // isolate before db.mjs is imported (transitively via index.mjs)
const UPLOADS = mkdtempSync(join(tmpdir(), "fph-uploads-"));
process.env.HUB_UPLOADS = UPLOADS; // don't write test images into the real server/uploads dir
let server, base;

beforeAll(async () => {
  const { createHubServer } = await import("./index.mjs");
  server = createHubServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => { rmSync(UPLOADS, { recursive: true, force: true }); return new Promise((r) => server.close(r)); });

const post = (path, body, headers = {}) =>
  fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const get = (path, headers = {}) => fetch(`${base}${path}`, { headers });

async function registered(username = "alice") {
  const r = await post("/api/register", { username, password: "secret1" });
  return (await r.json()).token;
}

describe("REST auth", () => {
  it("registers a user → 201 + token", async () => {
    const r = await post("/api/register", { username: "reg1", password: "secret1" });
    expect(r.status).toBe(201);
    expect((await r.json()).token).toBeTruthy();
  });

  it("rejects a duplicate username → 409", async () => {
    await post("/api/register", { username: "dupe", password: "secret1" });
    const r = await post("/api/register", { username: "dupe", password: "secret1" });
    expect(r.status).toBe(409);
  });

  it("rejects a bad username / short password → 400", async () => {
    expect((await post("/api/register", { username: "x", password: "secret1" })).status).toBe(400);
    expect((await post("/api/register", { username: "okname", password: "123" })).status).toBe(400);
  });

  it("logs in with correct creds, rejects wrong ones", async () => {
    await post("/api/register", { username: "loginu", password: "secret1" });
    expect((await post("/api/login", { username: "loginu", password: "secret1" })).status).toBe(200);
    expect((await post("/api/login", { username: "loginu", password: "nope" })).status).toBe(401);
    expect((await post("/api/login", { username: "ghost", password: "secret1" })).status).toBe(401);
  });
});

describe("REST protected routes", () => {
  it("channels: 401 without token, 200 + seeded list with token", async () => {
    expect((await get("/api/channels")).status).toBe(401);
    const token = await registered("chanuser");
    const r = await get("/api/channels", { authorization: `Bearer ${token}` });
    expect(r.status).toBe(200);
    const names = (await r.json()).channels.map((c) => c.name).sort();
    expect(names).toEqual(["general", "random"]);
  });

  it("rejects a tampered token → 401 (middleware honours verifyToken)", async () => {
    const token = await registered("tampuser");
    const [h, p] = token.split(".");
    const forged = `${h}.${p}.deadbeef`;
    expect((await get("/api/me", { authorization: `Bearer ${forged}` })).status).toBe(401);
  });

  it("message history paginates and 404s an unknown channel", async () => {
    const token = await registered("histuser");
    const auth = { authorization: `Bearer ${token}` };
    expect((await get("/api/channels/nope/messages", auth)).status).toBe(404);
    const ch = (await (await get("/api/channels", auth)).json()).channels[0];
    const r = await get(`/api/channels/${ch.id}/messages?limit=5`, auth);
    expect(r.status).toBe(200);
    expect(Array.isArray((await r.json()).messages)).toBe(true);
  });
});

describe("image upload + serve", () => {
  // 1x1 transparent PNG
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

  it("requires auth", async () => {
    const r = await fetch(`${base}/api/upload`, { method: "POST", headers: { "content-type": "image/png" }, body: PNG });
    expect(r.status).toBe(401);
  });

  it("rejects a non-image content-type", async () => {
    const token = await registered("uptype");
    const r = await fetch(`${base}/api/upload`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "text/plain" }, body: "hi" });
    expect(r.status).toBe(400);
  });

  it("uploads a PNG and serves it back with the right bytes", async () => {
    const token = await registered("upok");
    const up = await fetch(`${base}/api/upload`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "image/png" }, body: PNG });
    expect(up.status).toBe(201);
    const { url } = await up.json();
    expect(url).toMatch(/^\/uploads\/[a-f0-9-]+\.png$/);

    const get = await fetch(`${base}${url}`); // served without auth (referenced by <img>), unguessable uuid
    expect(get.status).toBe(200);
    expect(get.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await get.arrayBuffer()).length).toBe(PNG.length);
  });

  it("ice: STUN only by default, adds short-lived TURN creds when a secret is set", async () => {
    expect((await get("/api/ice")).status).toBe(401);
    const auth = { authorization: `Bearer ${await registered("iceuser")}` };
    const plain = (await (await get("/api/ice", auth)).json()).iceServers;
    expect(plain).toEqual([{ urls: "stun:stun.l.google.com:19302" }]);

    process.env.HUB_TURN_URL = "turn:turn.example:3478";
    process.env.HUB_TURN_SECRET = "s3cret";
    try {
      const turn = (await (await get("/api/ice", auth)).json()).iceServers[1];
      const { createHmac } = await import("node:crypto");
      expect(turn.urls).toEqual(["turn:turn.example:3478"]);
      expect(Number(turn.username.split(":")[0])).toBeGreaterThan(Date.now() / 1000);
      expect(turn.credential).toBe(createHmac("sha1", "s3cret").update(turn.username).digest("base64"));
    } finally {
      delete process.env.HUB_TURN_URL;
      delete process.env.HUB_TURN_SECRET;
    }
  });

  it("blocks path traversal on the serve route", async () => {
    const r = await fetch(`${base}/uploads/..%2f..%2fdb.mjs`);
    expect([400, 404]).toContain(r.status);
  });
});
