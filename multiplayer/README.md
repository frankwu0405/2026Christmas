# Christmas Town — multiplayer (side quest)

Two phones, one town: Frank and Sydney walk/run/emote/hold hands together
over a room link. **Single-player `street/` is the main build and is
untouched by this route** — everything here lives in `multiplayer/` plus
`tools/build_multiplayer.py`.

## How it fits together

- `index.html` — **generated, do not hand-edit.** Regenerate after every
  street batch: `python3 tools/build_multiplayer.py` (anchored replacements
  from `street/src.html`, fails loudly if an anchor moves; `--check` verifies
  the committed page is current). It stamps `window.__MP_BUILD` (content
  hash) and cache-busts `mp.js?v=<build>`; partners on different builds warn
  each other to refresh.
- `mp.js` — protocol client only (no UI). Snapshot interpolation (~130 ms
  buffer, ≤100 ms extrapolation, teleport snap), adaptive send rate
  (15 Hz moving / 2 Hz idle / 0.5 Hz alone), `bufferedAmount` skip, seq +
  validation, stale-partner timeout, welcome-authoritative reconnect,
  terminal room-full handling, room sanitisation, invite-link whitelist.
- Page glue (in the build script) — the one status/invite/emote bar,
  handhold broadcast, interaction gating, tour gating.
- `worker/` — PartyServer relay source (`party/server.ts`, `wrangler.jsonc`,
  no secrets), deployed on Frank's Cloudflare account at
  `wss://christmas-town.christmas-town-frank.workers.dev`. Client connects to
  `/parties/main/<room>?role=frank|sydney`. Redeploy from `worker/` with
  `npm i && npx wrangler deploy` (device-code login: `npx wrangler login
  --device`). ⚠️ Deploy owed: the live relay still reports `srv:"act1"`
  (probed round 15); committed source is `act2` (unskip + stale-ghost
  eviction + evicted-ghost relay block). The client degrades gracefully on
  act1 — status-bar warning, room-full retries — but skip-off and ghost
  eviction need Frank's Cloudflare login + `wrangler deploy`.
- `test_mp.mjs` — two-client protocol test with a fake relay mirroring the
  worker: `node multiplayer/test_mp.mjs` (52 checks). Mock mode for two tabs
  on one device: append `&mock=1` (BroadcastChannel; cannot reproduce
  room-full/role-flip).

## Rules of together mode (honest scope)

- Walk/run, emotes (wave/heart/clap, queued if busy) and handhold are synced.
  Handhold needs both people standing beside each other, caps both at a
  stroll, and auto-releases if they drift apart.
- **Shared couple moments run together**: tree/arch/selfie photos, tree &
  fireworks hug, make a wish, twirl, high five, forehead boop, feed each
  other, carousel wave, look at the tower. Either person taps; the partner
  must be standing together nearby and free, then both clients run the same
  authored sequence at once (propose→ack→start over `t:'act'`, each player
  on their own identity mark/clip). ✕/⏭ and hug/wish exits broadcast to both;
  a dropped start reconciles from the partner's state. Refusals say why
  (stand together / partner busy) instead of a dead button.
- Everything not yet audited for mirroring (café, gifts, escalator, prop
  put-backs, checkout, guided tour, …) stays **solo-only while a partner is
  present**, gated with an honest note instead of desyncing. Waiting alone
  keeps the full AI-companion interactions; a sequence already running when
  the partner joins may finish, and a seated/queued/baking state joined
  mid-way offers exits only (stand up / leave / done) — seated actions that
  would pose the partner avatar hide until she stands. Partner
  end/cancel/clear converges both sides, including through a noCancel step.
- The `act` channel needs the current worker deployed (`srv:"act2"` in
  welcome/pong; act2 = unskip + stale-ghost eviction + evicted-ghost relay block): an old relay
  silently drops unknown types, so redeploy the worker before relying on
  shared moments. The client warns in the status bar on a pre-act2 relay
  and keeps playing.
- Music, memories, crowd/staff ambient life are per-client (not synced).
- If the requested role is taken, the relay assigns the free role and the
  client reloads with the corrected `?role=` so the avatar matches. A third
  person gets a terminal "room full" with a start-a-new-room button after
  a few bounded retries (your own ghost socket may still hold the seat on
  background return; the act2 relay also evicts a stale same-role seat).
- Backgrounding the app closes the socket cleanly: the partner sees you
  leave (companion holds still 5 s, then AI-follow resumes with a status
  note) and you rejoin through `welcome` on return.

## Still needs two real phones

Join late, refresh each side, airplane mode ~10 s each side, same-role link,
third phone with the invite, background app 30 s, side-by-side walk/run +
handhold palm contact at phone zoom, emote spam, tapping a café spot with
partner near/far, every shared couple moment initiated from each phone
(contact at phone zoom on both screens), ✕/⏭ from each side, hug exit from
each side, room-full, worker redeploy mid-session. The local test
covers protocol logic only — not Safari backgrounding, real latency, or
handhold visuals.
