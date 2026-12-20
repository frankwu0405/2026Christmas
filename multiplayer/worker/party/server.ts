// Christmas Town multiplayer — PartyServer on Frank's own Cloudflare account
// (hosted PartyKit platform shut down 2026-10-23; PartyServer is its successor).
// One room = one couple. Max 2 players, roles frank/sydney.
// Deploy: npx wrangler login --device  (Frank approves code on his phone)
//         npx wrangler deploy
// Client connects: wss://christmas-town.<subdomain>.workers.dev/parties/main/<room>?role=sydney
import { routePartykitRequest, Server } from "partyserver";
import type { Connection, ConnectionContext } from "partyserver";

type Role = "frank" | "sydney";
interface PlayerState {
  role: Role; x: number; y: number; z: number; ry: number;
  speed: number; state: string; ts: number;
}
interface Attachment { role: Role; last?: PlayerState; savedAt?: number; connectedAt?: number; evicted?: boolean }
type Env = { Main: DurableObjectNamespace<ChristmasTown> };

export class ChristmasTown extends Server<Env> {
  static options = { hibernate: true };
  // NOTE: no in-memory player map. With hibernation the DO is evicted while
  // sockets stay open; a Map would be empty on wake and the first joiner's
  // messages would be dropped (partner sees companion AI forever, while the
  // second joiner relays fine — asymmetric bug seen 2026-12-19). Role/last
  // state live in each connection's attachment, which survives hibernation.

  private att(conn: Connection): Attachment | null {
    try { return conn.deserializeAttachment<Attachment>(); } catch { return null; }
  }
  private roster(exceptId?: string): { conn: Connection; att: Attachment }[] {
    const out: { conn: Connection; att: Attachment }[] = [];
    for (const conn of this.getConnections()) {
      if (conn.id === exceptId) continue;
      const att = this.att(conn);
      if (att?.role && !att.evicted) out.push({ conn, att });   // an evicted ghost seat is already replaced
    }
    return out;
  }

  onConnect(conn: Connection, ctx: ConnectionContext) {
    const want = new URL(ctx.request.url).searchParams.get("role") as Role | null;
    let others = this.roster(conn.id);
    if (want) {
      // The same-role seat may be our own ghost: a backgrounded phone
      // whose socket close lags on mobile TCP. Evict a STALE same-role
      // connection (no state saved for 8 s; a live player saves ~1/s)
      // BEFORE the free-role flip below — evicting only when the room
      // was full meant a reconnect after the partner had left flipped
      // identity (Sydney rejoined as Frank) for the whole session. A
      // fresh same-role seat is a real player and is never evicted.
      const stale = others.find((p) => p.att.role === want &&
        Date.now() - (p.att.savedAt || p.att.connectedAt || 0) > 8000);
      if (stale) {
        try { stale.conn.serializeAttachment({ ...stale.att, evicted: true } satisfies Attachment); } catch {}
        try { stale.conn.close(4002, "replaced by reconnect"); } catch {}
        others = others.filter((p) => p !== stale);
      }
    }
    const taken = new Set(others.map((p) => p.att.role));
    let role: Role | null =
      want && !taken.has(want) ? want
      : !taken.has("sydney") ? "sydney"
      : !taken.has("frank") ? "frank"
      : null;
    if (!role) {
      conn.send(JSON.stringify({ t: "error", code: "room-full" }));
      conn.close(4001, "room full");
      return;
    }
    conn.serializeAttachment({ role, connectedAt: Date.now() } satisfies Attachment);
    const peers = others.filter((p) => p.att.role !== role && p.att.last).map((p) => p.att.last);
    conn.send(JSON.stringify({ t: "welcome", role, room: this.name, peers, srv: "act3" }));
    this.broadcast(JSON.stringify({ t: "peer-join", role }), [conn.id]);
    // Ask the waiting partner to re-send state immediately so the joiner's
    // companion swaps to the real partner without waiting for movement.
    for (const p of others) { try { p.conn.send(JSON.stringify({ t: "state-request" })); } catch {} }
  }

