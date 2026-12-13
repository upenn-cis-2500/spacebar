/*
	Spacebar: A FOSS re-implementation and extension of the Discord.com backend.
	Copyright (C) 2023 Spacebar and Spacebar Contributors

	This program is free software: you can redistribute it and/or modify
	it under the terms of the GNU Affero General Public License as published
	by the Free Software Foundation, either version 3 of the License, or
	(at your option) any later version.

	This program is distributed in the hope that it will be useful,
	but WITHOUT ANY WARRANTY; without even the implied warranty of
	MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
	GNU Affero General Public License for more details.

	You should have received a copy of the GNU Affero General Public License
	along with this program.  If not, see <https://www.gnu.org/licenses/>.
*/

// Black-box regression tests for Discord-compatibility fixes: channel visibility
// (REST, READY and GUILD_CREATE), the GUILD_CREATE payload shape, and
// GET /guilds/:guild_id/members. They talk to a RUNNING server over HTTP and the gateway:
//   SPACEBAR_URL=http://localhost:3001 npm run test:api
// The file registers three users; see guild-channel-reorder.test.mjs about the registration cap.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import WebSocket from "ws";

const BASE = (process.env.SPACEBAR_URL || "http://localhost:3001").replace(/\/$/, "");
const API = `${BASE}/api/v9`;
const VIEW_CHANNEL = (1n << 10n).toString();
const CLIENT_STATE_V2 = 1 << 10;
const CHANNEL_OBFUSCATED = 1n << 17n;

async function api(method, path, token, body) {
    const res = await fetch(API + path, {
        method,
        headers: { ...(token ? { authorization: token } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
        json = text ? JSON.parse(text) : null;
    } catch {
        json = text;
    }
    return { status: res.status, body: json };
}

async function must(method, path, token, body) {
    const r = await api(method, path, token, body);
    if (r.status < 200 || r.status > 299) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
}

async function newUser(prefix) {
    const username = `${prefix}_${randomUUID().slice(0, 8)}`;
    const { token } = await must("POST", "/auth/register", null, {
        username,
        email: `${username}@protocol.test`,
        password: "protocol-Passw0rd!long",
        consent: true,
        date_of_birth: "2000-01-01",
    });
    return token;
}

/** Opens a gateway session and resolves once READY arrives; later dispatches collect in `events`. */
async function connect(token, capabilities = 0) {
    const { url: gateway } = await (await fetch(`${API}/gateway`)).json();
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`${gateway.replace(/\/$/, "")}/?v=10&encoding=json`, { headers: { "User-Agent": "spacebar-api-tests" } });
        const events = [];
        ws.on("error", reject);
        ws.on("message", (raw) => {
            const p = JSON.parse(raw.toString());
            if (p.op === 10) ws.send(JSON.stringify({ op: 2, d: { token, capabilities, intents: 0, properties: { os: "linux", browser: "api-tests", device: "" } } }));
            if (p.t) events.push(p);
            if (p.t === "READY") resolve({ ws, events, ready: p.d });
        });
    });
}

const settle = () => new Promise((r) => setTimeout(r, 1500));
const sockets = [];
let owner, member, outsider, guild, secret, general;

/** A guild whose owner adds a channel @everyone can't view, and a member who joined by invite. */
async function guildWithSecret(name) {
    const g = await must("POST", "/guilds", owner, { name });
    const s = await must("POST", `/guilds/${g.id}/channels`, owner, {
        name: "secret",
        type: 0,
        permission_overwrites: [{ id: g.id, type: 0, allow: "0", deny: VIEW_CHANNEL }],
    });
    const gen = (await must("GET", `/guilds/${g.id}/channels`, owner)).find((c) => c.type === 0 && c.id !== s.id);
    const invite = await must("POST", `/channels/${gen.id}/invites`, owner, {});
    return { g, s, gen, invite };
}

before(async () => {
    [owner, member, outsider] = await Promise.all([newUser("owner"), newUser("member"), newUser("outsider")]);
    let invite;
    ({ g: guild, s: secret, gen: general, invite } = await guildWithSecret("visibility"));
    await must("POST", `/invites/${invite.code}`, member, {});
});

after(() => sockets.forEach((s) => s.ws.close()));

test("GET /guilds/:id/channels refuses non-members", async () => {
    const r = await api("GET", `/guilds/${guild.id}/channels`, outsider);
    assert.equal(r.status, 403);
});

