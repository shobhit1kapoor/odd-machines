import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createWorkshopHandler, type RoomStore} from '../server/workshop';
import {ALL_LEVELS, getLevelById} from '../levels';
import {buildBlueprintExport} from '../blueprintIO';
import type {GiftRoom} from '../giftWorkshopTypes';

const origin = 'https://odd-machines.test';
function setup() {
  const rows = new Map<string, {data: GiftRoom; etag: string}>();
  let revision = 0;
  const store: RoomStore = {
    async read(key) {await Promise.resolve(); return structuredClone(rows.get(key) ?? null);},
    async write(key, data, condition) {
      await Promise.resolve();
      const current = rows.get(key);
      if ((condition.onlyIfNew && current) || (condition.onlyIfMatch && current?.etag !== condition.onlyIfMatch)) return {modified: false};
      rows.set(key, {data: structuredClone(data), etag: String(++revision)});
      return {modified: true};
    },
  };
  const handler = createWorkshopHandler(() => store);
  const request = (path: string, init?: RequestInit) => handler(new Request(origin + '/api/workshop' + path, init), {ip: 'test'});
  const create = async () => {const response = await request('/rooms', {method: 'POST'}); assert.equal(response.status, 201); return await response.json() as GiftRoom;};
  const blueprint = (level = 1) => buildBlueprintExport(level, getLevelById(level).starterBlueprint);
  const gift = (code: string, bp = blueprint(), id = randomUUID()) => request(`/rooms/${code}/gifts`, {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': id, Origin: origin}, body: JSON.stringify({blueprint: bp})});
  return {rows, store, handler, request, create, gift, blueprint};
}

test('health identifies Netlify Server; rooms have unguessable codes and durable storage', async () => {
  const s = setup();
  assert.equal((await (await s.request('/health')).json()).primitive, 'Netlify Server');
  const room = await s.create();
  assert.match(room.code, /^[A-Za-z0-9_-]{16}$/);
  assert.equal(room.gifts.length, 0);
  assert.equal((await s.request('/rooms/bad')).status, 404);
  assert.equal((await s.request('/rooms/AAAAAAAAAAAAAAAA')).status, 404);
  assert.deepEqual(await (await s.request('/rooms/' + room.code)).json(), room);
  const restarted = createWorkshopHandler(() => s.store);
  assert.deepEqual(await (await restarted(new Request(origin + '/api/workshop/rooms/' + room.code))).json(), room);
});

test('all 23 existing course starters can be gifted without altering their blueprint', async () => {
  for (const level of ALL_LEVELS) {
    const s = setup(), room = await s.create();
    const original = s.blueprint(level.id);
    const response = await s.gift(room.code, original);
    assert.equal(response.status, 201, level.name + ': ' + await response.clone().text());
    const posted = await response.json();
    assert.deepEqual(posted.gifts[0].blueprint, original);
    assert.equal(posted.gifts[0].courseName, level.name);
  }
});

test('rejects malformed, excessive, cross-origin and invalid game data', async () => {
  const s = setup(), room = await s.create();
  const invalid = s.blueprint(); invalid.parts[0].rotation = 17 as never;
  assert.equal((await s.gift(room.code, invalid)).status, 422);
  assert.equal((await s.gift(room.code, {...s.blueprint(), level: -1})).status, 422);
  assert.equal((await s.gift(room.code, {...s.blueprint(), parts: []})).status, 422);
  assert.equal((await s.gift(room.code, {...s.blueprint(), parts: Array(251).fill(s.blueprint().parts[0])})).status, 422);
  const path = `/rooms/${room.code}/gifts`;
  assert.equal((await s.request(path, {method: 'POST', headers: {'Idempotency-Key': randomUUID(), 'Content-Type': 'application/json'}, body: '{'})).status, 400);
  assert.equal((await s.request(path, {method: 'POST', headers: {'Idempotency-Key': randomUUID(), 'Content-Type': 'application/json'}, body: ' '.repeat(65537)})).status, 413);
  assert.equal((await s.request(path, {method: 'POST', headers: {'Idempotency-Key': randomUUID()}, body: 'x'})).status, 415);
  assert.equal((await s.request('/rooms', {method: 'POST', headers: {Origin: 'https://other.test'}})).status, 403);
  assert.equal((await s.request('/rooms', {method: 'POST', headers: {'Sec-Fetch-Site': 'cross-site'}})).status, 403);
  assert.equal((await s.request('/rooms/' + room.code, {method: 'DELETE'})).status, 405);
  assert.equal((await s.request(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: '{}'})).status, 400);
});

test('idempotent retries do not duplicate a gift; reused IDs cannot change a gift', async () => {
  const s = setup(), room = await s.create(), id = randomUUID();
  assert.equal((await s.gift(room.code, s.blueprint(), id)).status, 201);
  const repeated = await s.gift(room.code, s.blueprint(), id);
  assert.equal(repeated.status, 200);
  assert.equal((await repeated.json()).gifts.length, 1);
  assert.equal((await s.gift(room.code, s.blueprint(2), id)).status, 409);
});

test('conditional writes retain simultaneous gifts and independent rooms stay isolated', async () => {
  const s = setup(), room = await s.create(), other = await s.create();
  const responses = await Promise.all(Array.from({length: 5}, () => s.gift(room.code)));
  assert.ok(responses.every(r => r.status === 201));
  const result = await (await s.request('/rooms/' + room.code)).json();
  assert.equal(result.revision, 5); assert.equal(result.gifts.length, 5);
  assert.equal(new Set(result.gifts.map((g: {id: string}) => g.id)).size, 5);
  assert.equal((await (await s.request('/rooms/' + other.code)).json()).gifts.length, 0);
});

test('room capacity, expiry and creation rate limits are enforced', async () => {
  const s = setup(), room = await s.create();
  for (let i = 0; i < 20; i++) assert.equal((await s.gift(room.code)).status, 201);
  assert.equal((await s.gift(room.code)).status, 409);
  const row = s.rows.get('rooms/' + room.code)!; row.data.expiresAt = '2020-01-01T00:00:00Z';
  assert.equal((await s.request('/rooms/' + room.code)).status, 410);
  for (let i = 0; i < 7; i++) await s.create();
  assert.equal((await s.request('/rooms', {method: 'POST'})).status, 429);
});

test('two live subscribers receive committed gifts; cancellation and reconnect clean up', async () => {
  const s = setup(), room = await s.create();
  const a = await s.request(`/rooms/${room.code}/events`), b = await s.request(`/rooms/${room.code}/events`);
  assert.match(a.headers.get('Content-Type')!, /text\/event-stream/);
  assert.equal(a.headers.get('Cache-Control'), 'no-store');
  const ar = a.body!.getReader(), br = b.body!.getReader();
  assert.match(new TextDecoder().decode((await ar.read()).value), /event: room/);
  await br.read();
  await s.gift(room.code);
  for (const reader of [ar, br]) {
    let text = '';
    for (let i = 0; i < 3 && !text.includes('"revision":1'); i++) text += new TextDecoder().decode((await reader.read()).value);
    assert.match(text, /"revision":1/);
    await reader.cancel();
  }
  const reconnected = await s.request(`/rooms/${room.code}/events`);
  const reader = reconnected.body!.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /"revision":1/);
  await reader.cancel();
});

