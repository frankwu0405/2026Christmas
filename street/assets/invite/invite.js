/* Festive invitation card (Frank direction 2026-12-21): ever-updating schedule
   clues only, light/easy; dialogue spoken by Frank via subtitle bar.
   Assets/spec: Claude invite-pack README v2. Shop notes untouched.
   Grade (Frank 2026-12-22): 4 questions, then ONE score Sydney enters
   herself (no preset choices); Frank's reply changes by score range. */
(function () {
  'use strict';
  if (/[?&]role=frank\b/.test(location.search)) return; // Sydney's card; Frank joins via link
  var BASE = (document.currentScript && document.currentScript.src || '').replace(/invite\.js.*$/, '');
  var LONG = [
    { id:'cafe', lure:'好香喔，你有聞到嗎？這個味道是...開心果！', tease:'整座小鎮最早醒來的地方。門一開，整條街都是開心果的香味，聽說每天早上都大排長龍。不過今天為了你留了一個座位喔!', hint:'離拱門不遠，往大樹方向走一下，綠綠的招牌、聞得到開心果香那間', place:'Pistachiola（開心果咖啡）', task:'選個喜歡的開心果甜點吧!', at:[-13.8,-1.8,Math.PI/2,.04], frank:[-12.9,-2.7] },
    { id:'booth', lure:'喀擦! 我們的下一站是...', tease:'Photo...pictur...ism? 這個不是那家有很多韓團聯名的拍貼機店嗎? 聽這裡的人說這家好像不太一樣，他們的牆上永遠只有兩個明星的照片。一起去瞧瞧吧~', hint:'離拱門不遠，往大樹方向走一下，閃光燈會啪的一聲那裡', place:'picturism', task:'留下一張兩人的拍貼', at:[13.8,-3.7,-Math.PI/2,.04], frank:[12.9,-4.6] },
    { id:'sushi', lure:'轉轉轉~ 轉的是盤子軌道 還是扭蛋機呢?', tease:'哇!さくら寿司 聽起來就很漂亮。不過，怎麼感覺招牌像抄襲了誰?暫時想不起來了。算了，希望他們有好吃的玉米軍艦跟焦糖鮭魚肚~', hint:'往大樹方向走，盤子轉呀轉、招牌寫著 SAKURA 那間', place:'SAKURA さくら寿司', task:'吃幾盤壽司，扭蛋看看今天抽到誰', at:[-13.8,-17.6,Math.PI/2,.04], frank:[-12.9,-18.5] },
    { id:'plush', lure:'一隻、兩隻、三隻...怎麼全都是狗!', teaseShort:'這座小鎮裡有一個你全台灣都找不到的地方，那就是 全 部 都 是 帕 恰 狗 的店!! 從左邊到右邊，從地板到天花板，全部都是你的!(恩，不用留給別的客人沒關係)', tease:'剛剛在壽司店抽到小狗了開心吧~ 還沒完呢。這座小鎮裡有一個你全台灣都找不到的地方，那就是 全 部 都 是 帕 恰 狗 的店!! 從左邊到右邊，從地板到天花板，全部都是你的!(恩，不用留給別的客人沒關係)', hint:'往大樹方向一直走，小狗在那邊等你', place:'Pochacco House（小狗玩偶屋）', task:'獵狗行動開始!', at:[-13.8,-27.8,Math.PI/2,.04], frank:[-12.7,-29.9] },
    { id:'fashion', lure:'買了小狗，接著要買...', tease:'小鎮裡也有精品店喔!(應該不是盜版吧?)等等去之前可以在廣場找找置物櫃，不然我的手上都是東西，等等就不能再幫你拿瞜~', teaseShort:'小鎮裡也有精品店喔!(應該不是盜版吧?)等等去之前可以在廣場找找置物櫃，不然我的手上都是東西，等等就不能再幫你拿瞜~', hint:'往大樹方向走，櫥窗裡都是衣服跟包包那間', place:'NO AIR SPACE／DIORE', task:'幫你挑衣服或包包，算我的!', at:[13.8,-28.2,-Math.PI/2,.04], frank:[12.9,-29.1] },
    { id:'bake', lure:'買東買西...該來動動手喽', tease:'不想自己做，那就來 別人做 吧!(其實還是要自己做啦)小鎮專屬的烘焙俱樂部，聽說烤出來的比 自己做 的好吃~', hint:'往大樹方向走，過了衣服店再往前，烤箱暖暖的味道那間', place:'別人做烘焙聚樂部', task:'一起做手做點心', at:[-13.8,-44.2,Math.PI/2,.04], frank:[-12.9,-45.1] },
    { id:'tea', lure:'口好渴喔，來去買杯喝的吧!', tease:'清心齊全是什麼鬼啦!這個小鎮裡不要都一堆盜版的東西ㄟ。找找看綠色招牌吧，應該就在附近。', hint:'往大樹方向走，聞得到珍珠奶茶香那間', place:'清心齊全', task:'買杯飲料邊走邊喝', at:[13.8,-52.2,-Math.PI/2,.04], frank:[12.9,-53.1] },
    { id:'dine', lure:'肚子餓了，今天吃什麼呢...?', tease:'晚餐時間到喽!這座小鎮最有名的就是這家Étoile餐廳。聽說真的有5 star michelin 還有現場演奏ㄟ，一起去看看吧!', hint:'往大樹方向走，聽得到鋼琴聲那間', place:'Étoile（星光餐廳）', task:'一起去吃fine dining.', at:[-13.4,-57.7,Math.PI/2,.04], frank:[-12.5,-58.6] },
    { id:'flowers', lure:'完美的約會怎麼能少了...', tease:'一束花~前面不遠處有一家鎮上唯一的小花店。聽說都是新鮮現採的，很香喔!來去看看吧~', hint:'往大樹方向走，過了餐廳再往前，花香最濃那間', place:'花店', task:'一起去挑一束花', at:[13.8,-63.7,-Math.PI/2,.04], frank:[12.9,-64.6] },
    { id:'tree', lure:'買到花了，那...', lureShort:'東西都買到了，那...', tease:'接下來的這個地方就比較不一樣了，是真的一起去過的喔! 考考你能不能在這座小鎮裡找到這個地方~👀', hint:'過了最大那棵樹再一直往前走，走到底的階梯那裡', place:'大樹＋我們的角落', task:'去我們的角落看看吧!', at:[22.3,-128.6,.06,-.20], frank:[21.4,-127.9], lift:1.2 },
    { id:'film', lure:'午夜12點的鐘聲響起...', tease:'相信你剛剛應該有偷偷喵到影城吧。有一些...挺有趣的海報哈哈哈，等等一起上樓看看吧。', hint:'過了大樹再往前一點，聞得到爆米花香那裡', place:'星光影城 · 午夜場', task:'看一場電影，記得要買爆米花!', at:[-18.6,-79.8,0,.05], frank:[-17.6,-79.0], mid:1 },
    { id:'hotpot', lure:'看完電影，好像又餓了...', tease:'看這個店名你應該就知道了吧哈哈，你最愛(?)的兩間店。小鎮裡這個時間幾乎大家都關門了，只有這間火鍋店才剛剛開始營業。', hint:'從影城往拱門方向走一點，火鍋熱氣冒出來那間', place:'豆裡撈 Dollarlao', task:'吃完火鍋再回家', at:[13.2,-72.6,-Math.PI/2,.04], frank:[12.7,-73.6], mid:1 }
  ];
  var SHORT_IDS = ['plush','fashion','tree','film','hotpot'];
  /* Persistence (Frank 2026-12-22: schedule progress lost on refresh while
     player position survived). Position rides xt-state-v1, rewritten every
     2 s + pagehide, so its last write is almost always flushed to disk;
     the card saved ONLY at the completion instant, one localStorage write
     a crash / tab eviction / instant refresh could still lose, with no
     pagehide or periodic re-save behind it. Now the card state is
     rev-versioned and kept in THREE places, newest rev wins on load:
     xt-invite-v1 (primary), a mirror inside xt-state-v1 (src saveState,
     the blob that demonstrably survives), and an IndexedDB record
     (tx-commit durable, epoch-tagged so ?fresh invalidates it even if
     deleteDatabase is blocked). Every save also re-writes on pagehide /
     visibility-hidden / a 5 s heartbeat, and important transitions force
     an immediate xt-state mirror via __xtSave. A stale tab (lower rev,
     or pre-?fresh epoch) can never clobber a newer record in any store. */
  function blankState(){ return { mode:null, done:{}, midnight:false, graded:false, seenDay:null, handed:false, pendingCheck:false }; }
  function revOf(s){ return s && Number.isFinite(s.rev) ? s.rev : 0; }
  function bodyOf(s){ var o = Object.assign({}, s); delete o.rev; delete o.t; return JSON.stringify(o); }
  var state = blankState();
  try { var saved = JSON.parse(localStorage.getItem('xt-invite-v1') || 'null'); if (saved) state = Object.assign(blankState(), saved); } catch (e) {}
  try { var blob = JSON.parse(localStorage.getItem('xt-state-v1') || 'null');
    if (blob && blob.v === 1 && blob.invite && Number.isFinite(blob.t) &&
        blob.t <= Date.now() + 300e3 && Date.now() - blob.t < 12 * 3600e3 &&
        revOf(blob.invite) > revOf(state)) state = Object.assign(blankState(), blob.invite);
  } catch (e) {} // mirror only inside the blob's own 12 h life; xt-invite-v1 itself never expires
  if (!state.done || typeof state.done !== 'object') state.done = {};
  var returning = !!state.mode;
  if (!returning && !state.handed) window.__inviteOpening = true; // password veil waits until rotation done (Frank 2026-12-21)
  var lastBody = bodyOf(state), lastMirror = 0;
  function idbOp(mode, fn){
    return Promise.race([new Promise(function(res){ try {
      var rq = indexedDB.open('xt-invite-v1', 1);
      rq.onupgradeneeded = function(){ rq.result.createObjectStore('k'); };
      rq.onerror = function(){ res(null); };
      rq.onblocked = function(){ res(null); };
      rq.onsuccess = function(){ var db = rq.result; try {
        var tx = db.transaction('k', mode), out = fn(tx.objectStore('k'));
        tx.oncomplete = function(){ try { db.close(); } catch(e){} res(out && out._v !== undefined ? out._v : null); };
        tx.onerror = tx.onabort = function(){ try { db.close(); } catch(e){} res(null); };
      } catch(e){ try { db.close(); } catch(_){} res(null); } };
    } catch(e){ res(null); } }), new Promise(function(res){ setTimeout(function(){ res(null); }, 1500); })]);
  }
  function idbPut(){
    var rec = { epoch: window.__xtFreshEpoch || '', state: JSON.parse(JSON.stringify(state)) };
    idbOp('readwrite', function(st){ var box = {}; var g = st.get('state');
      g.onsuccess = function(){ var cur = g.result;
        if (!cur || cur.epoch !== rec.epoch || revOf(cur.state) <= revOf(rec.state)) st.put(rec, 'state'); };
      return box; }); // conditional in one tx: a stale tab never overwrites a newer rev
  }
  var idbSettled = false, idbWait0 = Date.now();
  idbOp('readonly', function(st){ var box = {}; var g = st.get('state');
    g.onsuccess = function(){ box._v = g.result || null; }; return box; }).then(function(rec){
    idbSettled = true;
    if (rec && rec.epoch === (window.__xtFreshEpoch || '') && rec.state && revOf(rec.state) > revOf(state)) {
      state = Object.assign(blankState(), rec.state);
      if (!state.done || typeof state.done !== 'object') state.done = {};
      returning = !!state.mode; revealedOnce = !!state.mode;
      if (returning || state.handed) window.__inviteOpening = false;
      if (window.__invite) __invite.state = state;
      lastBody = bodyOf(state); save(); // heal the localStorage copies from the surviving record
      try { syncMini(); render({ scrollToCurrent:true }); } catch(e){}
    }
  });
  function save(force){
    if (window.__xtStaleTab) return;
    try { if ((localStorage.getItem('xt-fresh-epoch')||'') !== (window.__xtFreshEpoch||'')) { window.__xtStaleTab = true; return; } } catch(e){}
    var body = bodyOf(state), changed = body !== lastBody;
    if (changed) { state.rev = revOf(state) + 1; state.t = Date.now(); lastBody = body; }
    try { var cur = JSON.parse(localStorage.getItem('xt-invite-v1') || 'null');
      if (!cur || revOf(cur) <= revOf(state)) localStorage.setItem('xt-invite-v1', JSON.stringify(state));
    } catch(e){ try { localStorage.setItem('xt-invite-v1', JSON.stringify(state)); } catch(_){} }
    if (changed) idbPut();
    if (window.__xtSave && (force || Date.now() - lastMirror > 1500)) {
      lastMirror = Date.now(); try { __xtSave(); } catch(e){} }
  }
  setInterval(function(){ save(); }, 5000); // heartbeat re-write: a lost first write gets flushed by a later one
  addEventListener('pagehide', function(){ save(true); });
  document.addEventListener('visibilitychange', function(){ if (document.hidden) save(true); });
  addEventListener('storage', function(e){ // another tab progressed: adopt, never fight it
    if (e.key !== 'xt-invite-v1' || !e.newValue) return;
    try { var s = JSON.parse(e.newValue);
      if (s && revOf(s) > revOf(state)) { state = Object.assign(blankState(), s);
        if (!state.done || typeof state.done !== 'object') state.done = {};
        returning = !!state.mode; revealedOnce = !!state.mode;
        if (window.__invite) __invite.state = state;
        lastBody = bodyOf(state); try { syncMini(); render({ scrollToCurrent:true }); } catch(_){} }
    } catch(_){}
  });
  // Opening music floor (src SFX.openingHold): starts in the opening zoom
  // pan, continues through handover + this tutorial even outside the arch
  // (sole exception); released when the tutorial ends, after which exiting
  // the arch fades on the spatial gradient as before. Wiring only.
  function openingMusic(on, phase, tries){ try { if (window.__sfx && __sfx.openingHold) __sfx.openingHold(on, phase);
    else if (on && (tries || 0) < 10) setTimeout(function(){ openingMusic(on, phase, (tries || 0) + 1); }, 600); } catch(e){} } // module/SFX may lag boot; engage retries ~6 s, release is a no-op without it
  function stops(){ var list = state.mode === 'short' ? LONG.filter(function(s){return SHORT_IDS.indexOf(s.id)>=0;}) : LONG.slice();
    if (state.mode === 'short' && state.extended) { var from = state.extendFrom || 0;   // Frank 12/23: 還想逛 adds the stops AHEAD of her, never sends her back to the café
      list = LONG.filter(function(s, i){ return i >= from || SHORT_IDS.indexOf(s.id) >= 0 || state.done[s.id]; }); }
    return list.filter(function(s){ return !s.mid || state.midnight; }); }
  function current(){ var c = stops().filter(function(s){ return !state.done[s.id]; })[0] || null;
    // P0 soft-lock: fireworks complete the tree stop before midnight, and the
    // midnight stops are hidden until then -- current went null, the card had
    // no next clue and the corner never triggered midnight. Tree done but not
    // yet midnight: the corner IS the next clue (tree page, task = sit there).
    if (!c && state.mode && state.done.tree && !state.midnight)
      c = stops().filter(function(s){ return s.id === 'tree'; })[0] || null;
    window.__inviteCurrentId = c && c.id; return c; }
  function allDone(){ return state.mode && state.midnight && !current(); }
  var nearSaid = {};
  function syncGuide(){
    // Frank 2026-12-21: shop NAME told, location not told. No golden glow
    // guiding her door to door; she wanders and finds it herself.
    if (window.__town && __town.guide) __town.guide(null);
  }
  function sayHint(prefix){
    var cur = current(); if (!cur) return;
    frankSay((prefix || '') + '下一站是' + cur.place + '喔，' + cur.task);
  }
  /* Lost-player escalation (inspector P1): the stop's own hint field, spoken
     by Frank after ~90 s on one stop or 2 card opens (again, warmer, at
     ~4 min / 4 opens). A >30 min wall-clock gap resets the clock. Still NO glow and NO teleport button (Frank design):
     she finds it herself, just with a nudge. Deferred while the card/grade
     is open or a cine/veil owns the screen; the 15 s tick fires it after. */
  function hintCur(){
    if (!state.mode || state.pendingCheck || allDone()) return null;
    var cur = current(); if (!cur) return null;
    if (state.hintFor !== cur.id) { state.hintFor = cur.id; state.hintSince = Date.now();
      state.hintOpens = 0; state.hintStage = 0; save(); }
    return cur;
  }
  function checkHint(){
    var cur = hintCur(); if (!cur || !cur.hint) return;
    if (root.classList.contains('on') || grade.classList.contains('on') || blocked()) return;
    var mins = (Date.now() - (state.hintSince || Date.now())) / 60000, opens = state.hintOpens || 0;
    if (mins > 30) { state.hintSince = Date.now(); state.hintOpens = 0; state.hintStage = 0; save(); return; } // stale clock (crash/return next session): the wall-clock gap is not time spent lost on this stop
    var stage = (mins >= 4 || opens >= 4) ? 2 : (mins >= 1.5 || opens >= 2) ? 1 : 0; // first nudge ~90 s / 2 opens (midnight inspectors: 3 min is 10% of the short date)
    if (stage <= (state.hintStage || 0)) return;
    state.hintStage = stage; save();
    frankSay(stage === 1 ? '找不到喔? ' + cur.hint + '，慢慢找就好~'
      : '還是找不到的話，' + cur.hint + '。門口照片再看一眼，應該就在附近喔~');
  }
  function noteCardOpen(){
    if (!state.tutorialDone) return; // tutorial opens are teaching, not lost
    var cur = hintCur(); if (!cur) return;
    state.hintOpens = (state.hintOpens || 0) + 1; save(); checkHint();
  }
  // Frank 2026-12-23 (item 2): the delayed lost-player hint dialogue is removed entirely.
  // setInterval(checkHint, 15000);
  /* Opening movement/action teaching: one Frank line + action-tab pulse the
     first time the card is put away after the tutorial (never mid-card). */
  function teachMove(){
    if (state.moveTaught) return;
    state.moveTaught = 1; save();
    var coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    // Frank 2026-12-23 (item 10): the movement tutorial line is deleted; the action-tab pulse stays
    if (window.__pulseActTab) __pulseActTab();
  }

  /* ---- Frank subtitle bar ---- */
  var sayEl = document.createElement('div'); sayEl.id = 'frank-say';
  sayEl.innerHTML = '<img alt="" src="' + BASE + 'frank-head-288.png"><div class="who">Frank</div><div class="line"></div>';
  document.body.appendChild(sayEl);
  var sayQueue = [], sayTimer = null;
  function blocked(){
    if (document.body.classList.contains('cine')) return true;
    if (window.__inviteBlock) return true;
    var els = document.querySelectorAll('#cred.on, .mem-veil, [data-mem-overlay]');
    for (var i=0;i<els.length;i++) if (els[i].offsetParent !== null || getComputedStyle(els[i]).display !== 'none') {
      if (els[i].classList.contains('on') || els[i].offsetParent !== null) return true; }
    return false;
  }
  function frankSay(text){
    sayQueue.push(text); pumpSay();
  }
  function pumpSay(){
    if (sayTimer || !sayQueue.length) return;
    if (blocked()) { sayTimer = setTimeout(function(){ sayTimer=null; pumpSay(); }, 800); return; }
    var text = sayQueue.shift();
    sayEl.querySelector('.line').textContent = text;
    sayEl.classList.add('on');
    var ms = Math.min(6000, 2500 + text.length * 120);
    sayTimer = setTimeout(hideSay, ms);
  }
  function hideSay(){ clearTimeout(sayTimer); sayTimer = null; sayEl.classList.remove('on'); setTimeout(pumpSay, 260); }
  sayEl.onclick = hideSay;

  /* ---- card DOM ---- */
  var root = document.createElement('div'); root.id = 'invite';
  root.innerHTML =
    '<div class="card">' +
    '<div class="leaf"><div class="face cover">' +
      '<div class="frame"></div><div class="frame2"></div>' +
      '<img class="corner c-tl" src="'+BASE+'gold-corner-scroll.svg"><img class="corner c-tr" src="'+BASE+'gold-corner-scroll.svg">' +
      '<img class="corner c-bl" src="'+BASE+'gold-corner-scroll.svg"><img class="corner c-br" src="'+BASE+'gold-corner-scroll.svg">' +
      '<img class="snow" src="'+BASE+'gold-snowflake.svg">' +
      '<div class="youre">You\'re<br>invited</div>' +
      '<div class="todate">to a Christmas Eve date</div>' +
      '<img class="flourish" src="'+BASE+'gold-flourish.svg">' +
      '<div class="names">Frank &amp; Sydney</div><div class="dec">DECEMBER 24</div>' +
      '<img class="holly" src="'+BASE+'holly-colour.svg">' +
      '<div class="tap">點一下打開</div>' +
    '</div><div class="cover-back" role="button" tabindex="-1" aria-label="收起邀請卡" title="點左邊翻開的紅色封面合起來"><div class="frame"></div><div class="frame2"></div><img class="seal" src="'+BASE+'gold-seal-FS.svg"></div></div>' +
    '<div class="face inside">' +
      '<div class="frame"></div>' +
      '<img class="corner c-tl" src="'+BASE+'gold-corner-scroll.svg"><img class="corner c-bl" src="'+BASE+'gold-corner-scroll.svg"><img class="corner c-br" src="'+BASE+'gold-corner-scroll.svg">' +
      '<div class="in-head">今天的約會</div><div class="in-line"></div><img class="in-flake" src="'+BASE+'gold-snowflake.svg">' +
      '<img class="holly-red" src="'+BASE+'holly-red-line.svg">' +
      '<div class="page">' +
        '<div class="timeline-wrap" aria-label="去過的地方"><div class="timeline-rows"></div></div>' +
        '<div class="right"><div class="main"></div><div class="opts"></div></div>' +
      '</div>' +
    '</div></div>';
  document.body.appendChild(root);
  var mini = document.createElement('button'); mini.id = 'invite-mini'; mini.type = 'button'; mini.setAttribute('aria-label','打開邀請卡 · Open invitation card');
  mini.innerHTML = '<img class="mini-img" alt="" src="' + BASE + 'mini-card.png"><span class="bang">!</span><span class="ripple"></span><span class="ripple r2"></span>'; document.body.appendChild(mini);
  new MutationObserver(function(){ document.body.classList.toggle('card-mini', mini.classList.contains('on')); }).observe(mini,{attributes:true,attributeFilter:['class']});   // :has fallback: top bar shifts for the corner card on older browsers too
  var grade = document.createElement('div'); grade.id = 'grade'; document.body.appendChild(grade);

  /* Stop page v4 (Frank 2026-12-22): every stop reads like a little rumour
     in Frank's voice (tease) + a snapshot of the shop's own doorway so she
     can find it herself. Still no directions/glow: the photo is the clue. */
  /* sf/<id>.jpg doorway shots: booth/sushi/fashion/bake/hotpot re-shot from
     the street 2026-12-23 at the landed banners (picturism / SAKURA /
     NO AIR SPACE / 別人做烘焙聚樂部 / 豆裡撈 Dollarlao), ?v=5. */
  function shortFashion(s){ return state.mode==='short' && s.id==='fashion' && !state.extended; }
  function placeHTML(s){ var m = /^(.*?)（(.*)）$/.exec(s.place); return m ? m[1] + '<small>' + m[2] + '</small>' : s.place; }
  function stopPage(s, kind){ // kind: 'next' | 'done'
    var shortText = state.mode === 'short' && (!state.extended || LONG.indexOf(s) <= (state.extendFrom || 0));   // short route (and the stop she extended from) keeps its short texts
    var tease = shortText && s.teaseShort ? s.teaseShort : s.tease;   // short route: no mention of stops it skips
    var task = s.task;   // Frank 2026-12-23 verbatim: one fashion task for both modes
    var no = stops().indexOf(s) + 1;
    // Frank 12/23: the corner stop's clue is their own selfie from that night (in the locked vault, tree_clue); locked -> the street shot
    var cp = s.id === 'tree' && window.MEM && MEM.photos ? MEM.photos('tree_clue') : null, clue = cp && cp[0] ? cp[0] : '';
    return '<div class="kicker">' + (kind === 'done' ? '第 ' + no + ' 站' : '下一站') + '</div>' +
      '<div class="place">' + placeHTML(s) + '</div>' +
      '<figure class="snap' + (kind === 'done' ? ' been' : '') + '"><span class="tape"></span>' +
        '<img alt="' + s.place + (clue ? '' : '的門口') + '" src="' + (clue || BASE + 'sf/' + s.id + '.jpg?v=5') + '" draggable="false">' +
        (kind === 'done' ? '<span class="been-stamp">去過了</span>' : '') +
        (kind !== 'done' && state.midnight && s.mid ? '<span class="mid-stamp">00:00</span>' : '') +
        '<figcaption>' + (clue ? '2024.12 · 我們的角落' : kind === 'done' ? '就是這個門口' : '門口長這樣，找找看~') + '</figcaption></figure>' +
      (tease ? '<div class="tease">' + tease + '</div>' : '') +
      '<div class="task">' + task + (s.sub && kind !== 'done' ? '<span class="sub">' + s.sub + '</span>' : '') + '</div>';
  }
  var optFiredAt = 0; // last card-button activation (pointerup or click), shared by every .opt
  var viewStop = null; // done stop being revisited on card
  var confirmGo = false; // 再去一次 in-place confirm, fixed position
  var tlScroll = 0; var revealTimer = null; // preserved across presses: tapping never resets the list
  function render(ro){
    ro = ro || {};
    if (!ro.animate) { root.classList.remove('reveal'); clearTimeout(revealTimer); }
    var list = stops(), cur = current();
    var wrap = root.querySelector('.timeline-wrap');
    var rows = root.querySelector('.timeline-rows');
    if (wrap) tlScroll = wrap.scrollTop;
    // v3: rail = line + dots only. Every stop gets a dot; done = filled/check,
    // current = glowing, future = opaque plain and NOT tappable. No place
    // names/titles/labels in the rail; future names never enter DOM/aria.
    // pendingCheck: next stop stays an opaque future dot until she taps 看看.
    var shown = state.mode ? list : [];
    wrap.style.display = shown.length ? '' : 'none';
    rows.innerHTML = '';
    shown.forEach(function(s, i){
      var done = !!state.done[s.id];
      var isCur = !!(cur && s.id === cur.id && !state.pendingCheck);
      var future = !done && !isCur;
      var selected = viewStop ? viewStop.id === s.id : isCur;
      var b = document.createElement('button'); b.type = 'button';
      b.className = 'tl-dot-btn' + (done ? ' done' : isCur ? ' current' : ' future') +
        (selected ? ' selected' : '') + (i === 0 ? ' first' : '') + (i === shown.length - 1 ? ' last' : '');
      if (future) { b.tabIndex = -1; b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-label', '還沒到的站'); }
      else {
        b.setAttribute('aria-pressed', selected ? 'true' : 'false');
        b.setAttribute('aria-label', done ? s.place + '，去過了，點一下看這一站' : '目前這一站');
      }
      b.innerHTML = '<span class="tl-dot">' + (done ? '✓' : '') + '</span>';
      if (!future) {
        b.onpointerdown = function(){ b.classList.add('pressed'); };
        b.onclick = function(){
          // immediate selected ring + content fade only: no reanimation
          rows.querySelectorAll('.tl-dot-btn').forEach(function(x){ x.classList.remove('selected'); if (x.hasAttribute('aria-pressed')) x.setAttribute('aria-pressed','false'); });
          b.classList.add('selected','pressed'); b.setAttribute('aria-pressed','true');
          var prevIdx = viewStop ? list.indexOf(viewStop) : list.indexOf(cur);
          viewStop = (done && !(viewStop && viewStop.id === s.id)) ? s : null;
          confirmGo = false;
          var newIdx = viewStop ? list.indexOf(viewStop) : list.indexOf(cur);
          render({ slide: newIdx >= prevIdx ? 1 : -1, scrollToSelected:true });
        };
      }
      rows.appendChild(b);
    });
    var main = root.querySelector('.main'), opts = root.querySelector('.opts');
    main.innerHTML = ''; main.className = 'main'; opts.innerHTML = ''; opts.className = 'opts';
    function opt(label, cls, fn, small){
      var b = document.createElement('button'); b.type = 'button'; b.className = 'opt ' + (cls||'');
      b.innerHTML = label + (small ? '<small>' + small + '</small>' : '');
      // Frank 2026-12-22 (再去一次 did nothing): in the live town a finger tap
      // on a card button got its synthesized click delivered to the .opts
      // row instead of the button, so the handler never ran. Fire on the
      // button's own pointerup (same pointer, no drag) and let click serve
      // keyboard/AT only; one shared stamp stops the trailing click from
      // also pressing whatever new button the re-render put under the finger.
      var down = null;
      b.onpointerdown = function(e){ down = { id:e.pointerId, x:e.clientX, y:e.clientY }; };
      b.onpointercancel = function(){ down = null; };
      b.onpointerup = function(e){
        var d = down; down = null;
        if (!d || d.id !== e.pointerId || Math.abs(e.clientX - d.x) > 14 || Math.abs(e.clientY - d.y) > 14) return;
        if (Date.now() < suppressClickUntil || Date.now() - optFiredAt < 500) return;
        optFiredAt = Date.now(); fn();
      };
      b.onclick = function(){ if (Date.now() - optFiredAt < 700) return; optFiredAt = Date.now(); fn(); };
      opts.appendChild(b); return b;
    }
    function revisitOpts(s){
      // fixed-position button area: confirm swaps in place, no layout push
      if (confirmGo) {
        var q = document.createElement('div'); q.className = 'confirm-q';
        q.textContent = '要回去' + s.place + '嗎?'; opts.appendChild(q);
        opt('好', 'primary', function(){ confirmGo = false; go(s); });
        opt('先不要', '', function(){ confirmGo = false; render({ fadeRight:true }); });
      } else {
        opt('再去一次', 'primary', function(){ confirmGo = true; render({ fadeRight:true }); });
      }
    }
    if (ro.fadeRight || ro.slide) { var cls = ro.slide ? (ro.slide > 0 ? 'slide-next' : 'slide-prev') : 'fade-swap';
      [main,opts].forEach(function(el){ el.classList.remove('fade-swap','slide-next','slide-prev'); void el.offsetWidth; el.classList.add(cls); }); }
    if (!state.mode) {
      main.innerHTML = '<div class="task">今天體力如何，想走長的還是短的行程呢?</div>';
      opts.className = 'opts choice-opts';
      opt('長的', 'primary', function(){ choose('long'); }, '（70-80分鐘喔）');
      opt('短的', '', function(){ choose('short'); }, '（30分鐘，十二點一樣有喔）');
    } else if (allDone() && viewStop) {
      main.innerHTML = stopPage(viewStop, 'done'); main.classList.add('stop');
      revisitOpts(viewStop);
    } else if (allDone()) {
      main.innerHTML = '<div class="merry">Merry Christmas</div><div class="merry-sub">12.24 → 12.25</div>';
      if (!state.graded) opt('打分數', 'primary', showGrade);
      else if (state.gradeScore != null && !state.gradeShared && !state.gradeDismissed) opt('傳給他', 'primary', shareGrade); // score entered, then crash/refresh before sharing: the link offer is still here
      opt('再約一次', '', function(){ state = { mode:null, done:{}, midnight:!!state.midnight, graded:false, seenDay:null, handed:true, pendingCheck:false, tutorialDone:state.tutorialDone, tutorialStep:state.tutorialStep, moveTaught:state.moveTaught, moveHinted:state.moveHinted, welcomed:state.welcomed, rev:revOf(state) }; if (window.__invite) __invite.state = state; if (!window.__MP_ROLE) { try { localStorage.removeItem('xt-fw-main'); } catch(e){} } if (window.__fwResetSeen) __fwResetSeen(); save(true); viewStop = null; tlScroll = 0; syncMini(); render(); }); // new date: tree stop AND fireworks-seen reset together, and __invite.state must follow the replaced object or the town reads the old done.tree forever
    } else {
      var s = viewStop || cur;
      if (!s) { main.innerHTML = '<div class="task">慢慢逛就好~</div>'; }
      else if (state.pendingCheck && !viewStop) {
        main.innerHTML = '<div class="kicker">完成啦</div><div class="place">✨</div><div class="task">點一下看看接下來</div>';
        opt('看看', 'primary', function(){ state.pendingCheck = false; state.checksSeen = (state.checksSeen || 0) + 1; save(true); syncMini(); reveal(); syncGuide(); setTimeout(function(){ sayHint(); }, 900); });
      } else if (viewStop) {
        main.innerHTML = stopPage(s, 'done'); main.classList.add('stop');
        revisitOpts(s);
      } else {
        // Frank 2026-12-21: tell her the shop name, not where it is.
        // No guess-next-stop, no directions/glow: she wanders and finds it.
        main.innerHTML = stopPage(s, 'next'); main.classList.add('stop');
        // Frank 2026-12-21: no 累了 option for now (add later if needed).
        // Extend stays her choice; it never marks unvisited stops done.
        if (state.mode === 'short' && !state.extended && s.id !== 'tree' && !state.midnight && stops().some(function(x){ return state.done[x.id]; })) {   // only once she has been somewhere
          opt('還想逛', '', function(){
            var c = current(); state.extendFrom = Math.max(0, LONG.indexOf(c));
            state.extended = true; save(true); frankSay('都聽你的~'); render({ scrollToCurrent:true });
          });
        }
      }
    }
    // scroll: restore where she left it on ordinary presses; only
    // auto-position on the current stop for reveal/state changes
    requestAnimationFrame(function(){
      if (!wrap || wrap.style.display === 'none') return;
      if (ro.scrollToCurrent || ro.scrollToSelected) {
        // opens at bottom: ? row sits in lower third of the column
        var el = rows.querySelector('.tl-dot-btn.selected') || rows.querySelector('.tl-dot-btn.current') || rows.querySelector('.tl-dot-btn:last-child');
        if (el) wrap.scrollTo({ top: Math.max(0, el.offsetTop - wrap.offsetTop - wrap.clientHeight / 2 + el.offsetHeight / 2),
          behavior: (ro.smooth || ro.scrollToSelected) ? 'smooth' : 'auto' });
      } else {
        wrap.scrollTop = tlScroll;
      }
    });
  }
  function choose(mode){
    state.mode = mode; save(true);
    if (sayTimer) hideSay(); sayQueue.length = 0;   // Frank 12/23: the welcome line was read while she chose; his reaction comes right away
    frankSay(mode === 'long' ? '選這麼久的，你還真是有耐心玩哈哈哈' : '短的喔，蛤~想我早點回家嗎? 好吧，也沒關係啦');
    root.classList.add('luring'); render({ scrollToCurrent:true });   // page stays hidden until 今天的第一站是... + the lure
    setTimeout(function(){ if (sayTimer) hideSay(); frankSay('今天的第一站是...'); root.classList.remove('luring'); reveal(); syncGuide(); }, 3400); // Frank 2026-12-23 (item 11); tutorial after
    if (state.tutorial && !state.tutorialStep) { state.tutorialDone = 1; save(true); }
    if (!state.tutorialDone){ if(state.tutorialStep==null) state.tutorialStep=0; save(); openingMusic(true, 'tut'); setTimeout(startTutorial, 3400 + 2900); }   // after the first stop's lure flash (2.6 s) so step 1 rings a visible place
    else openingMusic(false); // tutorial already done in a past session: opening sequence ends at the choice
  }

  var tutEl=document.createElement('div'); tutEl.id='invite-tut';
  tutEl.innerHTML='<img alt="" src="'+BASE+'frank-head-288.png"><div class="who">Frank</div><div class="line"></div><div class="next"></div>';
  document.body.appendChild(tutEl);
  var TUT=[
    ['下一站寫在這裡，在哪裡要自己找喔~',function(){return root.querySelector('.main .place')||root.querySelector('.main');}],
    ['走過的地方會變成紅點，點一下就能回去看',function(){return root.querySelector('.timeline-wrap');}],
    ['上下滑也可以翻頁',function(){return root.querySelector('.right');}],
    ['點左邊翻開的紅色封面，卡片就合起來',function(){return coverBack;}],
    ['點卡片外面就收進口袋',function(){return root.querySelector('.card');}],
    ['玩完一站這裡會亮金色驚嘆號，記得打開看~',function(){return mini;}]
  ];
  var tutStep=-1, tutBusy=false, tutStarting=false;
  function tutClear(){document.querySelectorAll('.tut-ring').forEach(function(e){e.classList.remove('tut-ring');});}
  function startTutorial(){ if(tutStep>=0) return; openingMusic(true, 'tut'); if(sayTimer||sayQueue.length){ if(!tutStarting){tutStarting=true; setTimeout(function(){tutStarting=false; startTutorial();},700);} return; } tutStep=state.tutorialStep||0; if(tutStep>=TUT.length){state.tutorialDone=1;save(true);openingMusic(false);return;} showTut(); }
  function showTut(){
    tutClear();
    if(tutStep<0||tutStep>=TUT.length){tutEl.classList.remove('on');tutStep=-1;state.tutorialDone=1;state.tutorialStep=0;save(true);openingMusic(false);return;} // tutorial over: spatial arch gradient owns music again
    /* Hidden-card gate (inspector P1): steps 0-3 ring card parts, step 5
       rings the corner mini. If that surface is hidden (refresh / card put
       away mid-tutorial) the ring + click gate soft-locked her on an
       invisible target. Reopen the needed surface first, then teach. */
    if(tutStep<=3 && !(root.classList.contains('on') && root.classList.contains('open'))){
      tutEl.classList.remove('on');
      var wasOn = root.classList.contains('on');
      if(!wasOn) openCard();
      setTimeout(function(){ if(tutStep<0||tutStep>3) return;
        if(!root.classList.contains('open')){ flipOpen(); setTimeout(showTut,1250); }
        else showTut(); }, wasOn ? 60 : 560);
      return; }
    if(tutStep===TUT.length-1 && !mini.classList.contains('on')){
      tutEl.classList.remove('on');
      if(root.classList.contains('on')){ closeCard(); setTimeout(showTut,2700); }
      else { mini.classList.add('on'); syncMini(); setTimeout(showTut,120); }
      return; }
    var target=TUT[tutStep][1]();
    tutEl.querySelector('.line').textContent=TUT[tutStep][0];
    tutEl.querySelector('.next').textContent='點一下繼續 >  '+(tutStep+1)+' / 6';
    tutEl.classList.add('on');
    if(target){target.classList.add('tut-ring');var r=target.getBoundingClientRect();
      var top=r.bottom+12; if(top+130>innerHeight) top=Math.max(12,r.top-142);
      tutEl.style.left=Math.max(12,Math.min(innerWidth-352,r.left))+'px'; tutEl.style.top=top+'px';}
  }
  document.addEventListener('click',function(e){ if(tutStep>=0 && !document.body.classList.contains('cine')){ /* deep-fix: never eat cinematic skip taps */ e.preventDefault(); e.stopPropagation(); if(tutBusy) return;
    var target=TUT[tutStep][1](); var hit=tutEl.contains(e.target)||(target&&target.contains(e.target));
    if(tutStep===4) hit=tutEl.contains(e.target)||e.target===root; // outside card teaches put-away
    if(!hit){ tutEl.classList.remove('tut-shake'); void tutEl.offsetWidth; tutEl.classList.add('tut-shake'); return; }
    var onMini = tutStep===TUT.length-1 && mini.contains(e.target);
    tutEl.onclick();
    // last step points AT the corner card: her tap there both ends the
    // tutorial and opens the card (was: tap swallowed, card never opened)
    if(onMini && tutStep<0) setTimeout(function(){ mini.onclick(); },60); } },true);
  tutEl.onclick=function(){
    if(tutStep===3){ flipClosed(); tutStep++; state.tutorialStep=tutStep; save(); tutBusy=true; setTimeout(function(){tutBusy=false; showTut();},1350); tutEl.classList.remove('on'); tutClear(); return; }
    if(tutStep===4){ closeCard(); tutStep++; state.tutorialStep=tutStep; save(); tutBusy=true; setTimeout(function(){tutBusy=false; showTut();},2400); tutEl.classList.remove('on'); tutClear(); return; }
    tutStep++; state.tutorialStep=tutStep; save(); showTut();
  };
  var goAt = 0;
  function go(s){
    // The open card holds its own 'invite-card' movement lock, and the
    // teleport guard refuses while ANY memLock is held, so 再去一次 → 好 was
    // always refused (Frank 2026-12-22: tap did nothing). Ask the guard
    // without the card's own lock; other locks (inspect, opening, seated,
    // unpaid goods...) still refuse, and then the card closes so the
    // guard's caption (why not now) is visible instead of a dead button.
    overlayLock(false, 'invite-card');
    var blk = !!(window.__teleportBlocked && __teleportBlocked());
    overlayLock(true, 'invite-card');
    if (blk) { confirmGo = false; viewStop = null; closeCard(); return false; }
    goAt = Date.now(); viewStop = null;
    var delay = root.classList.contains('open') ? 1900 : 650;
    closeCard();
    var fade = document.getElementById('fade');
    setTimeout(function(){ if (fade) fade.style.opacity = 1; }, delay - 190);
    setTimeout(function(){
      try { if (window.__town && __town.place) __town.place(s.at[0], s.at[1], s.at[2], s.at[3], null, s.frank, 5.2, s.lift || 0); }
      finally { if (fade) fade.style.opacity = 0; }
    }, delay);
  }
  function syncMini(){ mini.classList.toggle('check', !!(state.pendingCheck || state.newStop)); } // newStop = golden ! as recap invite only, never a gate
  /* Luring flash (Frank 2026-12-23, verbatim lines on each stop): before the
     next stop's page writes itself in, his one-line lure flashes big on the
     card and fades out by itself (no tap). Text only for now; whether it
     gets an illustration is still Frank's call. */
  var lureTimer = null;
  /* Lure illustrations (Frank 2026-12-23): one gold line drawing per stop, drawn on with the flash, fading out with it. Claude-drawn, no third-party art. */
  var LURE_ART = {"cafe":["M30 40h52v18c0 14-11 24-26 24s-26-10-26-24z","M82 46h6c7 0 10 4 10 9s-4 9-10 9h-8","M22 88h68","M46 30c-4-5 4-8 0-14","M58 30c-4-5 4-8 0-14","M40 54c6 5 14 6 20 3 4-2 7-1 9 2"],"booth":["M20 38h72a6 6 0 0 1 6 6v34a6 6 0 0 1-6 6H20a6 6 0 0 1-6-6V44a6 6 0 0 1 6-6z","M40 38l6-10h20l6 10","M56 49a12 12 0 1 0 0.01 0","M56 55a6 6 0 1 0 0.01 0","M82 46h6","M22 30l3-6M30 28l0-7M38 30l-3-6"],"sushi":["M14 72c10 9 74 9 84 0","M14 72c10-6 74-6 84 0","M24 64c0-6 6-9 15-9s15 3 15 9","M26 61c5-7 21-7 26 0","M58 64c0-6 6-9 15-9s15 3 15 9","M60 61c5-7 21-7 26 0","M34 57c2 2 2 5 0 7M74 57c2 2 2 5 0 7","M86 22L60 48M94 26L68 52"],"plush":["M38 40c-10 0-14 10-12 22 1 6 6 8 9 4","M74 40c10 0 14 10 12 22-1 6-6 8-9 4","M38 42c2-10 9-15 18-15s16 5 18 15c3 14-4 30-18 30S35 56 38 42z","M48 52v2M64 52v2","M53 60h6l-3 3z","M56 63c-1 3-4 4-6 3M56 63c1 3 4 4 6 3","M40 84c4-5 28-5 32 0","M88 28l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z"],"fashion":["M30 46h52l4 40H26z","M44 46c0-11 5-17 12-17s12 6 12 17","M30 58h52","M50 58v8h12v-8","M88 26c-3 0-5 2-5 5","M88 26c3 0 5 2 5 5 0 3-5 4-5 7","M88 38l-12 9h24z"],"bake":["M26 72h60","M32 72V56h48v16","M38 56V44h36v12","M46 44c-3-6 3-8 4-8s7 2 4 8","M62 44c-3-6 3-8 4-8s7 2 4 8","M32 62c6 4 10-4 16 0s10-4 16 0 10-4 16 0","M20 84h72","M92 22v18M88 40c0 8 8 8 8 0 0-4-8-4-8 0z"],"tea":["M38 38h36l-5 48H43z","M36 38h40","M56 38l8-16","M44 70a3 3 0 1 0 0.01 0M52 76a3 3 0 1 0 0.01 0M62 72a3 3 0 1 0 0.01 0","M41 52h30","M86 34c3-4 8-4 10 0","M84 44c4-3 9-2 10 2"],"dine":["M24 74h64","M28 74c0-16 12-26 28-26s28 10 28 26","M56 48v-6","M52 42h8","M18 84h76","M92 30v18M88 30v8c0 3 2 4 4 4s4-1 4-4v-8","M22 32c-4 6-4 12 0 16M22 48v12"],"flowers":["M37 46c-1-8 2-13 4-13 1 3 2 4 3 4s2-1 3-4c2 0 5 5 4 13-2 5-12 5-14 0z","M49 38c-1-8 2-13 4-13 1 3 2 4 3 4s2-1 3-4c2 0 5 5 4 13-2 5-12 5-14 0z","M61 46c-1-8 2-13 4-13 1 3 2 4 3 4s2-1 3-4c2 0 5 5 4 13-2 5-12 5-14 0z","M44 51l12 31M56 43v39M68 51l-12 31","M42 88l14-12 14 12z","M50 80c-6-2-10 0-12 4M62 80c6-2 10 0 12 4","M30 60c4-8 10-8 12-6-2 6-8 8-12 6","M82 60c-4-8-10-8-12-6 2 6 8 8 12 6"],"tree":["M56 18l-14 22h8L38 58h10L32 78h48L64 58h10L62 40h8z","M52 78v10h8V78","M56 12l2 4 4 1-3 3 1 4-4-2-4 2 1-4-3-3 4-1z","M46 50a2 2 0 1 0 0.01 0M64 64a2 2 0 1 0 0.01 0M52 68a2 2 0 1 0 0.01 0","M18 88h20M74 88h20"],"film":["M30 44h40l-6 42H36z","M34 44c-4-8 2-14 8-12 0-8 10-10 14-4 4-6 14-4 14 4 6-2 12 4 8 12","M42 44l2 42M56 44v42M70 44l-2 42","M84 30a10 10 0 1 0 0.01 0","M84 34a2 2 0 1 0 0.01 0M78 40a2 2 0 1 0 0.01 0M90 40a2 2 0 1 0 0.01 0"],"hotpot":["M24 56h64v8c0 14-14 22-32 22S24 78 24 64z","M18 56h76","M56 56v30","M16 60h-4M96 60h4","M40 48c-4-5 4-8 0-14","M56 46c-4-5 4-8 0-14","M72 48c-4-5 4-8 0-14","M30 86c4 4 48 4 52 0"]};
  function reveal(){
    var cur = current();
    var lure = cur && (state.mode === 'short' && !state.extended && cur.lureShort ? cur.lureShort : cur.lure);
    if (state.mode && lure && !state.pendingCheck && !viewStop && root.classList.contains('on')) {
      clearTimeout(lureTimer); var old = root.querySelector('.lure-flash'); if (old) old.remove();
      render({ scrollToCurrent:true, smooth:true });
      root.classList.add('luring');
      var f = document.createElement('div'); f.className = 'lure-flash'; f.setAttribute('aria-live', 'polite');
      var art = (LURE_ART[cur.id] || []).map(function(d){ return '<path pathLength="1" d="' + d + '"/>'; }).join('');
      f.innerHTML = '<div class="lure-in"><img class="lure-flake" alt="" src="' + BASE + 'gold-snowflake.svg"><span>' + lure + '</span>' +
        (art ? '<svg class="lure-art" viewBox="0 0 112 96" aria-hidden="true">' + art + '</svg>' : '') + '</div>';
      var right = root.querySelector('.right'); (right || root).appendChild(f);
      lureTimer = setTimeout(function(){ f.remove(); root.classList.remove('luring'); revealPage(); }, 2600);
      return;
    }
    revealPage();
  }
  function revealPage(){
    // new completion: smooth-scroll timeline to bottom first (0.4s),
    // then gold light writes the new row + right column emerges
    root.classList.remove('reveal');
    render({ animate:true, scrollToCurrent:true, smooth:true });
    clearTimeout(revealTimer);
    revealTimer = setTimeout(function(){
      void root.offsetWidth; root.classList.add('reveal');
      revealTimer = setTimeout(function(){ root.classList.remove('reveal'); }, 2150);
    }, 400);
  }
  var cardOpenedOnce = false, lureOnOpen = false;
  // Overlay movement lock, film/concessions-menu pattern: WASD/arrows (and
  // stick) must not walk her behind the open card/grade. Refcounted by
  // source in src, so closing the grade never unlocks a still-open card.
  function overlayLock(on, src, tries){
    if (window.__town && __town.setMemLock) { __town.setMemLock(on, src); return; }
    if (on && (tries || 0) < 10) setTimeout(function(){
      var el = src === 'invite-grade' ? grade : root;
      if (el.classList.contains('on')) overlayLock(on, src, (tries || 0) + 1); }, 600); // module may lag boot; bounded retry, only while still open
  }
  function openCard(){ document.body.classList.add('invite-open'); root.classList.add('on','expand'); overlayLock(true, 'invite-card');
    setTimeout(function(){ root.classList.remove('expand'); }, 900);
    mini.classList.remove('on'); render({ scrollToCurrent:true }); cardOpenedOnce = true; }
  var closing=false; function closeCard(){ if(closing) return; closing=true; if(!root.classList.contains('on')){closing=false;overlayLock(false,'invite-card');mini.classList.add('on');syncMini();return;}
    var finish=function(){closing=false;document.body.classList.remove('invite-open');root.classList.remove('on','open','rise','reveal','putaway');overlayLock(false,'invite-card');mini.classList.add('on');syncMini(); if(state.tutorialDone) teachMove(); filmNote();}; // lock held through flip-close/put-away, released when the card is actually gone
    if(root.classList.contains('open')){ flipClosed(); setTimeout(function(){root.classList.add('putaway');setTimeout(finish,520);},1300); }
    else { root.classList.add('putaway'); setTimeout(finish,520); } }
  /* Frank 2026-12-23: the cinema stop's note (今天不用早回家) pops the moment she
     closes the card that showed the film stop (golden ! -> 看看 -> page -> close). */
  function filmNote(){
    var cur = current();
    if (!state.midnight || state.filmNoted || state.pendingCheck || !cur || cur.id !== 'film' || !window.MEM || !MEM.card) return;
    state.filmNoted = 1; save(true); MEM.card('midnight');
  }
  setInterval(function(){   // Frank 12/23: never missed -- walking up to the cinema after midnight also brings 今天不用早回家
    var T = window.__town; if (!T || !T.pos || root.classList.contains('on') || grade.classList.contains('on') || blocked()) return;
    var c = current(); if (!state.midnight || state.filmNoted || !c || c.id !== 'film') return;
    var q = T.pos(); if (Math.hypot(q[0] - c.at[0], q[2] - c.at[1]) < 7) { state.pendingCheck = false; filmNote(); } }, 1000);
  var revealedOnce = !!state.mode; // mode chosen in a past session: reveal already played

  var leafEl=root.querySelector('.leaf'), flipAngle=0, flipVel=0, flipRaf=0;
  function flipTo(target,dur){
    cancelAnimationFrame(flipRaf);
    var a0=flipAngle, v0=flipVel, t0=performance.now(), T=dur||1150;
    function frame(now){
      var k=Math.min(1,(now-t0)/T), h00=2*k*k*k-3*k*k+1, h10=k*k*k-2*k*k+k, h01=-2*k*k*k+3*k*k;
      var d00=6*k*k-6*k, d10=3*k*k-4*k+1, d01=-6*k*k+6*k;
      flipAngle=h00*a0+h10*T/1000*v0+h01*target;
      flipVel=(d00*a0+d10*T/1000*v0+d01*target)/(T/1000);
      leafEl.style.transform='rotateY('+flipAngle+'deg) translateZ('+(1+5*Math.sin(Math.abs(flipAngle)*Math.PI/180))+'px)';
      if(k<1) flipRaf=requestAnimationFrame(frame); else {flipAngle=target;flipVel=0;leafEl.style.transform='rotateY('+target+'deg)';}
    }
    flipRaf=requestAnimationFrame(frame);
  }
  function flipOpen(){ flipTo(-180,1150);
    root.classList.remove('flipping-closed'); root.classList.add('open','flipping-open');
    setTimeout(function(){ root.classList.remove('flipping-open'); }, 1300);
    coverBack.tabIndex = 0;
    if (!revealedOnce) { revealedOnce = true; reveal(); } else if (lureOnOpen) { lureOnOpen = false; reveal(); } else render({ scrollToCurrent:true });   // Frank 12/23: opening on a fresh golden ! plays the next stop's lead-in
    if (!state.mode && !state.welcomed) { state.welcomed = 1; save(true); frankSay('歡迎光臨Frank & Sydney的聖誕小鎮~ 今天是我們的約會日喔'); }
  }
  function flipClosed(){ flipTo(0,950); root.classList.remove('open','reveal','flipping-open');
    root.classList.add('flipping-closed');
    setTimeout(function(){ root.classList.remove('flipping-closed'); }, 1300);
    coverBack.tabIndex = -1; }
  root.querySelector('.cover').onclick = function(){
    if (root.classList.contains('open')) flipClosed(); else flipOpen();
  };
  /* swipe up/down on the content page changes page among done stops +
     current (or the merry page when all done). Future pages unreachable.
     Rail itself scrolls natively (line + dots). */
  function navPages(){
    var pages = stops().filter(function(s){ return state.done[s.id]; });
    if (state.mode) pages.push(null); // current ? page / pending page / merry page (never a future stop)
    return pages;
  }
  function swipeNav(dir){ // dir +1 = next page (swipe up), -1 = previous (swipe down)
    if (!state.mode || confirmGo) return false;
    var pages = navPages(); if (pages.length < 2) return false;
    var idx = viewStop ? pages.indexOf(viewStop) : pages.length - 1;
    if (idx < 0) idx = pages.length - 1;
    var next = idx + dir;
    if (next < 0 || next >= pages.length) return false; // bounds: no future
    viewStop = pages[next]; confirmGo = false;
    render({ slide:dir, scrollToSelected:true });
    return true;
  }
  var swipe = null, suppressClickUntil = 0;
  var rightEl = root.querySelector('.right');
  rightEl.addEventListener('pointerdown', function(e){
    swipe = { x:e.clientX, y:e.clientY, id:e.pointerId, moved:false, t:Date.now() };
  });
  rightEl.addEventListener('pointermove', function(e){
    if (!swipe || e.pointerId !== swipe.id) return;
    var dy = e.clientY - swipe.y, dx = e.clientX - swipe.x;
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      swipe.moved = true;
      var main = root.querySelector('.main'), opts = root.querySelector('.opts');
      var t = Math.max(-64, Math.min(64, dy * 0.6));
      [main, opts].forEach(function(el){ el.style.transition = 'none'; el.style.transform = 'translateY(' + t + 'px)'; });
    }
  });
  function endSwipe(e){
    if (!swipe || e.pointerId !== swipe.id) return;
    var dy = e.clientY - swipe.y, dx = e.clientX - swipe.x, moved = swipe.moved, swipeT = swipe.t;
    swipe = null;
    var main = root.querySelector('.main'), opts = root.querySelector('.opts');
    [main, opts].forEach(function(el){ el.style.transition = 'transform .16s ease-out'; el.style.transform = ''; });
    var vel = Math.abs(dy) / Math.max(1, Date.now() - (swipeT || Date.now()));
    if (moved && (Math.abs(dy) > 56 || (Math.abs(dy) > 28 && vel > 0.55)) && Math.abs(dy) > Math.abs(dx) * 1.3) {
      suppressClickUntil = Date.now() + 350;
      swipeNav(dy < 0 ? 1 : -1);
    } else if (moved) suppressClickUntil = Date.now() + 250;
  }
  rightEl.addEventListener('pointerup', endSwipe);
  rightEl.addEventListener('pointercancel', endSwipe);
  rightEl.addEventListener('click', function(e){
    if (Date.now() < suppressClickUntil) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  var wheelAt = 0;
  rightEl.addEventListener('wheel', function(e){
    if (Math.abs(e.deltaY) < 24 || Date.now() - wheelAt < 450) return;
    if (swipeNav(e.deltaY > 0 ? 1 : -1)) { wheelAt = Date.now(); e.preventDefault(); }
  }, { passive:false });
  // Frank 2026-12-22: no red left bar. The flipped red cover itself (the
  // cover-back showing on the left once open) is the tap target to close;
  // the closed cover front taps open (above). One cover, both directions.
  var coverBack = root.querySelector('.cover-back');
  coverBack.onclick = function(){ if (root.classList.contains('open')) flipClosed(); };
  coverBack.onkeydown = function(e){ if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); coverBack.onclick(); } };
  root.onclick = function(e){ if (e.target === root) closeCard(); }; // tap outside: back to mini card, no button
  mini.onclick = function(){
    if (state.newStop) { lureOnOpen = true; state.newStop = false; save(true); syncMini(); }   // Frank 12/23: reopening never counts as lost (no 找不到喔?)
    if (!revealedOnce) { document.body.classList.add('invite-open'); root.classList.add('on'); overlayLock(true, 'invite-card'); mini.classList.remove('on'); render(); return; }
    openCard(); setTimeout(function(){ if (root.classList.contains('on') && !closing) flipOpen(); }, 480); // expand closed cover first, then hinge flip
  };

  /* ---- completion: dwell near stop then leave (proxy; __invite.done hook for climax wiring) ---- */
  var dwell = {};
  function markDone(id){
    if (state.done[id]) return;
    var wasCurrent = !!(state.mode && current() && current().id === id); // pre-mode activity records silently, no false golden !
    state.done[id] = 1;
    if (!wasCurrent) { save(true); render({ scrollToCurrent:true }); return; } // real activity done out of order: recorded, no golden ! ambush
    // Card ritual (midnight inspectors A/D): the 看看 gate teaches once, then
    // repeating it x12 is fatigue. Later stops auto-reveal: next clue is on
    // the card immediately, golden ! is an optional recap, Frank names it.
    var autoReveal = (state.checksSeen || 0) >= 1;
    state.pendingCheck = !autoReveal; state.newStop = autoReveal; save(true); viewStop = null; syncMini(); syncGuide();
    var cur = current();
    if (allDone()) { state.pendingCheck = false; state.newStop = false; save(true); syncMini();
      frankSay('今天的約會行程差不多就到這裡啦，鼻還開心嗎');
      setTimeout(function(){ autoGrade(0); }, 1200); // deferred below: never ambush mid-sequence/seated
    } else if (cur) {
      // Frank 12/23: the line fits what she just did (his own lines), dinner's line before dinner; no auto-announce of the next stop
      var line = cur.id === 'dine' ? '晚餐時間到了~走吧'
        : ['plush','fashion','flowers'].indexOf(id) >= 0 ? '都買到了嗎? 我們要前往下一站喽'
        : ['cafe','sushi','dine'].indexOf(id) >= 0 ? '吃飽了咪? 我們要前往下一站喽'
        : (state.lineFlip = !state.lineFlip) ? '猜猜我們下一站要去哪阿~' : '欸?我們等等要去哪，幫我看一下';
      frankSay(line);
    }
    if (root.classList.contains('on') && root.classList.contains('open')) reveal(); else render({ scrollToCurrent:true });
  }
  // Completion is REAL activity only (Frank 2026-12-21): src.html calls
  // __invite.done(id) at each stop's true completion point. The old
  // dwell-near-stop-then-leave proxy is gone: standing near a shop and
  // walking away no longer completes it, and doing the activity does.
  function shutter(){   // the 一起拍張照 moment: a camera flash over the town
    var f = document.createElement('div'); f.className = 'xt-shutter'; document.body.appendChild(f);
    setTimeout(function(){ f.remove(); }, 900);
  }
  function triggerMidnight(boom, after){
    boom = boom || function(){}; after = after || function(){};
    if (state.midnight) return; // card + midnight once, whoever routes here
    // Frank 2026-12-23 corner order: steps card -> 收下 -> second card (時間不多了!, 一起拍張照) -> photo flash -> 00:00 countdown -> fireworks
    if (window.MEM && MEM.midnight) { if (MEM.card) MEM.card('steps', function(){ MEM.card(state.done.flowers ? 'corner2' : 'corner2s', function(){ var go = function(){ if (!state.midnight) MEM.midnight(boom, after); }; var photo = function(){ if (window.__cornerPhoto) __cornerPhoto(go); else { shutter(); setTimeout(go, 900); } }; if (window.__cornerFlower) __cornerFlower(photo); else photo(); }); }); else MEM.midnight(boom, after); }   // Frank 12/24: letter -> short letter -> she puts the flowers down -> she presses the photo -> countdown -> fireworks
    else { window.__midnightFallback = true; document.dispatchEvent(new CustomEvent('xt-midnight')); boom(); setTimeout(after, 3000); }
  }
  document.addEventListener('xt-midnight', function(){
    if (state.midnight) return;
    var treeCurrent = !!(state.mode && current() && current().id === 'tree');
    state.midnight = true; save(true);
    var nextStop = function(){ state.done.tree = 1; state.pendingCheck = treeCurrent && !(state.checksSeen >= 1); state.newStop = treeCurrent && state.checksSeen >= 1; save(true); syncMini(); syncGuide(); // early corner hug: recorded silently, no golden ! ambush
      if (root.classList.contains('on') && root.classList.contains('open')) reveal(); else render({ scrollToCurrent:true }); };
    if (window.__fwCornerPending) document.addEventListener('xt-corner-show-end', function nx(){ document.removeEventListener('xt-corner-show-end', nx); nextStop(); }); // Frank 12/24: the cinema's golden ! comes when the fireworks end or she taps 不看了, not at the countdown
    else nextStop();
    var nightLine = '接下來是我們的夜遊行程喔，你一定會喜歡這部分👀';
    if (window.__fwCornerPending) document.addEventListener('xt-corner-show-end', function once(){ document.removeEventListener('xt-corner-show-end', once); frankSay(nightLine); }); // Frank 12/22: said after the midnight fireworks at their corner, then they walk on slowly
    else frankSay(nightLine);
  });

  // Auto-grade only (manual 打分數 tap is immediate): wait until no sequence
  // is running and no lockMove state (seated/riding/queue) holds her, so the
  // card+grade never ambush the final stop's own beat. Bounded poll; if it
  // expires she can still open the card and tap 打分數 herself.
  function autoGrade(tries){
    if (state.graded || grade.classList.contains('on')) return;
    var a = window.__act;
    if (a && (a.run || (a.state && a.state.lockMove))) {
      if ((tries || 0) < 600) setTimeout(function(){ autoGrade((tries || 0) + 1); }, 1000);
      return;
    }
    openCard(); flipOpen(); setTimeout(showGrade, 900);
  }
  /* ---- grade card ---- */
  var QUESTIONS = [
    ['今天有幫你提東西嗎?', '有', '都我自己提'],
    ['想買的都有幫你買嗎?', '都買了', '還差一點'],
    ['有讓你吃飽嗎?', '撐死了', '還能吃'],
    ['錢都是他付的嗎?', '當然', '我也有付']
  ];
  // Frank's reply by entered-score range (Frank 2026-12-22: Sydney enters
  // the score herself, no preset choices). happy = link line invites the
  // real Frank in; otherwise the link line sends her to settle with him.
  function scoreReply(score){   // Frank 2026-12-23 verbatim replies; true = 這麼滿意 link line (90+), false = 不滿意 line
    if (score > 100) return ['超過 100 分喔?? 那我還是準備退位好了', true];
    if (score === 100) return ['嗯~努力有回報', true];
    if (score >= 90) return ['蛤~那 ' + Math.round((100 - score) * 10) / 10 + ' 分扣在哪，怎麼不是滿分', true];
    if (score >= 80) return ['有點糟了喔，竟然沒有90+分', false];
    if (score >= 60) return ['才及格而已...是有沒有這麼爛', false];
    return ['??? 怎麼可能，難道你喜歡雷霆一點的', false];
  }
  // Frank 12/24: running total of what Frank paid today (the 3D town calls
  // this at every payment tap; refunds pass a negative). Lives in the date's
  // state, so 再約一次 starts the next date at NT$0.
  window.__inviteSpend = function(n){ n = Number(n); if (!isFinite(n) || !n) return;
    state.spent = Math.max(0, (state.spent || 0) + n); save(true); };
  function spendHtml(){
    var t = Math.round(state.spent || 0);
    return '<div class="gspend"><div class="gs-k">今日 Frank 請客總計</div>' +
      '<div class="gs-v">NT$' + t.toLocaleString('en-US') + '</div></div>';   // Frank 12/24: total only, no comment line
  }
  function shareGrade(){
    // Stable room across retries: a copied link must still match the room
    // she joins if share/clipboard fails once and she taps again.
    if (!state.gradeRoom) { state.gradeRoom = Math.random().toString(36).slice(2,8); save(true); }
    var room = state.gradeRoom;
    var base = location.origin + location.pathname.replace(/(street|multiplayer)\/?(index\.html)?$/, '');
    var url = base + 'multiplayer/?room=' + room + '&role=frank';
    var join = function(){ state.graded = true; state.gradeShared = true; save(true);
      location.href = base + 'multiplayer/?room=' + room + '&role=sydney'; };
    var showLink = function(msg){ // clipboard/share unavailable or cancelled: never navigate away with the only copy of the link lost
      grade.classList.add('on'); overlayLock(true, 'invite-grade');
      grade.innerHTML = '<img class="head" src="'+BASE+'frank-head-288.png"><div class="scallop"></div>' +
        '<div class="know">Frank 想知道</div><div class="q">' + msg + '</div>' +
        '<div class="gscore"><input id="g-link" readonly value="' + url + '" aria-label="邀請連結" style="font-size:13px;width:100%"></div>' +
        '<div class="gopts"><button class="gopt picked" id="g-copy">複製連結</button>' +
        '<button class="gopt" id="g-join">傳好了，進去等他</button><button class="gopt" id="g-later2">先不要</button></div>';
      var inp = grade.querySelector('#g-link');
      inp.onclick = function(){ inp.select(); };
      grade.querySelector('#g-copy').onclick = function(){
        var done = function(){ grade.querySelector('#g-copy').textContent = '複製好了~'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done).catch(function(){ inp.select(); try { document.execCommand('copy'); done(); } catch(e){} });
        else { inp.select(); try { document.execCommand('copy'); done(); } catch(e){} } };
      grade.querySelector('#g-join').onclick = join;
      grade.querySelector('#g-later2').onclick = function(){ state.gradeDismissed = true; save(true); grade.classList.remove('on'); overlayLock(false, 'invite-grade'); render(); };
    };
    if (navigator.share) navigator.share({ url: url }).then(join).catch(function(){ showLink('把這個連結傳給他~'); });
    else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(join).catch(function(){ showLink('把這個連結傳給他~'); });
    else showLink('把這個連結傳給他~');
  }
  function showGrade(){
    grade.classList.add('on'); overlayLock(true, 'invite-grade');
    // answers persist per tap: refresh/crash mid-grade resumes at the
    // question she left, never re-asks the ones she answered
    if (!Array.isArray(state.gradeAnswers)) state.gradeAnswers = [];
    var qi = Math.min(state.gradeAnswers.length, QUESTIONS.length);
    function shell(inner){
      grade.innerHTML = '<img class="head" src="'+BASE+'frank-head-288.png"><div class="scallop"></div>' +
        '<div class="know">Frank 想知道</div>' + inner +
        '<img class="flake" style="left:16px" src="'+BASE+'gold-snowflake.svg"><img class="flake" style="right:16px" src="'+BASE+'gold-snowflake.svg">';
    }
    function askQ(){
      if (qi >= QUESTIONS.length) return askScore();
      var q = QUESTIONS[qi];
      shell('<div class="q">' + q[0] + '</div><img class="flourish" src="'+BASE+'gold-flourish.svg">' +
        '<div class="gopts"><button class="gopt" data-a="1">' + q[1] + '</button><button class="gopt" data-a="0">' + q[2] + '</button>' +
        '<button class="gopt" id="g-later">等等再打</button></div>');
      grade.querySelectorAll('.gopt[data-a]').forEach(function(b){ b.onclick = function(){ grade.querySelectorAll('.gopt').forEach(function(x){x.disabled=true;}); b.classList.add('picked'); state.gradeAnswers[qi] = b.getAttribute('data-a') === '1' ? 1 : 0; save(true); qi++; setTimeout(askQ, 300); }; });
      grade.querySelector('#g-later').onclick = laterExit;
    }
    function laterExit(){ // 等等再打: leave ungraded, 打分數 on the card reopens it
      grade.classList.remove('on'); overlayLock(false, 'invite-grade'); render(); }
    function askScore(){
      // One score, entered by Sydney herself -- no preset choices to pick.
      shell('<div class="q">今天會給我打幾分呢?</div><img class="flourish" src="'+BASE+'gold-flourish.svg">' +
        '<div class="gscore"><input id="g-score" type="number" inputmode="decimal" step="any" ' +
        'aria-label="分數" placeholder="幾分呢"><span class="gunit">分</span></div>' +
        '<div class="gopts"><button class="gopt picked" id="g-submit">就這個分數</button>' +
        '<button class="gopt" id="g-later">等等再打</button></div>');
      var input = grade.querySelector('#g-score');
      var submit = function(){
        var score = parseFloat(input.value);
        if (!isFinite(score)) { input.classList.remove('gshake'); void input.offsetWidth;
          input.classList.add('gshake'); input.focus(); return; }
        react(score);
      };
      grade.querySelector('#g-submit').onclick = submit;
      grade.querySelector('#g-later').onclick = laterExit;
      input.onkeydown = function(e){ if (e.key === 'Enter') { e.preventDefault(); submit(); } };
      // no autofocus: phone keyboard would cover the grade card; she taps the field
    }
    function react(score){
      // graded the moment the score is entered: a refresh on this screen
      // must not send her back through the questions (was: graded only on
      // the share/skip tap after it)
      state.gradeScore = score; state.graded = true; save(true);
      var reply = scoreReply(score);
      var linkLine = reply[1] ? '這麼滿意的話，要不要叫本人也進來陪你逛一圈?👀'
                              : '不滿意這個男朋友? 把這個連結傳給他，叫他自己來陪你逛哈哈哈';
      shell('<div class="gscore-show">' + score + ' 分</div><div class="gline">' + reply[0] + '</div>' + spendHtml() + '<div class="gline">' + linkLine + '</div>' +
        '<div class="gopts"><button class="gopt picked" id="g-share">傳給他</button><button class="gopt" id="g-skip">先不要</button></div>');
      grade.querySelector('#g-skip').onclick = function(){ state.graded = true; state.gradeDismissed = true; save(true); grade.classList.remove('on'); overlayLock(false, 'invite-grade'); render(); }; // card lock (if open) still holds until the card itself closes
      grade.querySelector('#g-share').onclick = shareGrade;
    }
    askQ();
  }

  /* ---- opening sequence (Frank 2026-12-21): card never appears at start.
     Camera faces couple -> auto-rotate showcase town -> code entry ->
     run zebra -> both feet far pavement -> zoom pan (opening cine) ->
     Frank hands card physically -> closed card rises from bottom edge. ---- */
  function fontsReady(cb){ var done=false; var go=function(){if(!done){done=true;cb();}}; try{ Promise.all([document.fonts.load('62px "Great Vibes"'),document.fonts.load('16px "LXGW WenKai TC"')]).then(go); setTimeout(go,1800);}catch(e){go();} }
  function presentCard(){
    state.handed = true; save(true); if (window.__town && __town.holdCrowd) __town.holdCrowd(null); fontsReady(function(){
    root.classList.add('on','rise'); document.body.classList.add('invite-open'); overlayLock(true, 'invite-card'); render();
    setTimeout(function(){ root.classList.remove('rise'); }, 1100); });
  }
  function handoverThenCard(){
    if (!state.tutorialDone) openingMusic(true, 'pre'); // cine-seen/restored path: floor still covers handover + card + tutorial
    if (state.handed) { mini.classList.add('on'); syncMini(); return; }
    var done = function(){ setTimeout(presentCard, 250); };
    if (window.__town && __town.handover) __town.handover(done); else done();
  }
  /* Camera face-couple BEFORE loader reveal (Frank 2026-12-22 crash/camera
     report): loader calls __revealTown at ending start, town forwards here;
     park the lens north of the couple facing them so the wipe reveals the
     authored opening framing, never a stale/restored follow pose. */
  window.__inviteRevealCam = function(){
    if (window.__MP_ROLE || returning || state.handed || !window.__town || !__town.pos || !__town.cam) return false;
    var p = __town.pos(); if (p[2] < 8) return false;   /* park even if heroes still landing: same spawn spots, no south->north camera jump after reveal */
    if (__town.setMemLock) __town.setMemLock(true, 'invite-opening');
    var mx = p[0], mz = p[2], fp = __town.frankPos && __town.frankPos();
    if (fp && Math.hypot(fp[0] - mx, fp[2] - mz) < 2.2) { mx = (mx + fp[0]) / 2; mz = (mz + fp[2]) / 2; }
    __town.cam(mx, 1.7, mz - 4.6, mx, 1.15, mz);   // same pose camTick starts from: no jump at boot()
    window.__inviteCamAt = performance.now();
    return true;
  };
  function boot(){
    if (!idbSettled && Date.now() - idbWait0 < 2000) { setTimeout(boot, 200); return; } // IDB may hold the only surviving schedule: never start the opening over it
    var load = document.getElementById('load');
    if (load && !load.classList.contains('off')) { setTimeout(boot, 600); return; }
    if (returning || state.handed) {
      if (state.tutorialDone && state.moveTaught === undefined) { state.moveTaught = 1; save(); } // pre-teach save mid-date: do not ambush her with the opening line
      if (!state.tutorialDone) openingMusic(true, state.mode ? 'tut' : 'pre'); // refresh mid-opening/tutorial outside the arch: music continuity resumes with it
      window.__inviteOpening = false;
      mini.classList.add('on'); syncMini(); syncGuide();
      if (state.tutorial && !state.tutorialStep) { state.tutorialDone = 1; save(true); } if (returning && !state.tutorialDone && state.mode) setTimeout(function(){ if((state.tutorialStep||0)>=5){ mini.classList.add('on'); syncMini(); startTutorial(); } else { openCard(); flipOpen(); setTimeout(startTutorial,900); } },2500);
      // Frank 2026-12-22: revisit welcome lines removed for now — a crash
      // reload also lands here as `returning`, so the greeting fired after
      // crashes too. Re-add when a true revisit can be told apart.
      return;
    }
    if (!window.__town || !__town.pos) { setTimeout(boot, 600); return; }
    if (__town.heroesReady && !__town.heroesReady()) { if (__town.setMemLock) __town.setMemLock(true, 'invite-opening'); setTimeout(boot, 600); return; } // veil cap can drop before heroes land: never frame placeholders, and hold her at spawn so crossing early cannot skip rotate/password/opening
    var p0 = __town.pos();
    if (p0[2] < 8) { window.__inviteOpening = false; waitCineThenHandover(); return; } // restored inside town: no replay of street intro
    // 1) camera faces Sydney + Frank, 2) auto-rotate to showcase town
    var t0 = window.__inviteCamAt ? Math.min(performance.now(), Math.max(performance.now() - 1600, window.__inviteCamAt + 1800)) : performance.now(), DUR = 10400,   /* face-couple hold started at reveal, not at veil-off poll */ rotSkip=false; var skipRot=function(){rotSkip=true;}; addEventListener('pointerdown',skipRot,{once:true}); // Frank: stay longer on Sydney+Frank, slow rotate, hold town; password only after rotation done
    if (__town.setMemLock) __town.setMemLock(true, 'invite-opening');
    if (__town.holdCrowd) __town.holdCrowd(['crosser']);   // kerb-waiters out of the spawn shot, the crossing and the handover; released when the card rises
    (function camTick(now){
      var k = rotSkip ? 1 : Math.min(1, (now - t0) / DUR);
      var rk = Math.min(1, Math.max(0, (k * DUR - 3200) / 5600)); // 3.2s face couple, 5.6s rotate, 1.6s hold town
      var e = rk*rk*(3-2*rk);
      var p = __town.pos(), cx = p[0], cz = p[2], fp = __town.frankPos && __town.frankPos();
      if (fp && Math.hypot(fp[0] - cx, fp[2] - cz) < 2.2) { cx = (cx + fp[0]) / 2; cz = (cz + fp[2]) / 2; }   // orbit the pair, not her alone: portrait frames are narrow
      var ang = Math.PI * e; // north of couple (facing them) -> south behind them (town ahead)
      /* behind them the south sidewalk ends at the shopfronts (~z+4.8 from
         spawn): the old r=6.8 swing parked the lens INSIDE the arcade (black
         frame, pillar/lamp cutting through -- Frank 2026-12-22). Swing wide
         on the road side, tuck in to <=2.9 m on the shop side, end over her
         shoulder looking up the crosswalk into town. */
      var c = Math.cos(ang), r = c >= 0 ? 4.6 : 2.9, sx = 3.0 * Math.sin(ang), w = Math.max(0, (e - .45) / .55);
      __town.cam(cx + sx, 1.7 + 1.0 * e, cz - c * r,
                 cx, 1.15 + .65 * e, cz - 7 * w * w);   // look stays on the pair until the lens is behind them, then lifts up the crosswalk to the arch
      if (k < 1) requestAnimationFrame(camTick);
      else { __town.cam(); if (__town.setMemLock) __town.setMemLock(false, 'invite-opening'); window.__inviteOpening = false; waitCodeThenZebra(); }
    })(t0);
  }
  function waitCodeThenZebra(){
    // code entry (memories veil) comes up after rotate; wait until it closes / unlocked / skipped
    var sawVeil = false;
    var iv = setInterval(function(){
      var veil = document.querySelector('.mem-veil');
      if (veil) { sawVeil = true; return; }
      if (sawVeil || (window.MEM && MEM.unlocked) || document.querySelector('button[aria-label="打開回憶"]')) {
        clearInterval(iv); clearTimeout(fallback); waitZebra();
      }
    }, 400);
    var fallback = setTimeout(function(){ clearInterval(iv); if (!state.handed) waitZebra(); }, 90000);
  }
  function waitZebra(){
    if (!state.moveHinted) { state.moveHinted = 1; save(); }   // Frank 12/23: the how-to-move line at the start is deleted
    var iv = setInterval(function(){
      if (!window.__town || !__town.pos) return;
      var p = __town.pos();
      if (state.handed) { clearInterval(iv); return; }
      if (__town.heroesReady && !__town.heroesReady()) return; // opening cine waits for real heroes, not placeholders
      if (window.__act && (__act.run || __act.handhold)) return;
      if (p[2] < 7.8 && Math.abs(p[0]) < 9) { // both feet on far pavement
        clearInterval(iv);
        // Frank stands right next to her on the pavement first (no wandering
        // behind), so zoom pan + handover staging is smooth.
        var begin = function(){
          if (window.__cine && !__cine.state().active && !__cine.state().seen) __cine.start('opening');
          waitCineThenHandover();
        };
        if (window.__town && __town.stageFrankBeside) __town.stageFrankBeside(begin); else begin();
      }
    }, 250);
  }
  function waitCineThenHandover(){
    var iv = setInterval(function(){
      if (window.__cine && __cine.state().active) return;
      clearInterval(iv); handoverThenCard();
    }, 400);
  }
  setTimeout(boot, 800);
  window.__invite = { state: state, done: markDone, say: frankSay, open: openCard, grade: showGrade, triggerMidnight: triggerMidnight,
    setState: function(patch){ Object.assign(state, patch); save(true); render(); },
    view: function(){ return viewStop ? viewStop.id : null; }, swipe: swipeNav };
})();
