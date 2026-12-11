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

// Black-box regression tests for PATCH /guilds/:guild_id/channels (channel reorder).
// They talk to a RUNNING server over HTTP: start one (npm start), then run
//   SPACEBAR_URL=http://localhost:3001 npm run test:api
// The file registers nine users, so on a fresh instance turn off the default
// registration cap (limits.absoluteRate.register, 25 per hour) or run it at most twice an hour.
//
// The route checks MANAGE_CHANNELS in the guild named in the URL, so every
// channel it touches must belong to that guild. These tests pin that down.

import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const API = `${(process.env.SPACEBAR_URL || "http://localhost:3001").replace(/\/$/, "")}/api/v9`;
const CATEGORY = 4;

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
        email: `${username}@reorder.test`,
        password: "reorder-Passw0rd!long",
        consent: true,
        date_of_birth: "2000-01-01",
    });
    return { token };
}

/** A guild owned by `owner` with a category and a text channel inside it. */
async function newGuild(owner) {
    const guild = await must("POST", "/guilds", owner.token, { name: `g-${randomUUID().slice(0, 6)}` });
    const category = await must("POST", `/guilds/${guild.id}/channels`, owner.token, { name: "cat", type: CATEGORY });
    const text = await must("POST", `/guilds/${guild.id}/channels`, owner.token, { name: "text", type: 0, parent_id: category.id });
    return { guild, category, text };
}

/** id -> { parent_id, position, permission_overwrites } for every channel in a guild, as its owner sees it. */
async function snapshot(owner, guildId) {
    const channels = await must("GET", `/guilds/${guildId}/channels`, owner.token);
    return Object.fromEntries(channels.map((c) => [c.id, { parent_id: c.parent_id ?? null, position: c.position, permission_overwrites: c.permission_overwrites }]));
}

test("a manager of guild A cannot reposition or reparent a channel of guild B", async () => {
    const attacker = await newUser("atk");
    const victim = await newUser("vic");
    const a = await newGuild(attacker);
    const b = await newGuild(victim);
    const beforeA = await snapshot(attacker, a.guild.id);
    const beforeB = await snapshot(victim, b.guild.id);

    // Detach B's channel from its category and move it, using A's URL (where the attacker has MANAGE_CHANNELS).
    const r = await api("PATCH", `/guilds/${a.guild.id}/channels`, attacker.token, [{ id: b.text.id, position: 0, parent_id: null }]);
    assert.equal(r.status, 400, `expected 400, got ${r.status} ${JSON.stringify(r.body)}`);

    assert.deepEqual(await snapshot(victim, b.guild.id), beforeB, "guild B's channels must be unchanged");
    assert.deepEqual(await snapshot(attacker, a.guild.id), beforeA, "guild A's channels must be unchanged");
});

test("a channel cannot be moved under, or lock permissions from, another guild's category", async () => {
    const attacker = await newUser("atk");
    const victim = await newUser("vic");
    const a = await newGuild(attacker);
    const b = await newGuild(victim);
    const beforeA = await snapshot(attacker, a.guild.id);
    const beforeB = await snapshot(victim, b.guild.id);

    const r = await api("PATCH", `/guilds/${a.guild.id}/channels`, attacker.token, [{ id: a.text.id, parent_id: b.category.id, lock_permissions: true }]);
    assert.equal(r.status, 400, `expected 400, got ${r.status} ${JSON.stringify(r.body)}`);

    assert.deepEqual(await snapshot(attacker, a.guild.id), beforeA, "guild A's channels must be unchanged");
    assert.deepEqual(await snapshot(victim, b.guild.id), beforeB, "guild B's channels must be unchanged");
});

test("a request mixing own and foreign channels is rejected as a whole", async () => {
    const attacker = await newUser("atk");
    const victim = await newUser("vic");
    const a = await newGuild(attacker);
    const b = await newGuild(victim);
    const beforeA = await snapshot(attacker, a.guild.id);
    const beforeB = await snapshot(victim, b.guild.id);

    const r = await api("PATCH", `/guilds/${a.guild.id}/channels`, attacker.token, [
        { id: a.text.id, parent_id: null },
        { id: b.text.id, parent_id: null },
    ]);
    assert.equal(r.status, 400, `expected 400, got ${r.status} ${JSON.stringify(r.body)}`);

    assert.deepEqual(await snapshot(attacker, a.guild.id), beforeA, "guild A's own channel must not be half-moved");
    assert.deepEqual(await snapshot(victim, b.guild.id), beforeB, "guild B's channels must be unchanged");
});

test("an unknown channel id is rejected with 404", async () => {
    const owner = await newUser("own");
    const a = await newGuild(owner);
    const r = await api("PATCH", `/guilds/${a.guild.id}/channels`, owner.token, [{ id: "1", position: 0 }]);
    assert.equal(r.status, 404, `expected 404, got ${r.status} ${JSON.stringify(r.body)}`);
});

test("a same-guild reparent still works", async () => {
    const owner = await newUser("own");
    const a = await newGuild(owner);
    await must("PATCH", `/guilds/${a.guild.id}/channels`, owner.token, [{ id: a.text.id, parent_id: null }]);
    assert.equal((await snapshot(owner, a.guild.id))[a.text.id].parent_id, null);
    await must("PATCH", `/guilds/${a.guild.id}/channels`, owner.token, [{ id: a.text.id, parent_id: a.category.id }]);
    assert.equal((await snapshot(owner, a.guild.id))[a.text.id].parent_id, a.category.id);
});