test("GET /guilds/:id/channels omits channels the member can't view", async () => {
    const asMember = await must("GET", `/guilds/${guild.id}/channels`, member);
    assert.ok(asMember.some((c) => c.id === general.id));
    assert.ok(!asMember.some((c) => c.id === secret.id));
    const asOwner = await must("GET", `/guilds/${guild.id}/channels`, owner);
    assert.ok(
        asOwner.some((c) => c.id === secret.id),
        "the owner still sees every channel",
    );
});

test("READY omits channels the member can't view", async () => {
    const s = await connect(member);
    sockets.push(s);
    const g = s.ready.guilds.find((x) => x.id === guild.id);
    assert.ok(g.channels.some((c) => c.id === general.id));
    assert.ok(!g.channels.some((c) => c.id === secret.id));
});

test("GET /guilds/:id/members works without ?after and includes user", async () => {
    const r = await api("GET", `/guilds/${guild.id}/members?limit=10`, member);
    assert.equal(r.status, 200);
    assert.equal(r.body.length, 2);
    for (const m of r.body) assert.ok(m.user?.id, "every member has a user object");
    assert.equal((await api("GET", `/guilds/${guild.id}/members?after=abc`, member)).status, 400);
});

test("GUILD_CREATE on join: classic shape by default, v2 with CLIENT_STATE_V2, hidden channels omitted", async () => {
    const classic = await connect(member);
    const v2 = await connect(member, CLIENT_STATE_V2);
    sockets.push(classic, v2);
    const { g, s, gen, invite } = await guildWithSecret("join-later");
    await must("POST", `/invites/${invite.code}`, member, {});
    await settle();

    const c = classic.events.find((e) => e.t === "GUILD_CREATE" && e.d.id === g.id)?.d;
    assert.ok(c, "classic session received GUILD_CREATE");
    assert.equal(c.name, g.name);
    assert.equal(c.properties, undefined);
    assert.ok(Array.isArray(c.roles));
    assert.ok(!c.channels.some((x) => x.id === s.id));

    const n = v2.events.find((e) => e.t === "GUILD_CREATE" && e.d.id === g.id)?.d;
    assert.equal(n?.properties?.name, g.name);

    // Messages in the hidden channel must not reach the member in this session either.
    await must("POST", `/channels/${s.id}/messages`, owner, { content: "hidden message" });
    await must("POST", `/channels/${gen.id}/messages`, owner, { content: "public message" });
    await settle();
    const contents = classic.events.filter((e) => e.t === "MESSAGE_CREATE").map((e) => e.d.content);
    assert.ok(contents.includes("public message"));
    assert.ok(!contents.includes("hidden message"));
});

test("bots get hidden channels obfuscated, as on Discord", async () => {
    const app = await must("POST", "/applications", owner, { name: `bot-${randomUUID().slice(0, 6)}` });
    const bot = await must("POST", `/applications/${app.id}/bot`, owner, {});
    await must("POST", `/oauth2/authorize?client_id=${app.id}&scope=bot`, owner, { guild_id: guild.id, permissions: "0", authorize: true });
    const s = await connect(`Bot ${bot.token}`);
    sockets.push(s);
    await settle();
    const g = s.events.find((e) => e.t === "GUILD_CREATE" && e.d.id === guild.id)?.d;
    assert.equal(g?.name, guild.name, "classic GUILD_CREATE shape");
    const hidden = g.channels.find((c) => c.id === secret.id);
    assert.equal(hidden?.name, "___hidden___");
    assert.ok((BigInt(hidden.flags) & CHANNEL_OBFUSCATED) !== 0n);
    assert.equal(hidden.topic, null);
});

test("webhook messages: numeric author.public_flags, and an unreachable avatar_url doesn't fail the send", async () => {
    const hook = await must("POST", `/channels/${general.id}/webhooks`, owner, { name: "hook" });
    const url = `/webhooks/${hook.id}/${hook.token}?wait=true`;
    // The second message loads the webhook's user from the database, where public_flags is a bigint.
    for (const content of ["first", "second"]) {
        const msg = await must("POST", url, null, { content });
        assert.equal(typeof msg.author.public_flags, "number", `${content}: public_flags is a number`);
    }
    const msg = await must("POST", url, null, { content: "with avatar", avatar_url: "http://unreachable.invalid/avatar.png" });
    assert.equal(msg.content, "with avatar");
});