test('stream limit frees capacity after a subscriber disconnects', async () => {
  const s = setup(), room = await s.create(), responses = [];
  for (let i = 0; i < 20; i++) responses.push(await s.request(`/rooms/${room.code}/events`));
  assert.equal((await s.request(`/rooms/${room.code}/events`)).status, 429);
  await responses.pop()!.body!.cancel();
  const next = await s.request(`/rooms/${room.code}/events`); assert.equal(next.status, 200);
  await next.body!.cancel();
  for (const response of responses) await response.body!.cancel();
});

test('trusted public origins work behind a loopback proxy; cross-site requests remain rejected', async () => {
  const s = setup();
  const proxied = createWorkshopHandler(() => s.store, [origin]);
  const request = (from: string, site = 'same-origin') => new Request('http://127.0.0.1:45678/api/workshop/rooms', {method: 'POST', headers: {Origin: from, 'Sec-Fetch-Site': site}});
  assert.equal((await proxied(request(origin))).status, 201);
  assert.equal((await proxied(request('https://other.test'))).status, 403);
  assert.equal((await proxied(request(origin, 'cross-site'))).status, 403);
});

test('storage failures return a recoverable error without disclosing internal details', async () => {
  const broken = createWorkshopHandler(() => {throw new Error('private backend diagnostic');});
  const response = await broken(new Request(origin + '/api/workshop/rooms', {method: 'POST'}));
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.match(text, /local machine is safe/);
  assert.ok(!text.includes('private backend diagnostic'));
});
