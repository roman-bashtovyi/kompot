import { DurableObject } from 'cloudflare:workers';
import { announceShopping } from './announce';
import { SpaceStore, type Collection } from './data/store';
import { spaceOf } from './spaces';

/** What changed: a list, or the space itself (someone joined or left). */
export type Section = Collection | 'space';

/** Shopping additions are sent as one message after this much quiet... */
const SHOPPING_QUIET_MS = 3 * 60_000;
/** ...but never later than this after the first one. */
const SHOPPING_MAX_WAIT_MS = 10 * 60_000;

interface ShoppingQueue {
  spaceId: number;
  ids: number[];
  firstAt: number;
  appUrl: string;
}

/**
 * The live "room" of one space: one Durable Object per couple holds their open
 * WebSockets and tells every phone which section changed, so it can refetch.
 *
 * It also collects shopping additions so the other person gets one message
 * ("молоко, хліб, сир") instead of ten.
 *
 * It uses the Hibernation API: while nobody changes anything the object sleeps
 * and costs nothing, the sockets stay open. Pings are answered automatically
 * without waking it.
 */
export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  /** Accepts a WebSocket the worker has already authenticated. */
  override async fetch(request: Request): Promise<Response> {
    const client = new URL(request.url).searchParams.get('client') ?? '';
    const [toClient, toRoom] = Object.values(new WebSocketPair()) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(toRoom);
    toRoom.serializeAttachment({ client });
    // The browser offered the "kompot" subprotocol; it must be echoed back.
    return new Response(null, { status: 101, webSocket: toClient, headers: { 'sec-websocket-protocol': 'kompot' } });
  }

  /** Called after every write. Skips the phone that made the change: it already has it. */
  async changed(section: Section, exceptClient = ''): Promise<void> {
    const message = JSON.stringify({ type: 'changed', section });
    for (const ws of this.ctx.getWebSockets()) {
      const { client } = (ws.deserializeAttachment() ?? {}) as { client?: string };
      if (exceptClient && client === exceptClient) continue;
      try {
        ws.send(message);
      } catch {
        // A socket that just went away; its close handler cleans up.
      }
    }
  }

  /** Queues shopping items for the digest and (re)starts the quiet timer. */
  async queueShopping(spaceId: number, actorId: number, ids: number[], appUrl: string): Promise<void> {
    const key = `shopping:${actorId}`;
    const queue = (await this.ctx.storage.get<ShoppingQueue>(key)) ?? { spaceId, ids: [], firstAt: Date.now(), appUrl };
    queue.ids.push(...ids);
    queue.appUrl = appUrl;
    await this.ctx.storage.put(key, queue);

    const quietUntil = Date.now() + SHOPPING_QUIET_MS;
    const deadline = queue.firstAt + SHOPPING_MAX_WAIT_MS;
    await this.ctx.storage.setAlarm(Math.min(quietUntil, deadline));
  }

  /** Sends the shopping digests: only items that still exist and aren't bought yet. */
  override async alarm(): Promise<void> {
    const queues = await this.ctx.storage.list<ShoppingQueue>({ prefix: 'shopping:' });
    for (const [key, queue] of queues) {
      await this.ctx.storage.delete(key);
      const actorId = Number(key.split(':')[1]);
      // Looked up now: the person may have left the space in the meantime.
      const space = await spaceOf(this.env.DB, actorId);
      if (space?.id !== queue.spaceId) continue;
      const items = await new SpaceStore(this.env.DB, space.id).openByIds<{ title: string }>('shopping', queue.ids);
      if (items.length) await announceShopping(this.env, space, items.map((i) => i.title), actorId, queue.appUrl);
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    ws.close(code === 1005 ? 1000 : code);
  }
}

/** The room of one space. Spaces never share a room, so nothing leaks between couples. */
export function room(env: Env, spaceId: number) {
  return env.ROOM.getByName(`space:${spaceId}`);
}
