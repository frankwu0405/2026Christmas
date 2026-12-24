/* Christmas Town · memories layer
   A classic script loaded before the town's module. It owns everything personal:
   - the unlock when the game opens (their anniversary, six digits, asked once), which decrypts vault.json in the browser
   - the memory cards (plush shop, café, dinner, the steps photo, midnight)
   - the menus (the pistachio café and Étoile's Christmas dinner)
   - the midnight moment
   The town calls in through window.MEM; it reads the walker's position through window.__town.pos().
   Nothing personal is in this file: the words and photos live encrypted in vault.json. */
(() => {
  const VAULT = 'memories/vault.json?v=30', KEEP = 'xt-unlock-v1'; // versioned; bump with BUILD + memories.js?v= per gift build, and when re-encrypted
  const $ = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
  const say = t => { try { window.__town && window.__town.say && window.__town.say(t); } catch (e) {} };
  // a veil must never land on the tour card or a hand-in-hand walk: both
  // keep running behind it (tour Next teleports, handhold steering steers)
  const busy = () => !!(window.__act && (__act.run || __act.handhold || (__act.state && __act.state.lockMove)))
    || !!document.querySelector('#tour.on') || document.body.classList.contains('invite-open');   // Frank 12/23: a note never stacks on an open invite card; it waits for the card to close

  /* ---------------- look ---------------- */
  const SERIF = '"Noto Serif TC","Songti TC","PMingLiU",Georgia,serif', SANS = '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';
  const css = `
  .mem-veil{position:fixed;inset:0;z-index:20;display:grid;place-items:center;padding:max(18px,env(safe-area-inset-top)) 18px max(18px,env(safe-area-inset-bottom));overflow:auto;background:rgba(14,8,18,.62);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);opacity:0;transition:opacity .45s}
  .mem-veil.on{opacity:1}
  .mem-veil.clock{background:rgba(14,8,18,.30);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}   /* translucent: midnight bursts stay visible around the clock */
  .mem-paper{position:relative;box-sizing:border-box;width:min(calc(100vw - 44px),448px);max-height:86vh;overflow:auto;background:#f7efe1;color:#2b1c14;font-family:${SERIF};
    padding:26px 24px 22px;box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 0 0 1px rgba(120,80,40,.18),inset 0 0 60px rgba(160,110,60,.12);
    background-image:radial-gradient(circle at 20% 10%,rgba(255,255,255,.55),transparent 40%),repeating-linear-gradient(0deg,rgba(120,80,40,.025) 0 1px,transparent 1px 3px);
    transform:rotate(-1.2deg) translateY(14px);transition:transform .55s cubic-bezier(.2,.9,.3,1.2)}
  .mem-veil.on .mem-paper{transform:rotate(-1.2deg) translateY(0)}
  .mem-paper.tilt-r{transform:rotate(1.4deg) translateY(14px)} .mem-veil.on .mem-paper.tilt-r{transform:rotate(1.4deg)}
  .mem-tape{position:absolute;top:-12px;left:50%;width:96px;height:26px;margin-left:-48px;background:rgba(222,196,140,.72);transform:rotate(-3deg);box-shadow:0 1px 2px rgba(0,0,0,.12)}
  .mem-kicker{font:700 11px/1 ${SANS};letter-spacing:.22em;color:#8c1d2a;text-transform:uppercase;margin-bottom:10px}
  .mem-title{font-size:26px;font-weight:700;line-height:1.25;margin:0 0 14px}
  .mem-body{font-size:16.5px;line-height:1.95;white-space:pre-line;background-image:repeating-linear-gradient(transparent 0 31px,rgba(140,29,42,.13) 31px 32px);padding-top:1px}
  .mem-sign{text-align:right;font-style:italic;font-size:17px;margin-top:10px;color:#5a2a1e}
  .mem-photo{background:#fffdf8;padding:10px 10px 34px;margin:4px 2px 18px;box-shadow:0 8px 22px rgba(40,20,10,.28);transform:rotate(1.6deg);position:relative}
  .mem-photo img{display:block;width:100%;height:auto}
  .mem-strips{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory;padding:6px 4px 14px;-webkit-overflow-scrolling:touch}
  .mem-strips img{flex:0 0 auto;height:min(52vh,420px);width:auto;scroll-snap-align:center;background:#fff;padding:6px;box-shadow:0 6px 16px rgba(40,20,10,.25)}
  .mem-strips img:nth-child(odd){transform:rotate(-1.2deg)} .mem-strips img:nth-child(even){transform:rotate(1.1deg)}
  .mem-hint{text-align:center;font-size:13px;color:#8a6a5a;margin-top:2px}
  .mem-photo span{position:absolute;left:0;right:0;bottom:9px;text-align:center;font-size:14px;color:#5a2a1e;font-style:italic}
  .mem-btn{display:block;margin:20px auto 0;font:800 15px ${SANS};color:#fff6e8;background:#8c1d2a;border:0;padding:12px 26px;border-radius:999px;box-shadow:0 6px 16px rgba(110,20,30,.35)}
  .mem-btn.ghost{background:none;color:#8c1d2a;box-shadow:none;font-weight:700;padding:8px 10px;margin-top:6px}
  .mem-lock .mem-title{text-align:center} .mem-lock p{text-align:center;margin:0 0 16px;font-size:15px;color:#5a3a2a}
  .mem-digits{display:flex;gap:7px;justify-content:center;margin:6px 0 4px}
  .mem-digits input{width:min(44px,13vw);height:56px;flex:none;text-align:center;font:700 24px ${SERIF};color:#2b1c14;background:#fffaf1;border:0;border-bottom:2px solid #8c1d2a;border-radius:4px 4px 0 0;outline:none}
  .mem-digits input:focus{background:#fff;box-shadow:0 0 0 2px rgba(140,29,42,.25)}
  .mem-err{min-height:20px;text-align:center;font:700 13px ${SANS};color:#b3202c;margin-top:6px}
  .mem-shake{animation:mem-shake .4s} @keyframes mem-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}
  .mem-menu{padding:24px 22px 20px}
  .mem-dine .mem-course{padding:7px 0}
  .mem-dine .mem-opts button{padding:5px 9px}
  .mem-menu h2{font:700 28px/1.15 ${SERIF};text-align:center;margin:2px 0 2px;letter-spacing:.04em}
  .mem-menu .sub{text-align:center;font-size:13px;color:#7a5a3a;letter-spacing:.12em;margin-bottom:6px}
  .mem-rule{display:flex;align-items:center;gap:10px;color:#b08a4a;margin:12px 0}
  .mem-rule:before,.mem-rule:after{content:"";flex:1;border-top:1px solid #c9a66a} .mem-rule svg{flex:none}
  .mem-course{display:grid;grid-template-columns:52px 1fr;gap:4px 10px;padding:9px 0;border-bottom:1px dotted rgba(120,80,40,.35)}
  .mem-course:last-of-type{border-bottom:0}
  .mem-course .k{font:700 12px/1.9 ${SANS};color:#8c1d2a;letter-spacing:.08em}
  .mem-course .n{font-size:17px;font-weight:700;line-height:1.5} .mem-course .d{font-size:13.5px;color:#6a4a34;line-height:1.55}
  .mem-course .f{grid-column:2;font-size:13px;color:#2f5a45;line-height:1.5}
  .mem-opts{grid-column:2;display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
  .mem-opts button{font:700 13px ${SANS};color:#5a2a1e;background:transparent;border:1px solid rgba(140,29,42,.35);border-radius:999px;padding:5px 11px}
  .mem-opts button.on{background:#8c1d2a;color:#fff6e8;border-color:#8c1d2a}
  .mem-item{display:grid;grid-template-columns:58px 1fr;gap:12px;align-items:center;padding:11px 6px;border-radius:6px;cursor:pointer;-webkit-tap-highlight-color:transparent}
  .mem-item:active,.mem-item.on{background:rgba(122,150,74,.14)}
  .mem-item svg{width:58px;height:58px} .mem-item .n{font-size:17px;font-weight:700} .mem-item .d{font-size:13.5px;color:#6a4a34;line-height:1.5}
  .mem-foot{text-align:center;font-size:13px;color:#7a5a3a;margin-top:12px;font-style:italic}
  .mem-pist{background:#f3f0de;background-image:radial-gradient(circle at 80% 0%,rgba(150,180,90,.18),transparent 45%),repeating-linear-gradient(0deg,rgba(80,100,40,.03) 0 1px,transparent 1px 3px)}
  .mem-pist h2{color:#3f5a26} .mem-pist .mem-rule{color:#7a9a4a} .mem-pist .mem-rule:before,.mem-pist .mem-rule:after{border-color:#9ab46a}
  /* Étoile (Frank 12/24: fine dining, a fancier menu): ivory card, double gold frame, centred courses, text choices */
  .mem-paper.mem-dine{background:#fbf7ee;color:#24161a;padding:30px 30px 22px;border-radius:2px;box-shadow:0 24px 60px rgba(0,0,0,.5),inset 0 0 0 1px #c8a45c,inset 0 0 0 7px #fbf7ee,inset 0 0 0 8px #c8a45c;transform:translateY(14px)}
  .mem-veil.on .mem-paper.mem-dine{transform:none}
  .mem-dine .mem-kicker{font:600 10px/1 ${SANS};letter-spacing:.42em;color:#9a7a3a;margin:0 0 12px;text-align:center}
  .mem-dine .mark{text-align:center;font:400 40px/1 ${SERIF};letter-spacing:.32em;margin:0 0 4px 0.32em;color:#3a0f18}
  .mem-dine .mark i{font-style:normal;color:#c8a45c;font-size:18px;vertical-align:.9em;letter-spacing:0;margin-left:-.18em}
  .mem-dine h2{font:500 17px/1.3 ${SERIF};letter-spacing:.3em;color:#7a1622;margin:6px 0 2px}
  .mem-dine .sub{font:italic 12px/1.4 Georgia,${SERIF};letter-spacing:.14em;color:#8a7350}
  .mem-dine .mem-rule{color:#c8a45c;margin:14px 34px;font-size:11px;letter-spacing:.3em} .mem-dine .mem-rule:before,.mem-dine .mem-rule:after{border-top:1px solid #d8bf86}
  .mem-dine .mem-course{display:block;text-align:center;padding:10px 0 9px;border:0}
  .mem-dine .ill.top.hero-w{margin:6px -6px 2px} .mem-paper.mem-dine .ill.top.hero-w svg{width:100%;height:auto;max-width:330px}
  .mem-pist h2.pist-name{font:italic 700 34px/1.1 Georgia,${SERIF};letter-spacing:.02em}
  .mem-pist .mem-hero{margin:8px -8px 0} .mem-pist .mem-hero svg{display:block;width:100%;height:auto}
  .mem-pist .mem-item svg{background:radial-gradient(circle at 50% 55%,rgba(167,192,122,.38) 0 62%,transparent 63%);border-radius:50%}
  .mem-dine .ill{display:flex;justify-content:center;margin:0 0 2px} .mem-dine .ill svg{width:58px;height:31px;display:block} .mem-dine .ill.top{margin:12px 0 6px} .mem-dine .ill.top svg{width:96px;height:33px}
  .mem-dine .mem-course .k{font:600 10px/1.6 ${SANS};letter-spacing:.38em;color:#a98544;text-transform:uppercase}
  .mem-dine .mem-course .k b{display:block;font:500 13px/1.5 ${SERIF};letter-spacing:.22em;color:#3a0f18}
  .mem-dine .mem-course .n{font:500 15px/1.5 ${SERIF};letter-spacing:.06em}
  .mem-dine .mem-course .d{font:italic 12.5px/1.5 Georgia,${SERIF};color:#8a7350}
  .mem-dine .mem-course .f{font:13px/1.6 ${SERIF};color:#4a5a44;margin-top:2px}
  .mem-dine .mem-opts{justify-content:center;gap:0 16px;margin-top:5px}
  .mem-dine .mem-opts button{font:15px/1.4 ${SERIF};color:#6a5848;border:0;border-radius:0;background:none;padding:4px 8px;letter-spacing:.04em}
  .mem-dine .mem-opts button.on{color:#7a1622;background:none;text-decoration:underline;text-decoration-color:#c8a45c;text-underline-offset:6px;text-decoration-thickness:1px}
  .mem-dine .mem-opts[data-done-row] button{font-size:13px}
  .mem-dine .mem-foot{font:italic 12.5px/1.6 Georgia,${SERIF};letter-spacing:.12em;color:#8a7350;margin-top:14px}
  .mem-dine .mem-btn{background:#3a0f18;color:#f3e3bd;border-radius:2px;letter-spacing:.32em;font:600 13px ${SANS};padding:13px 30px;box-shadow:inset 0 0 0 1px #c8a45c,0 8px 20px rgba(40,8,14,.35)}
  .mem-dine .mem-btn.ghost{background:none;color:#7a1622;box-shadow:none;letter-spacing:.2em;padding:8px 10px}
  .mem-clock{text-align:center;color:#ffe9c8;font-family:${SERIF}}
  .mem-clock .t{font:700 clamp(56px,20vw,104px)/1 Georgia,serif;letter-spacing:.04em;text-shadow:0 0 30px rgba(255,190,110,.55)}
  .mem-clock .d{font:700 18px ${SANS};letter-spacing:.3em;margin-top:14px;opacity:0;transition:opacity 1s}
  .mem-clock.done .d{opacity:1}
  `;
  const style = $('style'); style.textContent = css; document.head.appendChild(style);

  const doodle = {
    pistachio: '<svg viewBox="0 0 60 60" fill="none" stroke="#4a6a2a" stroke-width="2" stroke-linecap="round"><path d="M18 40c-6-10 2-26 14-26s16 14 10 24-18 12-24 2z" fill="#cfdca0"/><path d="M30 18c-5 6-6 16-2 24" /><path d="M26 22c2 2 3 6 2 9" stroke="#7a9a4a"/><path d="M41 21c4 1 7 4 8 8" stroke="#b08a4a"/></svg>',
    cup: '<svg viewBox="0 0 60 60" fill="none" stroke="#4a3020" stroke-width="2" stroke-linecap="round"><path d="M14 26h28v8c0 9-6 15-14 15s-14-6-14-15z" fill="#e9dcc2"/><path d="M42 29h4c4 0 5 7 0 8h-4"/><path d="M18 26c3-2 6 2 10 0s7 2 10 0" stroke="#7a9a4a"/><path d="M24 18c-2-3 2-5 0-8M32 18c-2-3 2-5 0-8" stroke="#b08a4a"/></svg>',
    cone: '<svg viewBox="0 0 60 60" fill="none" stroke="#4a3020" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 28h24l-3 22H21z" fill="#f4efe6"/><path d="M16 28c0-8 6-13 14-13s14 5 14 13z" fill="#d7e4b0"/><path d="M24 21l2 1M33 19l1 2M29 24l2-1" stroke="#4a6a2a"/><path d="M37 26l6-16" stroke="#c41f2e" stroke-width="3"/></svg>',
    iced: '<svg viewBox="0 0 60 60" fill="none" stroke="#3a2416" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 20h24l-3 30H21z" fill="#6a4630"/><path d="M18 20h24l-.6 7H18.6z" fill="#cfe0a6"/><path d="M34 20l5-12" stroke="#2f6b3a" stroke-width="2.4"/><rect x="23" y="31" width="6" height="6" rx="1" fill="#dceef6" stroke="#9ab4c4" stroke-width="1"/><rect x="31" y="36" width="5" height="5" rx="1" fill="#dceef6" stroke="#9ab4c4" stroke-width="1"/></svg>',
    tira: '<svg viewBox="0 0 60 60" fill="none" stroke="#4a3020" stroke-width="2" stroke-linejoin="round"><ellipse cx="30" cy="44" rx="22" ry="6" fill="#f7f3ea"/><path d="M15 26l15-6 15 6v14l-15 6-15-6z" fill="#ecdfc4"/><path d="M15 26l15 6 15-6" fill="#86a454"/><path d="M15 33l15 6 15-6" stroke="#7a5030" stroke-width="1.6"/><path d="M30 32v14"/></svg>',
    mac: '<svg viewBox="0 0 60 60" fill="none" stroke="#4a6a2a" stroke-width="2" stroke-linecap="round"><ellipse cx="30" cy="44" rx="22" ry="6" fill="#f7f3ea" stroke="#4a3020"/><ellipse cx="21" cy="34" rx="9" ry="5" fill="#b9d28c"/><path d="M12 35h18" stroke="#f4efe0" stroke-width="2.4"/><ellipse cx="39" cy="34" rx="9" ry="5" fill="#b9d28c"/><path d="M30 35h18" stroke="#f4efe0" stroke-width="2.4"/><ellipse cx="30" cy="25" rx="9" ry="5" fill="#b9d28c"/><path d="M21 26h18" stroke="#f4efe0" stroke-width="2.4"/></svg>',
    croissant: '<svg viewBox="0 0 60 60" fill="none" stroke="#6a4020" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 38c6-14 18-20 22-20s16 6 22 20c-6 0-10-3-12-6-2 5-6 8-10 8s-8-3-10-8c-2 3-6 6-12 6z" fill="#e7b874"/><path d="M24 24l3 12M36 24l-3 12M30 21v15"/></svg>',
    bar: '<svg viewBox="0 0 60 60" fill="none" stroke="#3a2014" stroke-width="2" stroke-linejoin="round"><rect x="10" y="20" width="40" height="22" rx="3" fill="#6a3a22"/><path d="M10 32c8 3 14-3 20 0s12 3 20 0v10H10z" fill="#bcd08a"/><path d="M18 20v22M26 20v22M34 20v22M42 20v22" stroke="#4a2414" stroke-width="1"/></svg>',
    holly: '<svg width="38" height="14" viewBox="0 0 38 14" fill="none"><path d="M6 7c4-5 9-5 12 0-4 5-9 5-12 0zM32 7c-4-5-9-5-12 0 4 5 9 5 12 0z" fill="#2f5a45"/><circle cx="19" cy="7" r="2.6" fill="#b3202c"/></svg>',
    leaf: '<svg width="38" height="14" viewBox="0 0 38 14" fill="none"><path d="M5 7c6-6 12-6 14 0-2 6-8 6-14 0z" fill="#7a9a4a"/><path d="M33 7c-6-6-12-6-14 0 2 6 8 6 14 0z" fill="#9ab46a"/></svg>'
  };

  /* ---------------- overlay plumbing ----------------
     One veil at a time, the rest queue by priority (lock 30, midnight clock
     25, steps/midnight card 20, other cards 10, menu/gallery 0). Nothing is
     pre-empted: onClose fires exactly once, with presented=true only if the
     paper actually reached the screen (quick close counts — it was seen),
     false if it was dropped from the queue unseen (a deduped duplicate
     rides the incumbent and shares its presented value). The town lock
     is held across the whole queue and released only when it drains. */
  let open = null, veilBusy = false; const veilQ = [];
  const setLock = v => { try { window.__town && window.__town.setMemLock && window.__town.setMemLock(v, 'veil'); } catch (e) {} };
  const fireJob = (job, presented) => { const f = job.onClose; job.onClose = null; if (f) f(presented); };
  function show(node, onClose, cls, prio = 0, key = null, onPresent = null) {
    const job = { node, onClose, cls, prio, key, veil: null, onPresent };
    const handle = { close(quick) {
      const qi = veilQ.indexOf(job);
      if (qi >= 0) { veilQ.splice(qi, 1); fireJob(job, false); return; }
      if (open && open.job === job) open.close(quick); } };
    if (key && ((open && open.job.key === key) || veilQ.some(j => j.key === key))) {
      const inc = (open && open.job.key === key) ? open.job : veilQ.find(j => j.key === key);
      const prev = inc.onClose;   // duplicate rides the incumbent: its callback fires when that paper closes, never ahead of it
      inc.onClose = presented => { if (prev) prev(presented); fireJob(job, presented); };
      return handle; }
    if (open || veilBusy) { veilQ.push(job); veilQ.sort((a, b) => b.prio - a.prio); return handle; }
    present(job); return handle;
  }
  function present(job) {
    const veil = $('div', 'mem-veil' + (job.cls ? ' ' + job.cls : ''));
    veil.appendChild(job.node); document.body.appendChild(veil); job.veil = veil;
    requestAnimationFrame(() => requestAnimationFrame(() => veil.classList.add('on')));
    // events inside the paper must not reach the town's joystick and look handlers
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend', 'mousedown', 'wheel', 'keydown'])
      veil.addEventListener(ev, e => e.stopPropagation());
    const h = { job, close(quick) { if (open !== h) return; open = null;
      veil.classList.remove('on'); setTimeout(() => veil.remove(), quick ? 0 : 450);
      veilBusy = true;
      try { fireJob(job, true); } finally { veilBusy = false;
        const next = veilQ.shift(); if (next) present(next); else setLock(false); } } };   // throwing onClose must not leak veilBusy/memLock forever
    open = h; setLock(true);   // town zeroes the stick/keys and ignores captured-pointer moves while the paper is up
    if (job.onPresent) { try { job.onPresent(); } catch (e) {} }   // e.g. the midnight clock only ticks once actually on screen
    const fi = job.node.querySelector('.mem-digits input');
    if (fi) setTimeout(() => { if (open && open.job === job) fi.focus(); }, 400);   // lock queued behind another veil focuses only once presented
  }

  /* ---------------- the vault ---------------- */
  let DATA = null, vaultP = null;
  // Frank's cinema posters: a second file sealed with the same key as the vault (same salt), fetched only after
  // the unlock so the first load stays light. Resolved next to this script so the multiplayer page finds it too.
  let KEY = null, POSTERS = null, postersP = null;
  const HERE = (document.currentScript && document.currentScript.src) || location.href;
  const POSTERS_URL = new URL('posters.json?v=2', new URL('.', HERE)).href;   // bump when posters.json is rebuilt
  let postersTries = 0;
  function loadPosters() {
    if (POSTERS || postersP || !KEY) return;
    postersP = (async () => { let to = null; try {
      const ac = new AbortController();   // a hung posters.json must not wedge placeholder posters for the session
      to = setTimeout(() => ac.abort(), 12000);
      const r = await fetch(POSTERS_URL, { signal: ac.signal }); if (!r.ok) throw new Error('posters ' + r.status);
      const v = await r.json();
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(v.iv) }, KEY, b64(v.ct));
      POSTERS = JSON.parse(new TextDecoder().decode(pt));
      document.dispatchEvent(new CustomEvent('xt-posters'));
    } catch (e) {
      if (++postersTries < 3) setTimeout(loadPosters, 20000);   // bounded retry: one stall is not a session-long placeholder
    } finally { clearTimeout(to); postersP = null; } })();
  }
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  // Cache the ciphertext (already public) in Cache Storage keyed by the
  // versioned URL: Pages' short max-age otherwise re-downloads 1.73 MB on
  // most return visits, competing with the engine. Decrypted data is never
  // persisted. A failed/hanging fetch is not cached and times out (manual
  // AbortController: AbortSignal.timeout is Safari 16+), so one stall must
  // not lock the town or wedge retries.
  const getVault = () => vaultP || (vaultP = (async () => {
    try { const c = await caches.open('xt-vault-v1'); const hit = await c.match(VAULT);
      if (hit) return await hit.json(); } catch (e) {}
    let to = null;
    try { const ac = new AbortController();
      to = setTimeout(() => ac.abort(), 12000);
      const r = await fetch(VAULT, { signal: ac.signal }); if (!r.ok) return null;
      try { const c = await caches.open('xt-vault-v1'); await c.put(VAULT, r.clone()); } catch (e) {}
      return await r.json();
    } catch (e) { return null; } finally { clearTimeout(to); }
  })().then(v => { if (!v) vaultP = null; return v; }));
  // persist the derived non-extractable CryptoKey in IndexedDB, never the digits themselves
  // 3 s race + onblocked: a blocked IDB open must not hang the boot IIFE
  // forever (no unlock prompt, no relock, memories silently dead)
  // Resolve on TRANSACTION commit, not request success (Frank 2026-12-22
  // persistence audit): tryCode awaits this put so an immediate reload
  // must not re-ask the code -- request success alone is not durable, a
  // crash/refresh in between could still lose the key. Connections close
  // after each op: the old never-closed handles blocked ?fresh's
  // deleteDatabase, so a "fresh" device could keep the unlock.
  const idb = (mode, fn) => Promise.race([new Promise(res => { try {
    const rq = indexedDB.open('xt-memories-v1', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('k');
    rq.onerror = () => res(null);
    rq.onblocked = () => res(null);
    rq.onsuccess = () => { const db = rq.result; try {
      const tx = db.transaction('k', mode), st = tx.objectStore('k'), r = fn(st);
      let val = null; r.onsuccess = () => { val = r.result; };
      tx.oncomplete = () => { try { db.close(); } catch (e) {} res(val); };
      tx.onerror = tx.onabort = () => { try { db.close(); } catch (e) {} res(null); };
    } catch (e) { try { db.close(); } catch (_) {} res(null); } };
  } catch (e) { res(null); } }), new Promise(res => setTimeout(() => res(null), 3000))]);
  async function decryptWith(key, shouldCommit) {
    const v = await getVault(); if (!v) return 'missing';
    try {
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(v.iv) }, key, b64(v.ct));
      if (shouldCommit && !shouldCommit()) return 'stale';   // skipped/displaced mid-submit: never unlock behind her back
      DATA = JSON.parse(new TextDecoder().decode(pt));
      KEY = key; loadPosters();
      document.dispatchEvent(new CustomEvent('xt-unlocked'));
      hideRelock(); payMidnightCard(); payStepsCard();
      return 'ok';
    } catch (e) { return 'wrong'; }
  }
  async function tryCode(code, shouldCommit) {
    if (!crypto.subtle) return 'missing';   // check before downloading 1.7MB to find out
    const v = await getVault(); if (!v) return 'missing';
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(v.salt), iterations: v.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const r = await decryptWith(key, shouldCommit);
      if (r === 'ok') { const stored = await idb('readwrite', st => st.put(key, 'unlock'));   // awaited tx commit (3 s race cap): an immediate reload must not re-ask
        if (stored) { try { localStorage.removeItem(KEEP); } catch (e) {} } }   // IDB write failed: keep the legacy record rather than re-asking every refresh
      return r;
    } catch (e) { return 'wrong'; }
  }
  async function tryStoredKey() {
    if (!crypto.subtle) return 'missing';
    const key = await idb('readonly', st => st.get('unlock'));
    if (!key) return 'missing';
    const r = await decryptWith(key);
    if (r === 'wrong') idb('readwrite', st => st.delete('unlock'));   // stale key (vault re-encrypted): stop paying a failed decrypt every boot
    return r;
  }

  /* ---------------- the unlock, asked once when the game opens ---------------- */
  let pending = null, lockGen = 0, lockOpen = false;
  function lock(after) {
    if (DATA) { after && after(); return; }
    if (lockOpen) { if (after) pending = after; return; }   // idempotent: never reset typed digits
    lockOpen = true; const gen = ++lockGen;
    if (after) pending = after;
    const p = $('div', 'mem-paper mem-lock');
    p.innerHTML = `<div class="mem-tape"></div><div class="mem-kicker" style="text-align:center">Christmas Town</div>
      <div class="mem-title">給 Sydney</div><p>進小鎮之前，先回答一個問題：<br>我們的交往紀念日是？</p>
      <div class="mem-digits">${[1,2,3,4,5,6].map(n => `<input inputmode="numeric" pattern="[0-9]" maxlength="1" autocomplete="${n===1?'one-time-code':'off'}" aria-label="紀念日第 ${n} 碼">`).join('')}</div>
      <div class="mem-hint">六位數字 · 年 年 月 月 日 日</div><div class="mem-err" role="alert"></div>
      <button class="mem-btn">打開</button>`;   // Frank 12/23: the code must be entered, no skip
    const ins = [...p.querySelectorAll('input')], err = p.querySelector('.mem-err'), [go] = p.querySelectorAll('.mem-btn'); getVault(); // prefetch while she types
    let busy = false, autoT = null;
    const alive = () => gen === lockGen && lockOpen;
    ins.forEach((el, i) => {
      el.addEventListener('input', () => { el.value = el.value.replace(/\D/g, '').slice(-1); if (el.value && i < 5) ins[i + 1].focus(); if (ins.every(x => x.value)) { clearTimeout(autoT); autoT = setTimeout(submit, 350); } }); // beat to fix a last-digit typo
      el.addEventListener('keydown', e => { if (e.key === 'Backspace' && !el.value && i) ins[i - 1].focus(); if (e.key === 'Enter') submit(); });
      el.addEventListener('paste', e => { const t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (t.length) { e.preventDefault(); t.split('').forEach((d, k) => ins[k] && (ins[k].value = d)); if (t.length === 6) submit(); } });
    });
    async function submit() {
      const code = ins.map(x => x.value).join(''); if (busy || code.length < 6 || !alive()) return;
      busy = true; err.textContent = '打開中…'; go.disabled = true;   // skip stays live: the generation + commit gate make skipping mid-submit safe
      let r; try { r = await tryCode(code, alive); } finally { busy = false; }
      if (!alive()) return;   // skipped mid-submit: no unlock, no welcome caption, no focus steal
      go.disabled = false;
      if (r === 'ok') { lockOpen = false; const f = pending; pending = null; h.close();
        setTimeout(() => { say('歡迎來到聖誕小鎮 · Merry Christmas'); f && f(); }, 500); return; }
      err.textContent = r === 'missing' ? '回憶還在路上，等一下再試試' : '不是這個喔，再想想';
      p.classList.remove('mem-shake'); void p.offsetWidth; p.classList.add('mem-shake'); ins[0].focus(); ins[0].select(); // keep digits: trying another format must not mean retyping
    }
    go.onclick = submit;
    const h = show(p, () => { if (gen === lockGen) { lockOpen = false; pending = null; } }, null, 30, 'lock');
  }

  /* ---------------- re-entry after skipping ---------------- */
  let relockBtn = null;
  function showRelock() {
    if (DATA || relockBtn) return;
    relockBtn = $('button', null, '💌');
    relockBtn.setAttribute('aria-label', '打開回憶');
    relockBtn.style.cssText = 'position:fixed;top:max(52px,calc(env(safe-area-inset-top) + 52px));right:12px;z-index:15;width:48px;height:48px;border-radius:999px;border:1px solid rgba(255,220,170,.5);background:rgba(40,18,28,.72);font-size:22px';
    relockBtn.onclick = () => {   // never land the lock on a running sequence, the tour, or handhold (they run on behind the veil)
      if (busy()) { say('等一下 · One moment'); return; }
      lock(); };
    document.body.appendChild(relockBtn);
  }
  function hideRelock() { if (relockBtn) { relockBtn.remove(); relockBtn = null; } }
  if (window.visualViewport) visualViewport.addEventListener('resize', () => {
    const veil = open && open.job.veil; if (!veil) return;   // the live veil, not a fading incumbent
    const kb = innerHeight - visualViewport.height > 120;
    veil.style.alignItems = kb ? 'start' : ''; veil.style.paddingTop = kb ? '8vh' : '';
  });

  /* ---------------- the photo-booth strips ---------------- */
  function gallery(id) {
    const m = DATA && DATA[id]; if (!m || !m.photos) return false;
    const p = $('div', 'mem-paper');
    p.innerHTML = `<div class="mem-tape"></div><div class="mem-title" style="text-align:center">${esc(m.title || '')}</div>
      <div class="mem-strips">${m.photos.map(src => `<img alt="" src="${src}">`).join('')}</div><div class="mem-hint">左右滑動看更多</div><button class="mem-btn">收起來</button>`;
    const h = show(p, null, null, 0); p.querySelector('.mem-btn').onclick = () => h.close(); return true;
  }

  /* ---------------- films ---------------- */
  // Frank's films for the cinema: phone-sized mp4s sealed with the vault key (films/<k>.bin = 12-byte IV + AES-GCM),
  // fetched only when she presses play in her seat, decrypted in memory into a blob URL. Never cached decrypted.
  const FILMS = { thunderwu: { url: 'films/thunderwu.bin?v=2', title: '吳雷霆特攻隊', sub: 'THUNDERWU · 2 分鐘', size: 16221657 },
    hungergames: { url: 'films/hungergames.bin?v=1', title: '飢餓遊戲：草莓蛋糕', sub: 'HUNGER GAMES · 2 分鐘', size: 26315840 },
    basalt: { url: 'films/basalt.bin?v=2', title: '玄武記公園', sub: 'BASALT PARK · 3 分鐘', size: 38265117 },
    sydney: { url: 'films/sydney.bin?v=1', title: 'Syd Syd Land', sub: '雪梨來愛你 · 6 分鐘', size: 62811798 } };
  const EXTRA = { credits: { url: 'films/credits.bin?v=1', title: 'Credits', size: 2118007 } };   // the shared end-credits loop: not a ticket-window film
  const filmURL = {}, filmP = {}, filmPct = {}, filmProg = {}, filmGen = {}, filmFetchGen = {};
  // Decrypted blobs are big (16-63 MB): they live only for the visit.
  // filmRelease revokes the URL and bumps the generation, so a prefetch
  // that lands after stop/exit revokes itself instead of re-caching.
  function filmRelease(k) { filmGen[k] = (filmGen[k] || 0) + 1;
    if (filmURL[k]) { try { URL.revokeObjectURL(filmURL[k]); } catch (e) {} delete filmURL[k]; }
    delete filmPct[k]; }
  function film(k, onProgress) {
    // Progress listeners attach to the shared fetch: the ticket-window
    // prefetch starts it with no listener, so a later caller (the seat's
    // countdown %) must still hear every update, starting at the current %.
    if (onProgress) { (filmProg[k] = filmProg[k] || new Set()).add(onProgress);
      if (filmPct[k]) onProgress(filmPct[k]); }
    const emit = x => { filmPct[k] = x; if (filmProg[k]) for (const cb of [...filmProg[k]]) cb(x); };
    if (filmURL[k]) { emit(1); if (onProgress && filmProg[k]) filmProg[k].delete(onProgress); return Promise.resolve(filmURL[k]); }
    const f = FILMS[k] || EXTRA[k]; if (!f || !KEY) return Promise.reject(new Error('locked'));
    if (filmP[k]) { if (filmFetchGen[k] !== (filmGen[k] || 0))   // released mid-fetch (stop during loading): this fetch will revoke itself, so a fresh play queues a fresh fetch behind it instead of inheriting a dead URL
        return filmP[k].catch(() => {}).then(() => film(k, onProgress));
      if (onProgress) filmP[k].finally(() => filmProg[k] && filmProg[k].delete(onProgress)); return filmP[k]; }
    const gen = filmGen[k] || 0; filmFetchGen[k] = gen;
    return filmP[k] = (async () => {
      const r = await fetch(new URL(f.url, new URL('.', HERE)).href); if (!r.ok) throw new Error('film ' + r.status);
      let buf;
      if (r.body && r.body.getReader) {
        // Stream into ONE preallocated buffer (midnight C): parts[] + copy
        // held ~3-4x file size at the midnight climax (62.8 MB film).
        const rd = r.body.getReader(); let got = 0;
        buf = new Uint8Array(Math.max(f.size + 12, 1024));
        for (;;) { const { done, value } = await rd.read(); if (done) break;
          if (got + value.length > buf.length) { const bigger = new Uint8Array(Math.max(buf.length * 2, got + value.length)); bigger.set(buf.subarray(0, got)); buf = bigger; }
          buf.set(value, got); got += value.length;
          emit(Math.min(.99, got / f.size)); }
        buf = buf.subarray(0, got);
      } else buf = new Uint8Array(await r.arrayBuffer());
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, KEY, buf.subarray(12));
      buf = null; // ciphertext releasable before the Blob copy: peak = plain + blob, not cipher + plain + blob
      const url = URL.createObjectURL(new Blob([pt], { type: 'video/mp4' }));
      if ((filmGen[k] || 0) !== gen) { try { URL.revokeObjectURL(url); } catch (e) {} return url; }   // released mid-fetch: never re-cache the decrypted blob
      emit(1);
      return filmURL[k] = url;
    })().finally(() => { filmP[k] = null; if (onProgress && filmProg[k]) filmProg[k].delete(onProgress); });
  }
  // full-screen player over the town; ✕ (or the end of the film) closes it and calls onClose
  function playFilm(k, onClose) {
    const f = FILMS[k]; if (!f) return false;
    const v = document.createElement('div');
    v.style.cssText = 'position:fixed;inset:0;z-index:40;background:#000;display:grid;place-items:center;color:#f6eee2;font:700 16px ' + SANS.replace(/"/g, "'");
    v.innerHTML = '<div class="xt-film-msg" style="text-align:center;line-height:1.9">《' + esc(f.title) + '》<br><span style="font-weight:400;font-size:14px;opacity:.75">影片準備中… <b>0%</b></span></div>' +
      '<button aria-label="關閉" style="position:absolute;top:max(12px,env(safe-area-inset-top));right:14px;z-index:2;width:44px;height:44px;border-radius:50%;border:0;background:rgba(255,255,255,.16);color:#fff;font:700 20px ' + SANS.replace(/"/g, "'") + '">✕</button>';
    document.body.appendChild(v);
    let shut = false; const vid = document.createElement('video');
    const close = () => { if (shut) return; shut = true; try { vid.pause(); } catch (e) {} vid.removeAttribute('src'); v.remove(); filmRelease(k); onClose && onClose(); };   // decrypted blob revoked on close, never held for the session
    v.querySelector('button').onclick = close;
    const pct = v.querySelector('b');
    film(k, x => { if (pct) pct.textContent = Math.round(x * 100) + '%'; }).then(url => {
      if (shut) return;
      vid.src = url; vid.controls = true; vid.playsInline = true; vid.setAttribute('playsinline', '');
      vid.style.cssText = 'width:100%;height:100%;object-fit:contain;background:#000';
      vid.onended = close; v.querySelector('.xt-film-msg').replaceWith(vid);
      const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {});   // blocked autoplay: the controls' play button is right there
    }).catch(() => { if (!shut) v.querySelector('.xt-film-msg').innerHTML = '影片沒載入成功<br><span style="font-weight:400;font-size:14px;opacity:.75">網路順一點再試一次</span>'; });
    return true;
  }

  /* ---------------- memory cards ---------------- */
  const seen = new Set();
  let stepsCardOwed = false;   // steps fired while locked: one-shot per session at the corner, so it is owed on unlock (mirror midnightCardOwed)
  function card(id, then, force) {
    if (!DATA) { if (id === 'steps' && !seen.has(id)) stepsCardOwed = true;   // midnight still runs now; the card itself is paid after unlock, never lost for the session
      if (id === 'midnight' && !seen.has(id)) midnightCardOwed = true;   // locked at 00:00: same-session unlock pays it too, not only a reload
      then && then(); return; }
    const m = DATA[id]; if (!m || (seen.has(id) && !force)) { if (id === 'steps' && seen.has(id)) stepsCardOwed = false; then && then(); return; }
    const p = $('div', 'mem-paper' + (id === 'steps' || id === 'dine' ? ' tilt-r' : ''));
    p.innerHTML = `<div class="mem-tape"></div>` +
      (m.photo ? `<div class="mem-photo"><img alt="" src="${m.photo}"><span>${esc(m.caption || '')}</span></div>` : '') +
      `<div class="mem-title">${esc(m.title)}</div><div class="mem-body">${esc(m.body)}</div><div class="mem-sign">— Frank</div><button class="mem-btn">${esc(m.button || '收下')}</button>`;
    const h = show(p, presented => { if (presented) { seen.add(id); if (id === 'steps') stepsCardOwed = false; } then && then(); },
      null, id === 'steps' || id === 'midnight' ? 20 : 10, 'card:' + id,
      id === 'midnight' ? () => seen.add(id) : null);   // midnight seen on PRESENT: a reload at 00:00 must not skip it forever (midnight itself persists first); other cards seen on close, dedupe while queued/open
    p.querySelector('button').onclick = () => h.close();
  }

  /* ---------------- menus ---------------- */
  const CAFE = [   // prices match the café wall board in street/src.html — keep the two in sync
    ['bar', '開心果杜拜巧克力', '外層是軟軟的棉花糖，裡面是酥脆的卡達伊菲和開心果醬', 'NT$180', 'bar'],
    ['cone', '開心果暴風雪', '冰淇淋拌進滿滿的開心果碎，倒過來也不會掉', 'NT$160', 'cone'],
    ['cup', '開心果拿鐵', '熱的，奶泡上撒一點開心果碎', 'NT$150', 'latte'],
    ['croissant', '開心果可頌', '剛出爐，切開是滿滿的開心果奶油', 'NT$120', 'croissant'],
    ['cup', '開心果熱可可', '冬天就是要熱熱的，上面一層開心果奶泡', 'NT$110', 'cocoa'],
    ['iced', '開心果美式', '冰美式上面一層開心果奶霜', 'NT$140', 'pame'],
    ['tira', '開心果提拉米蘇', '一層咖啡、一層開心果馬斯卡彭', 'NT$170', 'tira'],
    ['mac', '開心果馬卡龍', '一盤三顆，外脆裡軟', 'NT$90', 'mac']];
  function cafeMenu(onPick) {
    const p = $('div', 'mem-paper mem-menu mem-pist');
    p.innerHTML = `<div class="mem-tape"></div><div class="mem-kicker" style="text-align:center;color:#4a6a2a">Menu · 菜單</div><h2 class="pist-name">Pistachiola</h2>
      <div class="sub">開心果咖啡</div><div class="mem-hero">${HERO.cafe}</div><div class="mem-rule">${doodle.leaf}</div>` +
      CAFE.map(([d, n, t, price], i) => `<div class="mem-item" data-i="${i}">${doodle[d]}<div><div class="n">${n}</div><div class="d">${t} · ${price}</div></div></div>`).join('') +
      `<div class="mem-foot">想吃什麼就點，吃完還可以再點，今天 Frank 請客</div><button class="mem-btn ghost">合上菜單</button>`;
    let picked = false, dead = false, timer = 0;   // double-tap / tap-then-close must not fire the order twice (or after closing)
    const h = show(p, () => { dead = true; }, null, 0);
    p.querySelectorAll('.mem-item').forEach(el => el.onclick = () => { if (picked || dead) return; picked = true;
      el.classList.add('on'); const [, n, , price, key] = CAFE[+el.dataset.i];
      timer = setTimeout(() => { if (dead) return; h.close(true);
        if (onPick && onPick({ key, name: n, price }) !== false) say(`${n} ${price}，馬上來 · Coming right up`);
        else if (!onPick) say('坐下來再點 · Order once seated'); }, 260); });
    p.querySelector('.mem-btn').onclick = () => { picked = true; clearTimeout(timer); h.close(); };
  }
  let lastOrder = null;
  // Sydney chooses each course; Frank's vegetarian plate corresponds to her
  // pick (the authored 同一套，素食版), it is not a second independent order.
  const DINE = {
    starter: ['煙燻鮭魚', '布拉塔起司配番茄', '香煎干貝佐花椰菜泥'],
    soup: ['南瓜濃湯', '蘑菇濃湯', '法式洋蔥湯'],
    main: ['菲力牛排', '香煎鴨胸佐橙汁', '奶油蒜香龍蝦'],
    done: ['三分熟', '五分熟', '七分熟'],
    dessert: ['開心果提拉米蘇', '草莓千層', '巧克力熔岩蛋糕'],
    drink: ['熱紅酒', '氣泡葡萄汁', '熱蘋果香料茶'] };
  const frankFor = pick => ({
    starter: pick.starter === '香煎干貝佐花椰菜泥' ? '烤花椰菜佐堅果醬' : '布拉塔起司配番茄',
    soup: pick.soup,
    main: pick.main === '香煎鴨胸佐橙汁' ? '茄子帕瑪森' : pick.main === '奶油蒜香龍蝦' ? '松露野菇燉飯' : '蘑菇威靈頓',
    dessert: pick.dessert, drink: pick.drink });
  const HERO = { etoile: '<svg class="hero" viewBox="0 0 300 160" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#3d2219" stroke-linecap="round" stroke-linejoin="round"> <defs> <pattern id="eh1" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="3" stroke="#3d2219" stroke-width=".7"/></pattern> <pattern id="eh2" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-40)"><line x1="0" y1="0" x2="0" y2="2.2" stroke="#3d2219" stroke-width=".6"/></pattern> <radialGradient id="eglow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f3d58a" stop-opacity=".75"/><stop offset="1" stop-color="#f3d58a" stop-opacity="0"/></radialGradient> <clipPath id="ecl"><path d="M98 112c0-31 23-52 52-52s52 21 52 52z"/></clipPath> </defs> <circle cx="62" cy="40" r="26" fill="url(#eglow)" stroke="none"/><circle cx="238" cy="40" r="26" fill="url(#eglow)" stroke="none"/> <path d="M20 16c40 22 90 30 130 30s90-8 130-30" stroke-width="1.1"/> <g stroke-width=".8" fill="#3f6a4a"><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(30 18) rotate(-66)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(30 18) rotate(10)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(46 25) rotate(-60)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(46 25) rotate(16)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(62 31) rotate(-54)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(62 31) rotate(22)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(80 36) rotate(-49)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(80 36) rotate(27)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(98 40) rotate(-45)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(98 40) rotate(31)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(116 43) rotate(-42)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(116 43) rotate(34)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(132 45) rotate(-39)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(132 45) rotate(37)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(168 45) rotate(-37)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(168 45) rotate(39)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(184 43) rotate(-34)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(184 43) rotate(42)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(202 40) rotate(-31)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(202 40) rotate(45)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(220 36) rotate(-27)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(220 36) rotate(49)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(238 31) rotate(-22)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(238 31) rotate(54)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(254 25) rotate(-16)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(254 25) rotate(60)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(270 18) rotate(-10)"/><path d="M0 0c3-3.4 9-3.4 12 0-3 3.4-9 3.4-12 0z" transform="translate(270 18) rotate(66)"/></g> <g fill="#8c1d2a" stroke="none"><circle cx="44" cy="27" r="2.2"/><circle cx="81" cy="39" r="2.2"/><circle cx="121" cy="45.5" r="2.2"/><circle cx="179" cy="45.5" r="2.2"/><circle cx="219" cy="39" r="2.2"/><circle cx="256" cy="27" r="2.2"/></g> <path d="M150 46c-8-9-20-8-18 0s13 4 18 0zM150 46c8-9 20-8 18 0s-13 4-18 0z" stroke-width="1.1"/><path d="M146 50l-6 13M154 50l6 13" stroke-width="1.1"/><circle cx="150" cy="46.5" r="2.6" fill="#fbf7ee"/> <g stroke-width="1.1"> <path d="M56 54h12v58H56z"/><path d="M56 54h4v58h-4z" fill="url(#eh2)" stroke="none"/> <path d="M62 54v-5"/><path d="M62 49c-4-5-3-11 0-16 3 5 4 11 0 16z" fill="#f3d58a"/> <path d="M50 112h24l-3 5h-18z"/><path d="M48 122h28M53 117l-2 5M71 117l2 5"/><path d="M57 122c-4 8-10 10-14 11h38c-4-1-10-3-14-11" /> <path d="M232 54h12v58h-12z"/><path d="M240 54h4v58h-4z" fill="url(#eh2)" stroke="none"/> <path d="M238 54v-5"/><path d="M238 49c-4-5-3-11 0-16 3 5 4 11 0 16z" fill="#f3d58a"/> <path d="M226 112h24l-3 5h-18z"/><path d="M224 122h28M229 117l-2 5M247 117l2 5"/><path d="M233 122c-4 8-10 10-14 11h38c-4-1-10-3-14-11"/> </g> <g stroke-width="1.2"> <path d="M98 112c0-31 23-52 52-52s52 21 52 52z" fill="#fbf7ee"/> <g clip-path="url(#ecl)"><path d="M98 112c0-31 23-52 52-52 -18 8-30 26-32 52z" fill="url(#eh1)" stroke="none"/><path d="M178 112c0-20-6-36-18-46 22 6 40 24 42 46z" fill="url(#eh2)" stroke="none" opacity=".8"/></g> <path d="M118 78c6-7 14-11 22-12" stroke-width="2" stroke="#fbf7ee"/> <path d="M144 60c0-4 2.5-6.5 6-6.5s6 2.5 6 6.5" /><circle cx="150" cy="51" r="2.6" fill="#c8a45c"/> <path d="M86 112h128" stroke-width="1.4"/><path d="M90 116h120c-2 4-8 6-14 6H104c-6 0-12-2-14-6z" fill="url(#eh2)"/> </g> <path d="M14 134h272" stroke-width=".9"/><path d="M30 138h240" stroke-width=".5" stroke-dasharray="2 3"/> <g stroke-width=".8"><path d="M84 134l14-10M88 131l-2-5M92 128l-1-5M96 126l1-4M88 131l5 1M92 128l5 0M216 134l-14-10M212 131l2-5M208 128l1-5M204 126l-1-4M212 131l-5 1M208 128l-5 0"/><circle cx="100" cy="129" r="1.8" fill="#8c1d2a" stroke="none"/><circle cx="200" cy="129" r="1.8" fill="#8c1d2a" stroke="none"/></g> <g fill="#c8a45c" stroke="none"><path d="M150 146l1.4 3.4 3.6.2-2.8 2.3.9 3.5-3.1-2-3.1 2 .9-3.5-2.8-2.3 3.6-.2z"/></g> </svg>', cafe: '<svg class="hero" viewBox="0 0 300 150" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="#3a2a1a" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"> <defs><pattern id="ch1" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><line x1="0" y1="0" x2="0" y2="3" stroke="#3a2a1a" stroke-width=".7"/></pattern></defs> <ellipse cx="150" cy="96" rx="132" ry="40" fill="#dfe8c4" stroke="none" opacity=".7"/> <path d="M102 64h66l-6 50c-1 6-6 10-12 10h-30c-6 0-11-4-12-10z" fill="#fffaf0"/> <path d="M104 72h62l-1 8h-60z" fill="#a7c07a" stroke="none" opacity=".9"/> <path d="M102 64h66"/><path d="M168 78c14 0 18 8 16 15s-10 11-20 10" /> <g fill="#5a7a2a" stroke="none"><circle cx="118" cy="75" r="1.3"/><circle cx="128" cy="73.5" r="1"/><circle cx="139" cy="76" r="1.4"/><circle cx="149" cy="74" r="1"/><circle cx="158" cy="75.5" r="1.3"/></g> <path d="M106 82l9 32M114 82l4 18" stroke="#fff" stroke-width="2" opacity=".6"/> <path d="M86 124h100c-4 7-14 10-26 10h-48c-12 0-22-3-26-10z" fill="#fffaf0"/><path d="M96 128h80" stroke-width=".8" opacity=".5"/> <path d="M122 56c-5-7 4-11-1-20M136 54c-5-7 4-11-1-20M150 56c-5-7 4-11-1-20" stroke-width="1.2" opacity=".7"/> <path d="M196 112c4-16 20-26 38-26s32 10 36 24c-6 6-16 8-26 6-6 4-16 4-22 0-10 2-20 0-26-4z" fill="#e8b46a"/> <path d="M214 90c4 8 4 18 2 26M234 86c2 10 2 20 0 30M252 90c-2 8-2 16 0 24" stroke-width="1.1"/> <path d="M200 108c10 2 20 0 26-4M240 106c8 4 18 4 26 0" stroke-width=".9" opacity=".6"/> <path d="M208 96l6 10M246 94l-4 10" stroke="url(#ch1)" stroke-width="6" opacity=".35"/> <g stroke-width="1.2"><ellipse cx="54" cy="116" rx="10" ry="7" fill="#c9a77a" transform="rotate(-20 54 116)"/><path d="M47 114c4-5 10-6 14-3" stroke="#5a7a2a" stroke-width="2.4"/> <ellipse cx="72" cy="124" rx="9" ry="6.4" fill="#c9a77a" transform="rotate(15 72 124)"/><path d="M66 124c3-4 9-4 12-1" stroke="#5a7a2a" stroke-width="2.2"/> <ellipse cx="40" cy="128" rx="8" ry="5.6" fill="#c9a77a" transform="rotate(-5 40 128)"/> <path d="M60 96c10-10 22-10 30-2" stroke="#5a7a2a"/><path d="M60 96c4 6 2 12-4 14M76 88c4 6 4 12 0 16" stroke="#5a7a2a" stroke-width="1"/> <path d="M56 88c-6-8-2-16 8-18 2 8-2 14-8 18zM82 84c2-9 10-13 18-10-2 8-9 12-18 10z" fill="#a7c07a" stroke="#5a7a2a"/></g> <g transform="translate(250 54)"><path d="M-14 14c0-7 6-10 14-10s14 3 14 10z" fill="#b9d08c"/><path d="M-15 16h30" stroke-width="2.6" stroke="#f3ead2"/><path d="M-14 18c0 6 6 8 14 8s14-2 14-8z" fill="#b9d08c"/> <path d="M-12 -4c0-6 5-9 12-9s12 3 12 9z" fill="#e7a6a6"/><path d="M-13 -2h26" stroke-width="2.4" stroke="#f3ead2"/><path d="M-12 0c0 5 5 7 12 7s12-2 12-7z" fill="#e7a6a6"/></g> <g stroke="#7a9a4a" stroke-width="1.2"><path d="M30 60v8M26 64h8M268 30v6M265 33h6M190 40v6M187 43h6"/></g> </svg>' };   // Frank 12/24: richer menus, one big engraved drawing on top
  const dill = {
    bread: '<svg viewBox="0 0 64 34" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M10 26c-2-9 6-15 18-15s19 5 18 14c-.2 2-2 3-4 3H14c-2 0-3.6-.6-4-2z"/><path d="M19 14c1 3 0 6-2 8M28 12c1 3 0 7-2 9M37 13c1 3 0 6-2 8"/><path d="M47 27h11l-1.5-5h-8z"/><path d="M49 22c1-2 6-2 7 0"/></svg>',
    entree: '<svg viewBox="0 0 64 34" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><ellipse cx="32" cy="24" rx="26" ry="6.5"/><ellipse cx="32" cy="23.5" rx="18" ry="4" opacity=".6"/><path d="M20 21c5-6 15-7 22-3-6 5-15 6-22 3z"/><path d="M42 18l5-3v8z"/><path d="M28 17c2-4 6-6 9-5"/><circle cx="24" cy="19.5" r=".7" fill="#b08a46"/></svg>',
    potage: '<svg viewBox="0 0 64 34" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M12 18h40c0 8-9 13-20 13S12 26 12 18z"/><path d="M8 18h48"/><path d="M26 31h12"/><path d="M25 13c-2-3 2-5 0-8M32 13c-2-3 2-5 0-8M39 13c-2-3 2-5 0-8" opacity=".7"/><path d="M47 22l9-12"/><ellipse cx="57.5" cy="8.5" rx="2" ry="3" transform="rotate(35 57.5 8.5)"/></svg>',
    plat: '<svg viewBox="0 0 64 34" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M8 28h48"/><path d="M12 28c0-11 9-18 20-18s20 7 20 18"/><path d="M18 22c2-5 6-8 11-9" opacity=".6"/><circle cx="32" cy="7.5" r="2.2"/><path d="M30 10h4"/></svg>',
    dessert: '<svg viewBox="0 0 64 34" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M18 28l12-17 18 9v8z"/><path d="M18 28h30"/><path d="M22 23h26M26 17.5l22 4.5" opacity=".6"/><path d="M30 11l18 9"/><ellipse cx="37" cy="10" rx="3.2" ry="2" transform="rotate(-20 37 10)"/><path d="M38.5 8.5c1.5-2 3-2.5 4-2"/></svg>',
    boisson: '<svg viewBox="0 0 64 34" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M20 6h10c0 7-2 11-5 11s-5-4-5-11z"/><path d="M25 17v11M21 28h8"/><path d="M34 6h10c0 7-2 11-5 11s-5-4-5-11z"/><path d="M39 17v11M35 28h8"/><path d="M21 10c2 1 6 1 8 0M35 10c2 1 6 1 8 0" opacity=".6"/><path d="M32 2v2.5M29.5 3.2l1.4 1.6M34.5 3.2l-1.4 1.6"/></svg>',
    sprig: '<svg viewBox="0 0 64 22" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M8 14c14-6 34-6 48 0"/><path d="M16 11.5c-1-3 1-5 3-6M22 10c0-3 2-5 4-5.5M38 10c0-3-2-5-4-5.5M44 11.5c1-3-1-5-3-6" /><path d="M16 11.5c-3 0-5 2-5 4M44 11.5c3 0 5 2 5 4" opacity=".7"/><path d="M32 3l1.2 3 3.2.2-2.5 2 .8 3.1L32 9.6l-2.7 1.7.8-3.1-2.5-2 3.2-.2z" fill="#c8a45c" stroke="none"/></svg>',
    leaf: '<svg viewBox="0 0 64 26" stroke="#b08a46" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M18 20c8-1 20-6 28-15"/><path d="M26 17c-1-4 2-8 6-9-1 4-3 7-6 9zM34 13c0-4 3-7 7-7-1 4-4 6-7 7zM30 18c4 1 8 0 10-3-4 0-7 1-10 3z"/></svg>',
  };
  function dineMenu() {
    const pick = { starter: DINE.starter[0], soup: DINE.soup[0], main: DINE.main[0], done: '五分熟',
      dessert: DINE.dessert[0], drink: DINE.drink[0] };
    for (const k of Object.keys(DINE))   // a stale pick from an older menu never re-enters
      if (lastOrder && DINE[k].includes(lastOrder[k])) pick[k] = lastOrder[k];
    const opts = k => `<div class="mem-opts" data-k="${k}">` +
      DINE[k].map(v => `<button type="button">${v}</button>`).join('') + '</div>';
    const p = $('div', 'mem-paper mem-menu mem-dine');
    p.innerHTML = `<div class="mem-kicker">Menu de Noël</div><div class="mark">ÉTOILE<i>✦</i></div><h2>聖誕晚宴</h2>
      <div class="sub">Christmas Eve · 為 Sydney 準備</div><div class="ill top hero-w">${HERO.etoile}</div>
      <div class="mem-course"><div class="ill">${dill.bread}</div><div class="k">Amuse-bouche<b>餐前</b></div><div><div class="n">熱麵包</div><div class="d">配松露奶油</div></div></div>
      <div class="mem-course"><div class="ill">${dill.entree}</div><div class="k">Entrée<b>前菜</b></div>${opts('starter')}</div>
      <div class="mem-course"><div class="ill">${dill.potage}</div><div class="k">Potage<b>湯</b></div>${opts('soup')}</div>
      <div class="mem-course"><div class="ill">${dill.plat}</div><div class="k">Plat<b>主菜</b></div><div><div class="d">Frank 的素食版會跟著你的選擇</div></div>${opts('main')}<div class="mem-opts" data-k="done" data-done-row>${DINE.done.map(v => `<button type="button">${v}</button>`).join('')}</div></div>
      <div class="mem-course"><div class="ill">${dill.dessert}</div><div class="k">Dessert<b>甜點</b></div><div><div class="d">你愛的開心果，晚餐也要有</div></div>${opts('dessert')}</div>
      <div class="mem-course"><div class="ill">${dill.boisson}</div><div class="k">Boisson<b>飲品</b></div><div><div class="d">兩人份</div></div>${opts('drink')}</div>
      <div class="mem-rule">✦</div>
      <div class="mem-course"><div class="ill">${dill.leaf}</div><div class="k">Pour Frank<b>同一套，素食版</b></div><div><div class="f" data-frank-line></div></div></div>
      <div class="mem-foot">雙人套餐 NT$2,880 · Frank 請客</div>
      <button class="mem-btn">就這樣點</button><button class="mem-btn ghost">再看看</button>`;
    const refresh = () => {
      p.querySelectorAll('.mem-opts').forEach(g => g.querySelectorAll('button').forEach(b =>
        b.classList.toggle('on', b.textContent === pick[g.dataset.k])));
      const doneRow = p.querySelector('[data-done-row]');
      if (doneRow) doneRow.style.display = pick.main === '菲力牛排' ? '' : 'none';   // doneness only exists for the steak
      const f = frankFor(pick);
      p.querySelector('[data-frank-line]').textContent =
        `${f.starter} · ${f.soup} · ${f.main} · ${f.dessert} · ${f.drink}`;
    };
    p.querySelectorAll('.mem-opts').forEach(g => g.querySelectorAll('button').forEach(b => b.onclick = () => {
      pick[g.dataset.k] = b.textContent; refresh(); }));
    refresh();
    let dead = false; const h = show(p, () => { dead = true; }, null, 0), [ok, later] = p.querySelectorAll('.mem-btn');
    ok.onclick = () => { if (dead) return; const f = frankFor(pick);
      lastOrder = { ...pick, frank: f }; h.close(true);
      setTimeout(() => document.dispatchEvent(new CustomEvent('xt-dine-order')), 0);   // Frank 12/22: picking the menu calls the waiter over for the order (one less tap)
      say(`Sydney：${pick.starter}、${pick.soup}、${pick.main === '菲力牛排' ? pick.done + '的菲力牛排' : pick.main}、${pick.dessert}、${pick.drink}。Frank：素食版，${f.starter}、${f.soup}、${f.main}、${f.dessert}、${f.drink} · 點好了`); };
    later.onclick = () => { if (dead) return; lastOrder = null; h.close(); };   // 再看看 cancels any earlier pick: a stale order is never served
  }

  /* ---------------- midnight ---------------- */
  let midnight = false, midnightBusy = false, midnightCardOwed = false; const midnightPending = [];
  // after = at the 00:00 flip (fireworks, visible around the translucent clock);
  // done = after the midnight card closes (tour teleports only then, never under the veil)
  function goMidnight(after, done) {
    if (midnight) { after && after();
      if (midnightCardOwed && DATA && DATA.midnight && !seen.has('midnight')) { midnightCardOwed = false; card('midnight', done); }
      else done && done(); return; }
    if (midnightBusy) { midnightPending.push([after, done]); return; }   // never drop a caller's done (tour would hang)
    midnightBusy = true;
    const w = $('div', 'mem-clock'); w.innerHTML = '<div class="t">23:59:55</div><div class="d">12 月 25 日 · 聖誕快樂</div>';
    const t = w.querySelector('.t'); let h = null;
    h = show(w, null, 'clock', 25, 'midnight-clock', () => {
    // hush + night phase only once the clock is actually on screen, not
    // while it queues behind a steps/lock card she is still reading.
    // Deadline-based tick: a backgrounded/locked phone throttles intervals,
    // so count from Date.now(), never by incrementing per tick.
    document.dispatchEvent(new CustomEvent('xt-countdown'));
    const t0 = Date.now();
    const tick = setInterval(() => { const s = 55 + Math.floor((Date.now() - t0) / 1000);
      if (s < 60) { t.textContent = '23:59:' + s; return; }
      clearInterval(tick); t.textContent = '00:00:00'; w.classList.add('done'); midnight = true;
      document.dispatchEvent(new CustomEvent('xt-midnight'));
      after && after();   // bursts NOW, around the clock
      for (const [a] of midnightPending) a && a();
      setTimeout(() => { midnightBusy = false;
        const afterCard = () => { if (!window.__fwCornerPending) say('午夜場要開始了 · The midnight show'); done && done();   // corner show pending: said when the fireworks end (src xt-corner-show-end)
          for (const [, d] of midnightPending.splice(0)) d && d(); };
        h.close(true); afterCard();   // Frank 2026-12-23: the midnight note is the cinema stop's popup now (invite card, after the golden ! card closes), not at the clock
      }, 3000); }, 200); });   // 3.0 s: burst life 2.6 s + stagger tail stays visible before the card
  }
  // steps card fired while locked (or reload while still locked): owed
  // once the vault opens and she is free (never over tour/handhold/a sequence)
  let stepsPayIv = null;
  function payStepsCard() {
    if (!stepsCardOwed || !DATA || !DATA.steps || seen.has('steps') || stepsPayIv) return;
    stepsPayIv = setInterval(() => { const l = document.getElementById('load');
      if (seen.has('steps')) { stepsCardOwed = false; clearInterval(stepsPayIv); stepsPayIv = null; return; }
      if (window.__town && window.__town.pos && (!l || l.classList.contains('off')) && !busy() && !open) {
        clearInterval(stepsPayIv); stepsPayIv = null; stepsCardOwed = false; card('steps'); } }, 600);
  }
  // reload at/after 00:00 before the card was presented: midnight persisted
  // but seen did not, so the card is owed once the vault opens and she is free
  let midnightPayIv = null;
  function payMidnightCard() {
    if (!midnightCardOwed || !DATA || !DATA.midnight || seen.has('midnight') || midnightPayIv) return;
    midnightPayIv = setInterval(() => { const l = document.getElementById('load');
      if (seen.has('midnight')) { midnightCardOwed = false; clearInterval(midnightPayIv); midnightPayIv = null; return; }
      if (window.__town && window.__town.pos && (!l || l.classList.contains('off')) && !busy() && !open) {
        clearInterval(midnightPayIv); midnightPayIv = null; midnightCardOwed = false; card('midnight'); } }, 600);
  }

  /* ---------------- watching where she walks ---------------- */
  setInterval(() => {
    const T = window.__town; if (!T || !T.pos) return; const [x, y, z] = T.pos();
    // Frank 2026-12-23 entry notes: one note per store, shown on walking IN (not on sitting
    // down; Étoile keeps its own sit-down note 'dine'). Only for the stop that is current on the
    // invite card, so wandering in early never spends the note; once per session (seen).
    if (!DATA || open || busy() || !T.inShop) return;
    const cur = window.__invite && __invite.state && __invite.state.mode ? (window.__inviteCurrentId || '-') : null;   // Frank 12/23: date over (no current stop) -> no shop note
    for (const [shop, stop] of ENTRY) {
      const id = 'in_' + stop; if (!DATA[id] || seen.has(id) || (cur !== null && cur !== stop)) continue;
      if (T.inShop(shop)) { card(id); break; } }
  }, 500);
  const ENTRY = [['cafe', 'cafe'], ['booth', 'booth'], ['sushi', 'sushi'], ['plush', 'plush'], ['fashion', 'fashion'], ['bags', 'fashion'],
    ['bake', 'bake'], ['tea', 'tea'], ['dine', 'dine'], ['flowers', 'flowers'], ['wrap', 'hotpot']];

  // ask once, as soon as the town has loaded; a returning visit on the same phone opens by itself
  (async () => {
    if ((await tryStoredKey()) === 'ok') return;
    try { const k = localStorage.getItem(KEEP); if (k && (await tryCode(k)) === 'ok') return; } catch (e) {} // legacy plaintext migrates to CryptoKey + is deleted in tryCode
    const wait = setInterval(() => { const l = document.getElementById('load'); if (window.__town && window.__town.pos && (!l || l.classList.contains('off')) && !busy()) { clearInterval(wait);
      setTimeout(function retry() {   // recheck at fire time: anything started in the 2.6 s (tour tap, handhold) must not get the veil on top of it
        if (busy() || open || (window.__inviteOpening && (retry._t = retry._t || Date.now(), Date.now() - retry._t < 75000))) { setTimeout(retry, 600); return; }   // Frank: password only once entry camera rotation is done (30s safety: stuck flag never blocks veil forever)
        lock(); }, 2600); } }, 300); // let the spawn vista land first
  })();

  window.MEM = {
    lock, card, gallery, photos: id => (DATA && DATA[id] && DATA[id].photos) || null, poster: k => (POSTERS && POSTERS[k]) || null, films: () => Object.keys(FILMS), filmReady: () => !!KEY, filmTitle: k => FILMS[k] && FILMS[k].title, filmSub: k => FILMS[k] && FILMS[k].sub, film, filmCached: k => filmURL[k] || null, filmRelease, playFilm,
    get relockVisible() { return !!relockBtn; }, menu: (k, cb) => (k === 'cafe' ? cafeMenu(cb) : dineMenu()), midnight: goMidnight,
    clearOrder: () => { lastOrder = null; },   // the waiter consumes the pick at the order beat
    // refresh recovery (xt-state-v1 in src.html): seen cards + midnight, no replay
    snapshot: () => ({ seen: [...seen], midnight, stepsOwed: stepsCardOwed && !seen.has('steps') }),
    restore: s => { if (!s || typeof s !== 'object') return;
      for (const id of Array.isArray(s.seen) ? s.seen : []) if (typeof id === 'string') seen.add(id);   // corrupt seen must not throw and abort the town's pos/tour restore behind it
      if (s.stepsOwed && !seen.has('steps')) { stepsCardOwed = true; payStepsCard(); }   // reload while still locked: paid on unlock (decryptWith re-calls payStepsCard)
      if (s.midnight && !midnight) { midnight = true;
        document.dispatchEvent(new CustomEvent('xt-midnight')); } },
    get unlocked() { return !!DATA; }, get isMidnight() { return midnight; }, get order() { return lastOrder; }
  };
})();
