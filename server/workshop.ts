import {randomBytes, randomUUID} from 'node:crypto';
import {buildBlueprintExport, parseAndValidateBlueprintImport} from '../blueprintIO';
import {findLevelById} from '../levels';
import {MAX_GIFTS, ROOM_CODE, type GiftRoom} from '../giftWorkshopTypes';

export interface RoomStore {
  read(key: string): Promise<{data: GiftRoom; etag: string} | null>;
  write(key: string, room: GiftRoom, condition: {onlyIfNew?: boolean; onlyIfMatch?: string}): Promise<{modified: boolean}>;
}
class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const headers = {
  'Cache-Control': 'no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const json = (data: unknown, status = 200) => Response.json(data, {status, headers});

async function readBody(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new HttpError(415, 'Send a JSON machine blueprint.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, 'A machine blueprint is required.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 64 * 1024) {
        await reader.cancel();
        throw new HttpError(413, 'This gift is too large. Use a machine with fewer parts.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); }
  catch { throw new HttpError(400, 'The gift contains invalid JSON.'); }
}

export function createWorkshopHandler(storage: () => RoomStore, allowedOrigins: string[] = []) {
  const listeners = new Map<string, Set<(room: GiftRoom) => void>>();
  const buckets = new Map<string, {count: number; expires: number}>();
  let streams = 0;
  function limit(key: string, max: number) {
    const now = Date.now();
    for (const [k, value] of buckets) if (value.expires <= now) buckets.delete(k);
    if (!buckets.has(key) && buckets.size >= 2048) throw new HttpError(429, 'The workshop is busy. Try again in a minute.');
    const bucket = buckets.get(key) ?? {count: 0, expires: now + 60_000};
    if (++bucket.count > max) throw new HttpError(429, 'A few too many gifts at once. Try again in a minute.');
    buckets.set(key, bucket);
  }
  async function readRoom(store: RoomStore, code: string) {
    const room = await store.read(`rooms/${code}`);
    if (!room) throw new HttpError(404, 'That workshop was not found. Check the room link or create a new one.');
    if (Date.parse(room.data.expiresAt) <= Date.now()) throw new HttpError(410, 'This workshop has expired. Create a fresh room.');
    return room;
  }
  return async function handleWorkshop(request: Request, context: {ip?: string; url?: URL} = {}) {
    try {
      const url = context.url ?? new URL(request.url);
      const origin = request.headers.get('origin');
      if ((origin && origin !== url.origin && !allowedOrigins.includes(origin)) || request.headers.get('sec-fetch-site') === 'cross-site') {
        throw new HttpError(403, 'Open the workshop on this site to continue.');
      }
      const path = url.pathname.replace(/\/$/, '');
      if (path === '/api/workshop/health' && request.method === 'GET') {
        return json({service: 'Odd Machines Gift Workshop', primitive: 'Netlify Server', transport: 'Server-Sent Events', storage: 'Netlify Blobs', version: 1});
      }
      if (path === '/api/workshop/rooms' && request.method === 'POST') {
        limit(`create:${context.ip ?? 'local'}`, 8);
        const code = randomBytes(12).toString('base64url');
        const room: GiftRoom = {code, createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 30 * 86400_000).toISOString(), revision: 0, gifts: []};
        const result = await storage().write(`rooms/${code}`, room, {onlyIfNew: true});
        if (!result.modified) throw new HttpError(503, 'Could not wrap your room. Please try again.');
        return json(room, 201);
      }
      const match = path.match(/^\/api\/workshop\/rooms\/([A-Za-z0-9_-]+)(?:\/(events|gifts))?$/);
      if (!match || !ROOM_CODE.test(match[1])) throw new HttpError(404, 'Workshop route not found.');
      const [, code, action] = match;
      const store = storage();
      const saved = await readRoom(store, code);
      if (!action && request.method === 'GET') return json(saved.data);
      if (action === 'gifts' && request.method === 'POST') {
        limit(`gift:${context.ip ?? 'local'}`, 30);
        const id = request.headers.get('Idempotency-Key');
        if (!id || !/^[a-f0-9-]{36}$/i.test(id)) throw new HttpError(400, 'A gift request ID is required.');
        const body = await readBody(request);
        const blueprint = body?.blueprint;
        const level = findLevelById(blueprint?.level);
        if (!level || !Array.isArray(blueprint.parts) || blueprint.parts.length > 250) {
          throw new HttpError(422, 'Choose an existing course and a machine with 1–250 parts.');
        }
        const parsed = parseAndValidateBlueprintImport(JSON.stringify(blueprint), level, randomUUID);
        if (!parsed.ok) throw new HttpError(422, parsed.error);
        const normalized = buildBlueprintExport(level.id, parsed.parts);
        let current = saved;
        for (let attempt = 0; attempt < 5; attempt++) {
          const duplicate = current.data.gifts.find(gift => gift.id === id);
          if (duplicate) {
            if (JSON.stringify(duplicate.blueprint) !== JSON.stringify(normalized)) throw new HttpError(409, 'That request ID belongs to a different machine.');
            return json(current.data);
          }
          if (current.data.gifts.length >= MAX_GIFTS) throw new HttpError(409, 'This room has 20 gifts. Create another room to keep sharing.');
          const next: GiftRoom = {...current.data, revision: current.data.revision + 1, gifts: [...current.data.gifts, {id, courseName: level.name, createdAt: new Date().toISOString(), blueprint: normalized}]};
          const result = await store.write(`rooms/${code}`, next, {onlyIfMatch: current.etag});
          if (result.modified) {
            for (const notify of listeners.get(code) ?? []) notify(next);
            return json(next, 201);
          }
          current = await readRoom(store, code);
        }
        throw new HttpError(409, 'Another gift arrived at the same time. Please try again.');
      }
      if (action === 'events' && request.method === 'GET') {
        if (streams >= 20) throw new HttpError(429, 'Live updates are busy. Use Refresh gifts for now.');
        let dispose = (_close = true) => {};
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            streams++;
            let closed = false;
            const send = (room: GiftRoom) => {
              if (!closed) controller.enqueue(encoder.encode(`id: ${room.revision}\nevent: room\ndata: ${JSON.stringify(room)}\n\n`));
            };
            const group = listeners.get(code) ?? new Set();
            group.add(send); listeners.set(code, group);
            const heartbeat = setInterval(() => { if (!closed) controller.enqueue(encoder.encode(': snow is falling\n\n')); }, 15_000);
            const lifetime = setTimeout(() => dispose(), Math.max(1, Math.min(5 * 60_000, Date.parse(saved.data.expiresAt) - Date.now())));
            dispose = (close = true) => {
              if (closed) return;
              closed = true; clearInterval(heartbeat); clearTimeout(lifetime);
              group.delete(send); if (!group.size) listeners.delete(code);
              streams--; request.signal.removeEventListener('abort', dispose);
              if (close) controller.close();
            };
            request.signal.addEventListener('abort', dispose, {once: true});
            send(saved.data);
            // Catch writes committed between the initial read and subscription.
            void readRoom(store, code).then(latest => { if (!closed) send(latest.data); }).catch(() => dispose());
            if (request.signal.aborted) dispose();
          },
          cancel() { dispose(false); },
        });
        return new Response(stream, {headers: {...headers, 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no'}});
      }
      throw new HttpError(405, 'This workshop action is not supported.');
    } catch (error) {
      if (error instanceof HttpError) return json({error: error.message}, error.status);
      console.error('Gift workshop storage unavailable');
      return json({error: 'The shared workshop is taking a moment. Please try again. Your local machine is safe.'}, 503);
    }
  };
}