  onMessage(sender: Connection, raw: string) {
    if (typeof raw !== "string" || raw.length > 1024) return; // size cap: state/act envelopes are tiny
    let msg: any;
    try { msg = JSON.parse(raw); } catch { return; }
    let me = this.att(sender);
    if (me?.evicted) return;   // replaced ghost: its late state must not poison the partner's seq/remote
    if (!me?.role) {
      // Connection predates attachment storage (or attachment lost): recover
      // role from the client's claim if that role is still free.
      const claim = msg.role as Role;
      const taken = new Set(this.roster(sender.id).map((p) => p.att.role));
      if ((claim === "frank" || claim === "sydney") && !taken.has(claim)) {
        me = { role: claim, connectedAt: Date.now() };
        sender.serializeAttachment(me);
      } else return;
    }
    msg.role = me.role; // server-authoritative role, ignore client claim
    if (msg.t === "state") {
      for (const k of ["x", "y", "z", "ry", "speed"]) {
        if (typeof msg[k] !== "number" || !isFinite(msg[k])) return;
      }
      if (Math.abs(msg.x) > 200 || Math.abs(msg.z) > 200 || msg.y < -5 || msg.y > 60) return;
      msg.speed = Math.min(5, Math.max(0, msg.speed));   // clamp, never broadcast a state the partner's validator would drop whole
      msg.ry = Math.atan2(Math.sin(msg.ry), Math.cos(msg.ry));   // unbounded ry froze the partner's angle-wrap loop
      if (!Number.isInteger(msg.seq) || msg.seq < 0 || msg.seq > 2147483647) msg.seq = null;   // huge seq poisoned the partner's stale-seq guard
      if (msg.act !== null && msg.act !== undefined &&
          (typeof msg.act !== "string" || !/^[a-z0-9-]{1,40}$/.test(msg.act))) msg.act = null;
      if (msg.actNonce !== null && msg.actNonce !== undefined &&
          (typeof msg.actNonce !== "string" || !/^[a-z0-9]{4,16}$/.test(msg.actNonce))) msg.actNonce = null;
      // Persist last state at most 1/sec for welcome snapshots.
      const now = Date.now();
      if (!me.savedAt || now - me.savedAt > 1000) {
        sender.serializeAttachment({ role: me.role, last: msg as PlayerState, savedAt: now, connectedAt: me.connectedAt } satisfies Attachment);
      }
    } else if (msg.t === "emote") {
      if (typeof msg.name !== "string" || msg.name.length > 32) return;
    } else if (msg.t === "handhold") {
      msg.on = !!msg.on;
    } else if (msg.t === "act") {
      // Shared-interaction orchestration: flat whitelisted envelope only,
      // reconstructed below so no free text / nested payload crosses.
      const phases = ["propose", "ack", "refuse", "start", "cancel", "skip", "unskip", "end", "clear"];
      const reasons = ["busy", "far", "hands", "state", "unknown", "timeout"];
      if (!phases.includes(msg.phase) || typeof msg.id !== "string" ||
          !/^[a-z0-9-]{1,40}$/.test(msg.id) || typeof msg.nonce !== "string" ||
          !/^[a-z0-9]{4,16}$/.test(msg.nonce) || raw.length > 512) return;
      msg = { t: "act", role: me.role, phase: msg.phase, id: msg.id, nonce: msg.nonce,
              ...(reasons.includes(msg.reason) ? { reason: msg.reason } : {}) };
    } else if (msg.t === "midnight") {
      // no payload: partner runs their own midnight (deduped client-side).
      // This branch was missing, so the real relay silently dropped every
      // midnight sync while the fake-relay protocol test forwarded it.
    } else if (msg.t === "ping") {
      sender.send(JSON.stringify({ t: "pong", srv: "act3" }));
      return;
    } else {
      return;
    }
    this.broadcast(JSON.stringify(msg), [sender.id]);
  }

  onClose(conn: Connection) {
    const me = this.att(conn);
    if (me?.evicted) return;   // replaced ghost: the reconnect already announced peer-join; a peer-leave now would kick the live seat
    if (me?.role) this.broadcast(JSON.stringify({ t: "peer-leave", role: me.role }), [conn.id]);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return (
      (await routePartykitRequest(request, env)) ||
      new Response("Christmas Town multiplayer relay", { status: 200 })
    );
  },
} satisfies ExportedHandler<Env>;
