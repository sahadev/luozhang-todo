(() => {
  'use strict';

  /* ============================================================
     helpers
     ============================================================ */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = n => String(n).padStart(2, '0');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rnd = () => Math.random();

  const LS = 'luozhang.v1';
  const MONTHS = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];
  const WEEKS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const ORD = ['壹', '贰', '叁'];

  /* ============================================================
     seed cards
     ============================================================ */
  const SEED = [
    { id: 'c1', title: '给妈妈打个电话', tag: '家人', color: '#b9502f', note: '问问她最近睡得怎么样', subs: ['问问体检结果', '约周末吃顿饭'], subsDone: [] },
    { id: 'c2', title: '完成季度复盘', tag: '工作', color: '#3f6b5e', note: '先写结论，再补数据', subs: ['导出本季度数据', '写三条关键结论', '发给团队'], subsDone: [] },
    { id: 'c3', title: '预约一次体检', tag: '健康', color: '#7a5aa6', note: '选个工作日上午的号', subs: ['挑体检套餐', '确认预约时间'], subsDone: [] },
    { id: 'c4', title: '读完《置身事内》第三章', tag: '阅读', color: '#a97d24', note: '读完写三句话笔记', subs: ['读到第三章', '划一句摘录'], subsDone: [] },
    { id: 'c5', title: '把周报发出去', tag: '工作', color: '#3f6b5e', note: '周五下班前发出', subs: ['补上本周进展', '列出下周重点'], subsDone: [] },
    { id: 'c6', title: '修好阳台的灯', tag: '家', color: '#b9502f', note: '先看看是不是灯泡松了', subs: ['换一只新灯泡', '不行再叫师傅'], subsDone: [] },
  ];

  function freshState() {
    return {
      v: 1,
      dayOffset: 0,
      cards: JSON.parse(JSON.stringify(SEED)),
      backlog: SEED.map(c => c.id),
      today: [],
      done: [],
      history: [],
      ink: false,
      sound: true,
      view: 'desk',
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(LS);
      if (!raw) return freshState();
      const s = JSON.parse(raw);
      if (!s || s.v !== 1 || !Array.isArray(s.cards) || !Array.isArray(s.backlog) || !Array.isArray(s.today) || !Array.isArray(s.done) || !Array.isArray(s.history)) {
        return freshState();
      }
      s.cards.forEach(c => {
        if (!Array.isArray(c.subs)) c.subs = [];
        if (!Array.isArray(c.subsDone)) c.subsDone = [];
        c.color = c.color || '#b04a30';
        c.tag = c.tag || '自己';
      });
      if (typeof s.dayOffset !== 'number') s.dayOffset = 0;
      if (typeof s.sound !== 'boolean') s.sound = true;
      s.ink = !!s.ink;
      s.view = s.view === 'home' ? 'home' : 'desk';
      return s;
    } catch (e) {
      return freshState();
    }
  }

  let state = loadState();
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    try {
      localStorage.setItem(LS, JSON.stringify(state));
    } catch (e) { /* ignore */ }
  }

  /* ============================================================
     date helpers
     ============================================================ */
  function getDate() {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + (state.dayOffset || 0));
    return d;
  }
  const dateLabel = d => `${d.getMonth() + 1}月${d.getDate()}日`;
  const mdLabel = d => `${d.getMonth() + 1}·${d.getDate()}`;
  function cardById(id) { return state.cards.find(c => c.id === id); }

  /* ============================================================
     sound (WebAudio, no audio files)
     ============================================================ */
  const Sound = (() => {
    let ctx = null, master = null, noiseCache = null, enabled = true;
    function ensure() {
      if (!enabled) return null;
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = 0.85;
          master.connect(ctx.destination);
        }
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      } catch (e) { ctx = null; return null; }
    }
    function noiseBuf() {
      if (noiseCache) return noiseCache;
      const len = Math.floor(ctx.sampleRate * 1.2);
      const b = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noiseCache = b;
      return b;
    }
    function nz(o) {
      const c = ensure(); if (!c) return;
      const dur = o.dur == null ? 0.08 : o.dur;
      const gain = o.gain == null ? 0.2 : o.gain;
      const delay = o.delay || 0;
      const t0 = c.currentTime + delay;
      const src = c.createBufferSource(); src.buffer = noiseBuf(); src.loop = true;
      const flt = c.createBiquadFilter();
      flt.type = o.type || 'bandpass';
      flt.frequency.setValueAtTime(o.f || 1600, t0);
      if (o.f2 != null) flt.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + dur);
      flt.Q.value = o.q == null ? 0.9 : o.q;
      const g = c.createGain();
      const attack = o.attack == null ? 0.004 : o.attack;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(master);
      src.start(t0, Math.random() * 0.9);
      src.stop(t0 + dur + 0.04);
    }
    function tn(o) {
      const c = ensure(); if (!c) return;
      const dur = o.dur == null ? 0.2 : o.dur;
      const gain = o.gain == null ? 0.3 : o.gain;
      const delay = o.delay || 0;
      const t0 = c.currentTime + delay;
      const osc = c.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(o.f || 120, t0);
      if (o.f2 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t0 + dur);
      const g = c.createGain();
      const attack = o.attack == null ? 0.004 : o.attack;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    }
    return {
      ensure,
      setEnabled(v) { enabled = !!v; if (enabled) ensure(); },
      tick() { nz({ dur: 0.028, gain: 0.1, type: 'highpass', f: 2600, q: 0.7 }); },
      pick() { nz({ dur: 0.11, gain: 0.15, type: 'bandpass', f: 1500, f2: 2600, q: 0.8, attack: 0.012 }); },
      place() { nz({ dur: 0.1, gain: 0.19, type: 'bandpass', f: 1200, f2: 700, q: 0.8, attack: 0.006 }); tn({ f: 118, f2: 62, dur: 0.13, gain: 0.2 }); },
      flip() { nz({ dur: 0.07, gain: 0.12, type: 'bandpass', f: 2200, f2: 3400, q: 0.7, attack: 0.005 }); nz({ dur: 0.07, gain: 0.09, type: 'bandpass', f: 1300, q: 0.7, delay: 0.055 }); },
      subTick() { nz({ dur: 0.035, gain: 0.09, type: 'highpass', f: 2000 }); tn({ f: 880, f2: 760, dur: 0.05, gain: 0.045, type: 'triangle' }); },
      ink() { nz({ dur: 0.16, gain: 0.2, type: 'lowpass', f: 620, f2: 240, q: 1.2, attack: 0.02 }); tn({ f: 150, f2: 70, dur: 0.16, gain: 0.2 }); nz({ dur: 0.06, gain: 0.07, type: 'bandpass', f: 1200, q: 1.5, delay: 0.02 }); },
      stamp() { tn({ f: 96, f2: 42, dur: 0.24, gain: 0.6, attack: 0.002 }); nz({ dur: 0.05, gain: 0.34, type: 'lowpass', f: 900, f2: 320, q: 0.7, attack: 0.001 }); nz({ dur: 0.09, gain: 0.09, type: 'bandpass', f: 2400, q: 0.8, delay: 0.015 }); tn({ f: 185, f2: 120, dur: 0.06, gain: 0.16, type: 'triangle' }); },
      dry() { tn({ f: 150, f2: 80, dur: 0.12, gain: 0.2 }); nz({ dur: 0.05, gain: 0.06, type: 'lowpass', f: 500 }); },
      swish() { nz({ dur: 0.26, gain: 0.14, type: 'bandpass', f: 900, f2: 2200, q: 0.7, attack: 0.04 }); },
      tear() {
        nz({ dur: 0.5, gain: 0.24, type: 'bandpass', f: 700, f2: 2400, q: 0.6, attack: 0.03 });
        nz({ dur: 0.34, gain: 0.14, type: 'highpass', f: 1800, q: 0.5, attack: 0.02, delay: 0.1 });
        for (let i = 0; i < 7; i++) {
          nz({ dur: 0.03, gain: 0.1 + Math.random() * 0.07, type: 'bandpass', f: 1400 + Math.random() * 1800, q: 1.2, delay: 0.06 + i * 0.055 + Math.random() * 0.02 });
        }
      },
      drop() { tn({ f: 140, f2: 70, dur: 0.1, gain: 0.15 }); nz({ dur: 0.06, gain: 0.09, type: 'lowpass', f: 600 }); },
    };
  })();

  function haptic(p) {
    try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* ignore */ }
  }

  /* ============================================================
     seal (ink mark) rendering
     ============================================================ */
  let inkNoise = null;
  let inkNoisePromise = null;
  function loadInkNoise() {
    if (inkNoisePromise) return inkNoisePromise;
    inkNoisePromise = new Promise(resolve => {
      const im = new Image();
      im.onload = () => {
        inkNoise = im;
        sealCache.clear();
        try { renderDone(); renderHome(); if (archiveOpen) renderArchive(); } catch (e) { /* ignore */ }
        resolve(im);
      };
      im.onerror = () => resolve(null);
      im.src = 'assets/inknoise.webp';
    });
    return inkNoisePromise;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const sealCache = new Map();
  function sealURL(seal) {
    if (!seal) return '';
    const key = [seal.seed, seal.md, seal.rot].join('|');
    if (sealCache.has(key)) return sealCache.get(key);
    const S = 256;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const c = cv.getContext('2d');
    const rng = mulberry32(((seal.seed || 1) * 9973 + 17) >>> 0);
    const cx = S / 2, cy = S / 2;
    const ink = 'rgb(171, 33, 25)';
    c.save();
    c.translate(cx, cy);
    c.rotate((seal.rot || 0) * Math.PI / 180);
    c.translate(-cx, -cy);
    c.strokeStyle = ink;
    c.fillStyle = ink;
    // outer ring
    c.lineWidth = 12;
    c.beginPath(); c.arc(cx, cy, 107, 0, Math.PI * 2); c.stroke();
    // inner ring
    c.lineWidth = 2.4;
    c.beginPath(); c.arc(cx, cy, 90, 0, Math.PI * 2); c.stroke();
    // big character
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 86px "Songti SC", "STSong", "Noto Serif SC", "SimSun", serif';
    c.fillText('完', cx, cy - 11);
    // date
    const md = seal.md || '';
    c.font = '700 21px "Songti SC", "STSong", "Noto Serif SC", serif';
    const chars = md.split('');
    const gap = 18;
    let tx = cx - (chars.length - 1) * gap / 2;
    chars.forEach(ch => { c.fillText(ch, tx, cy + 56); tx += gap; });
    // little dots
    const dot = (dx, dy, r) => { c.beginPath(); c.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); c.fill(); };
    dot(-77, 39, 3.6); dot(77, 39, 3.6);
    // stray ink specks
    const nSpecks = 9 + Math.floor(rng() * 6);
    for (let i = 0; i < nSpecks; i++) {
      const a = rng() * Math.PI * 2, rr = 113 + rng() * 9;
      c.globalAlpha = 0.3 + rng() * 0.35;
      dot(Math.cos(a) * rr, Math.sin(a) * rr, 1 + rng() * 2.1);
    }
    c.globalAlpha = 1;
    // paper / ink erosion
    if (inkNoise) {
      c.globalCompositeOperation = 'destination-out';
      const pat = c.createPattern(inkNoise, 'repeat');
      c.save();
      c.translate(cx, cy);
      c.rotate(rng() * Math.PI * 0.5);
      c.translate(-cx - rng() * 300, -cy - rng() * 300);
      c.fillStyle = pat;
      c.globalAlpha = 0.9;
      c.fillRect(0, 0, S + 700, S + 700);
      c.restore();
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
    const url = cv.toDataURL('image/png');
    sealCache.set(key, url);
    return url;
  }

  /* ============================================================
     DOM refs & geometry
     ============================================================ */
  const stage = $('#stage');
  const slotsEl = $('#slots');
  const page = $('#page');
  const floatLayer = $('#floatLayer');
  const stampEl = $('#stamp');
  const inkpadEl = $('#inkpad');
  const STAMP_REST = { x: 304, y: 756 };
  const INKPAD_C = { x: 244, y: 624 };
  let stampC = { x: STAMP_REST.x, y: STAMP_REST.y };

  let busy = false;
  let archiveOpen = false;
  let dragCard = null;
  let stampDrag = null;
  let tearDrag = null;

  function stageK() {
    const r = stage.getBoundingClientRect();
    return { r, k: (r.width || 390) / 390 };
  }
  function pt(e) {
    const { r, k } = stageK();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  }
  function lrect(el) {
    const { r, k } = stageK();
    const b = el.getBoundingClientRect();
    return {
      left: (b.left - r.left) / k, top: (b.top - r.top) / k,
      right: (b.right - r.left) / k, bottom: (b.bottom - r.top) / k,
      width: b.width / k, height: b.height / k,
    };
  }
  function fit() {
    const s = Math.min(innerWidth / 390, innerHeight / 844);
    stage.style.setProperty('--s', Math.max(0.25, s).toFixed(4));
  }
  window.addEventListener('resize', fit);

  /* ============================================================
     toast & hints
     ============================================================ */
  let toastTimer = null;
  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('on'), ms);
  }

  function hintText() {
    if (state.today.length === 0) {
      if (state.done.length > 0) return '都落章了 · 拖住页角，撕下今日页';
      if (state.backlog.length === 0) return '卡片盒空了 · 点「＋ 写一张」写张新卡片';
      return '从卡片盒抽一张卡，放到今日页';
    }
    if (!state.ink) return '拖印章蘸印泥，再把章落到卡片上';
    return '印章已蘸墨 · 把章落在卡片上';
  }
  function setHint(txt) {
    const h = $('#hint');
    if (h && h.textContent !== txt) h.textContent = txt;
  }
  function shakePage() {
    page.animate([
      { transform: 'translateX(0)' }, { transform: 'translateX(-5px)' },
      { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' },
    ], { duration: 260, easing: 'ease-in-out' });
  }

  /* ============================================================
     rendering
     ============================================================ */
  function subMarkup(card) {
    return (card.subs || []).map((s, i) => {
      const done = card.subsDone && card.subsDone[i];
      return `<div class="tc-sub${done ? ' done' : ''}" data-sub="${i}"><span class="cb"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.4l2.6 2.6L10 3.4"/></svg></span><span>${esc(s)}</span></div>`;
    }).join('');
  }
  function tcardHTML(card, id) {
    const hasSubs = card.subs && card.subs.length > 0;
    let backInner = '';
    if (hasSubs) {
      backInner += subMarkup(card);
      if (card.subs.length < 3 && card.note) backInner += `<div class="tc-note">${esc(card.note)}</div>`;
    } else {
      backInner += `<div class="tc-note" style="margin-top:2px;white-space:normal;">${esc(card.note || '没有写备注')}</div>`;
    }
    return `<div class="slot"><div class="tcard" data-id="${esc(id)}" style="--tag:${card.color}">
      <div class="tcard-inner">
        <div class="tc-face tc-front"><span class="tc-tab"></span><div class="tc-front-main">
          <div class="tc-title">${esc(card.title)}</div>
          <div class="tc-frule"></div>
          <div class="tc-meta"><span class="tc-tag">${esc(card.tag)}</span><span>轻点翻面</span></div>
        </div></div>
        <div class="tc-face tc-back">
          <div class="tc-back-title">${esc(card.title)}</div>
          ${backInner}
        </div>
      </div>
      <div class="tc-seal"></div>
    </div></div>`;
  }

  function renderPage() {
    const d = getDate();
    $('#dateBig').textContent = d.getDate();
    $('#dateMonth').textContent = MONTHS[d.getMonth()];
    $('#dateWeek').textContent = WEEKS[d.getDay()];
    $('#dateYear').textContent = d.getFullYear();
    $('#slotCount').textContent = `${state.today.length} / 3`;
    let html = '';
    for (let i = 0; i < 3; i++) {
      const id = state.today[i];
      const card = id ? cardById(id) : null;
      if (card) html += tcardHTML(card, id);
      else html += `<div class="slot"><div class="slot-empty"><span class="ord">${ORD[i]}</span><span class="txt">${i === 0 ? '空位 · 把卡片放到这里' : '空位'}</span></div></div>`;
    }
    slotsEl.innerHTML = html;
  }

  function bcardInner(card) {
    return `<div class="bc-head">要 事 卡</div>
      <div class="bc-title">${esc(card.title)}</div>
      <div class="bc-foot"><span class="bc-tag">${esc(card.tag)}</span><span class="bc-num">No.${String((state.cards.indexOf(card) + 1) || 1).padStart(2, '0')}</span></div>`;
  }

  function renderBox() {
    const deck = $('#boxDeck');
    const n = state.backlog.length;
    const empty = $('#boxEmpty');
    if (empty) empty.style.display = n ? 'none' : 'flex';
    const count = $('#boxCount');
    if (count) count.textContent = n ? `余 ${n} 张` : '空';
    if (!n) { deck.innerHTML = ''; return; }
    let html = '';
    const edges = Math.min(3, n - 1);
    for (let i = edges; i >= 1; i--) {
      html += `<div class="bcard-edge" style="transform: translate(${i * 3}px, ${i * 4}px) rotate(${i % 2 ? .9 : -.6}deg); filter: brightness(${1 - i * 0.05});"></div>`;
    }
    const top = cardById(state.backlog[0]);
    if (top) {
      html += `<div class="bcard" data-id="${esc(top.id)}" style="--tag:${top.color}">${bcardInner(top)}</div>`;
    }
    deck.innerHTML = html;
  }

  function renderDone() {
    const wrap = $('#doneCards');
    const n = state.done.length;
    $('#doneCount').textContent = n;
    if (!n) {
      wrap.innerHTML = `<div class="done-empty">尚无章</div>`;
      return;
    }
    const shown = state.done.slice(-4);
    let html = '';
    shown.forEach((it, i) => {
      const rot = (i % 2 ? 4.5 : -5) + (i - 1) * 1.1;
      const offX = (i - (shown.length - 1)) * 1.3;
      const offY = (shown.length - 1 - i) * -1.6;
      const seal = it.seal || { rx: .5, ry: .5, seed: 1, md: '', rot: 0 };
      const rx = clamp(seal.rx == null ? .5 : seal.rx, .2, .8);
      const ry = clamp(seal.ry == null ? .5 : seal.ry, .26, .78);
      html += `<div class="dcard" style="transform: translate(${offX.toFixed(1)}px, ${offY.toFixed(1)}px) rotate(${rot}deg); z-index:${i + 1};">
        <span class="dl"></span><span class="dl"></span>
        <img src="${sealURL(seal)}" alt="" style="left:${(rx * 62).toFixed(1)}px; top:${(ry * 78).toFixed(1)}px;">
      </div>`;
    });
    wrap.innerHTML = html;
  }

  function updateClock() {
    const now = new Date();
    const el = $('#homeTime');
    if (el) el.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  }

  function renderHome() {
    const d = getDate();
    updateClock();
    $('#homeDate').textContent = `${dateLabel(d)} ${WEEKS[d.getDay()]}`;
    $('#hwDay').textContent = d.getDate();
    $('#hwMonth').textContent = `${MONTHS[d.getMonth()]} · ${WEEKS[d.getDay()]}`;
    $('#hwYear').textContent = d.getFullYear();

    const items = [];
    state.today.forEach(id => { const c = cardById(id); if (c) items.push({ title: c.title, done: false }); });
    state.done.forEach(it => items.push({ title: it.title, done: true, seal: it.seal }));
    let list = '';
    for (let i = 0; i < 3; i++) {
      const it = items[i];
      if (it) {
        const mark = it.done ? `<img src="${sealURL(it.seal)}" alt="">` : `<span class="open-dot"></span>`;
        list += `<div class="hw-row-item${it.done ? ' done' : ''}"><span class="mark">${mark}</span><span class="tt">${esc(it.title)}</span></div>`;
      } else {
        list += `<div class="hw-row-item dim"><span class="mark"><span class="blank"></span></span><span class="tt">留一件真正重要的事</span></div>`;
      }
    }
    $('#hwCalList').innerHTML = list;
    const footL = `今日已盖 ${state.done.length} 章`;
    const footR = state.today.length ? `还有 ${state.today.length} 件待落章` : (state.done.length ? '都落章了' : '从一张卡片开始');
    $('#hwCalFoot').innerHTML = `<span>${footL}</span><span>${footR}</span>`;

    // box stack widget
    const n = state.backlog.length;
    const shown = Math.max(1, Math.min(6, n));
    let sh = '';
    for (let i = 0; i < shown; i++) {
      const isTop = i === shown - 1;
      const rot = isTop ? -3 : (i % 2 ? 2 : -1.5);
      const offX = i * 1.8, offY = i * 2.5;
      sh += `<i style="transform: translate(${offX.toFixed(1)}px, ${offY.toFixed(1)}px) rotate(${rot}deg); z-index:${i};
        background:${isTop ? '#fbf6ea' : '#eee3cd'};
        box-shadow: 0 ${1 + i * 0.4}px ${2 + i}px rgba(40,24,10,.22), inset 0 0 0 1px rgba(90,66,38,.22);"></i>`;
    }
    $('#hwBoxStack').innerHTML = sh;
    const top = n ? cardById(state.backlog[0]) : null;
    $('#hwBoxCount').textContent = n ? `余 ${n} 张${top ? ' · ' + top.title : ''}` : '盒子空了 · 写一张新卡片';

    $('#hwStampN').textContent = state.done.length;
    const nDone = state.done.length;
    const pending = state.today.length;
    let sub;
    if (pending) sub = `还有 ${pending} 件待落章`;
    else if (!nDone) sub = '今天还没有落章';
    else sub = nDone >= 3 ? '三件事都落了章' : '今天的要事都落章了';
    $('#hwSealSub').textContent = sub;

    // history widget
    const hist = state.history || [];
    const totalStamps = hist.reduce((a, h) => a + (h.count || 0), 0) + nDone;
    $('#hwHistMeta').textContent = hist.length ? `已归档 ${hist.length} 天 · 共 ${totalStamps} 章` : '还没归档过';
    let hh = '';
    if (nDone) hh += `<div class="hwh-day"><b>今天</b><span>盖 ${nDone} 章</span></div>`;
    hist.slice(-3).reverse().forEach(h => {
      hh += `<div class="hwh-day"><b>${esc(h.dateLabel)}</b><span>盖 ${h.count} 章</span></div>`;
    });
    if (!hh) hh = `<div class="hwh-empty">撕下今天这一页，往昔就开始了。</div>`;
    $('#hwHist').innerHTML = hh;
  }

  function archItemHTML(it) {
    const seal = it.seal || { seed: 1, md: '', rot: 0 };
    return `<div class="arch-item"><img src="${sealURL(seal)}" alt=""><span class="at">${esc(it.title)}</span><span class="ah">${esc(it.time || '')}</span></div>`;
  }

  function renderArchive() {
    const body = $('#archiveBody');
    const bodyScroll = body.scrollTop;
    let html = '';
    if (state.done.length) {
      html += `<div class="arch-day"><div class="arch-day-head"><b>今天 · ${dateLabel(getDate())}<span class="arch-today-tag">进行中</span></b><span>已盖 ${state.done.length} 章</span></div>`;
      state.done.slice().reverse().forEach(it => { html += archItemHTML(it); });
      html += `</div>`;
    }
    if (state.today.length) {
      html += `<div class="arch-day"><div class="arch-day-head"><b>今日还在桌上</b><span>待落章 ${state.today.length} 件</span></div>`;
      state.today.forEach(id => {
        const c = cardById(id);
        if (c) html += `<div class="arch-item"><span class="arch-stamp">·</span><span class="at">${esc(c.title)}</span><span class="ah">未落章</span></div>`;
      });
      html += `</div>`;
    }
    (state.history || []).slice().reverse().forEach(h => {
      html += `<div class="arch-day"><div class="arch-day-head"><b>${esc(h.dateLabel)}</b><span>已盖 ${h.count} 章${h.carried ? ` · 顺延 ${h.carried} 件` : ''}</span></div>`;
      if (h.items && h.items.length) h.items.slice().reverse().forEach(it => { html += archItemHTML(it); });
      else html += `<div class="arch-item"><span class="at" style="color:#9a8870">空白的一页，也归档了</span></div>`;
      html += `</div>`;
    });
    if (!html) html = `<div class="arch-empty">还没有落过章。<br>把一张卡片放到今日页，蘸墨，落章。</div>`;
    html += `<button class="arch-reset" id="archReset">清空数据，重新开始</button>`;
    body.innerHTML = html;
    body.scrollTop = bodyScroll;
    const rst = $('#archReset', body);
    if (rst) rst.addEventListener('click', () => {
      if (window.confirm('清空所有卡片、印章与往昔记录，重新开始？')) {
        state = freshState();
        sealCache.clear();
        save();
        closeSheets();
        closeComposer();
        applyStateAll();
        toast('桌面已清空，重新开始', 1800);
      }
    });
  }

  function updateChrome() {
    const n = state.backlog.length;
    const count = $('#boxCount');
    if (count) count.textContent = n ? `余 ${n} 张` : '空';
    $('#slotCount').textContent = `${state.today.length} / 3`;
    $('#doneCount').textContent = state.done.length;
    setHint(hintText());
  }

  function updateSoundBtn() {
    const b = $('#btnSound');
    if (b) b.classList.toggle('muted', !state.sound);
    Sound.setEnabled(!!state.sound);
  }

  function toggleSound() {
    state.sound = !state.sound;
    save();
    updateSoundBtn();
    if (state.sound) { Sound.ensure(); Sound.tick(); }
    toast(state.sound ? '声音已打开' : '声音已关闭', 1200);
  }

  /* ============================================================
     view switching (desk / home)
     ============================================================ */
  function setView(v) {
    if (busy) return;
    const view = v === 'home' ? 'home' : 'desk';
    if (stage.dataset.view === view) return;
    stage.dataset.view = view;
    state.view = view;
    save();
    $('#deskView').setAttribute('aria-hidden', view === 'home' ? 'true' : 'false');
    $('#homeView').setAttribute('aria-hidden', view === 'home' ? 'false' : 'true');
    if (view === 'home') { renderHome(); Sound.pick(); }
    else { Sound.tick(); }
  }

  /* ============================================================
     sheets / modal
     ============================================================ */
  function openArchive() {
    renderArchive();
    archiveOpen = true;
    $('#archiveSheet').classList.add('on');
    $('#archiveSheet').setAttribute('aria-hidden', 'false');
    $('#sheetBackdrop').classList.add('on');
    Sound.pick();
  }
  function closeSheets() {
    archiveOpen = false;
    $('#archiveSheet').classList.remove('on');
    $('#archiveSheet').setAttribute('aria-hidden', 'true');
    $('#sheetBackdrop').classList.remove('on');
  }
  function openComposer() {
    if (busy) return;
    closeSheets();
    $('#composer').classList.add('on');
    $('#composer').setAttribute('aria-hidden', 'false');
    $('#newTitle').value = '';
    $('#newNote').value = '';
    setTimeout(() => { try { $('#newTitle').focus(); } catch (e) { /* ignore */ } }, 80);
    Sound.flip();
  }
  function closeComposer() {
    $('#composer').classList.remove('on');
    $('#composer').setAttribute('aria-hidden', 'true');
  }
  function submitCompose() {
    const title = $('#newTitle').value.trim();
    if (!title) {
      toast('先写下这件事');
      try { $('#newTitle').focus(); } catch (e) { /* ignore */ }
      return;
    }
    const note = $('#newNote').value.trim();
    const id = 'u' + Date.now().toString(36);
    const card = { id, title: title.slice(0, 24), tag: '自己', color: '#546b7d', note: note.slice(0, 40), subs: [], subsDone: [] };
    state.cards.push(card);
    state.backlog.unshift(id);
    save();
    closeComposer();
    renderBox();
    updateChrome();
    if (stage.dataset.view === 'home') renderHome();
    Sound.place();
    haptic(6);
    toast('卡片放进盒子了', 1500);
  }

  /* ============================================================
     card drag: box -> today page
     ============================================================ */
  function onDeckPointerDown(e) {
    if (busy || dragCard) return;
    const bc = e.target.closest ? e.target.closest('.bcard') : null;
    if (!bc) return;
    Sound.ensure();
    if (state.today.length >= 3) {
      toast('今日三件事已排满 · 先落章或撕下今日页');
      shakePage();
      return;
    }
    const id = bc.dataset.id;
    const card = cardById(id);
    if (!card) return;
    const p = pt(e);
    const { r, k } = stageK();
    const b = bc.getBoundingClientRect();
    const cardLeft = (b.left - r.left) / k;
    const cardTop = (b.top - r.top) / k;
    const cardW = b.width / k;
    const cardH = b.height / k;
    const grabX = p.x - cardLeft;
    const grabY = p.y - cardTop;

    const ghost = bc.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('data-id');
    ghost.style.setProperty('--tag', card.color);
    ghost.style.width = cardW + 'px';
    ghost.style.height = cardH + 'px';
    floatLayer.appendChild(ghost);

    dragCard = {
      id, src: bc, ghost, grabX, grabY, cardW, cardH,
      startX: p.x, startY: p.y, lastX: p.x, lastY: p.y,
      moved: false, overPage: false, rot: 1.5,
    };
    ghost.style.left = (p.x - grabX) + 'px';
    ghost.style.top = (p.y - grabY) + 'px';
    ghost.style.transform = 'rotate(1.5deg) scale(1.02)';
    bc.classList.add('dragging-src');
    Sound.pick();
    haptic(4);

    window.addEventListener('pointermove', onDeckMove);
    window.addEventListener('pointerup', onDeckUp);
    window.addEventListener('pointercancel', onDeckUp);
    e.preventDefault();
  }

  function onDeckMove(e) {
    const g = dragCard; if (!g) return;
    const p = pt(e);
    if (!g.moved && Math.hypot(p.x - g.startX, p.y - g.startY) > 4) g.moved = true;
    const dx = p.x - g.startX;
    const rot = clamp(1.5 + dx * 0.05, -13, 14);
    g.rot = rot;
    g.lastX = p.x; g.lastY = p.y;
    g.ghost.style.left = (p.x - g.grabX) + 'px';
    g.ghost.style.top = (p.y - g.grabY) + 'px';
    g.ghost.style.transform = `rotate(${rot.toFixed(2)}deg) scale(1.035)`;
    const pr = lrect(page);
    const inside = p.x > pr.left - 8 && p.x < pr.right + 8 && p.y > pr.top + 18 && p.y < pr.bottom + 4;
    if (inside !== g.overPage) {
      g.overPage = inside;
      page.classList.toggle('drop-ready', inside);
      if (inside) Sound.tick();
    }
  }

  function onDeckUp(e) {
    const g = dragCard; if (!g) return;
    dragCard = null;
    window.removeEventListener('pointermove', onDeckMove);
    window.removeEventListener('pointerup', onDeckUp);
    window.removeEventListener('pointercancel', onDeckUp);
    page.classList.remove('drop-ready');

    let overPage = g.overPage;
    if (e && e.clientX != null && e.type !== 'pointercancel') {
      const p = pt(e);
      const pr = lrect(page);
      overPage = p.x > pr.left - 8 && p.x < pr.right + 8 && p.y > pr.top + 18 && p.y < pr.bottom + 4;
    }
    const drop = overPage && state.today.length < 3 && e && e.type !== 'pointercancel';
    if (drop) {
      const gr = g.ghost.getBoundingClientRect();
      const { k } = stageK();
      g.ghost.remove();
      scheduleCard(g.id, gr, g.rot, k);
    } else {
      const sr = g.src ? g.src.getBoundingClientRect() : null;
      const gr = g.ghost.getBoundingClientRect();
      const { k } = stageK();
      if (sr) {
        const dx = (sr.left - gr.left) / k;
        const dy = (sr.top - gr.top) / k;
        const sc = (sr.width / k) / (gr.width / k);
        const anim = g.ghost.animate([
          { transform: g.ghost.style.transform || 'none', opacity: 1 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(-1.2deg) scale(${sc.toFixed(3)})`, opacity: 0.25 },
        ], { duration: 250, easing: 'cubic-bezier(.3,.7,.3,1)' });
        const fin = () => {
          g.ghost.remove();
          if (g.src && g.src.isConnected) g.src.classList.remove('dragging-src');
        };
        anim.finished.then(fin).catch(fin);
      } else {
        g.ghost.remove();
      }
      Sound.drop();
    }
  }

  function scheduleCard(id, ghostRect, rot, k) {
    const idx = state.backlog.indexOf(id);
    if (idx >= 0) state.backlog.splice(idx, 1);
    state.today.push(id);
    renderPage(); renderBox(); save(); updateChrome();
    Sound.place(); haptic(8);
    const el = slotsEl.querySelector(`.tcard[data-id="${id}"]`);
    if (el) {
      const nr = el.getBoundingClientRect();
      const dx = (ghostRect.left - nr.left) / k;
      const dy = (ghostRect.top - nr.top) / k;
      el.animate([
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${rot.toFixed(1)}deg) scale(1.02)` },
        { transform: 'translate(0,0) rotate(0deg) scale(1)' },
      ], { duration: 430, easing: 'cubic-bezier(.22,.85,.25,1)' });
    }
    if (stage.dataset.view === 'home') renderHome();
    return el;
  }

  /* ============================================================
     card flip & subtasks
     ============================================================ */
  function onSlotsClick(e) {
    if (busy) return;
    const tc = e.target.closest ? e.target.closest('.tcard') : null;
    if (!tc) return;
    const id = tc.dataset.id;
    const card = cardById(id);
    if (!card) return;
    const sub = e.target.closest('.tc-sub');
    if (sub && tc.classList.contains('flipped')) {
      e.stopPropagation();
      const i = +sub.dataset.sub;
      card.subsDone = card.subsDone || [];
      card.subsDone[i] = !card.subsDone[i];
      sub.classList.toggle('done', !!card.subsDone[i]);
      Sound.subTick(); haptic(5); save();
      return;
    }
    tc.classList.toggle('flipped');
    Sound.flip();
  }

  /* ============================================================
     stamp: drag, dip ink, dry stamp, real stamp
     ============================================================ */
  function setStampCenter(x, y) {
    stampC.x = x; stampC.y = y;
    stampEl.style.left = x + 'px';
    stampEl.style.top = y + 'px';
  }
  function returnStamp() {
    setStampCenter(STAMP_REST.x, STAMP_REST.y);
  }
  function cardUnderPoint(x, y, padv = 6) {
    const cards = $$('.tcard', slotsEl);
    for (let i = 0; i < cards.length; i++) {
      const tc = cards[i];
      const r = lrect(tc);
      if (x >= r.left - padv && x <= r.right + padv && y >= r.top - padv && y <= r.bottom + padv) {
        return { el: tc, r };
      }
    }
    return null;
  }
  function clearStampHover() {
    $$('.tcard.stamp-ready', slotsEl).forEach(el => {
      el.classList.remove('stamp-ready');
      const g = el.querySelector('.tc-seal');
      if (g) { g.innerHTML = ''; g.dataset.mode = ''; }
    });
    inkpadEl.classList.remove('hot');
  }

  function onStampPointerDown(e) {
    if (busy || stampDrag) return;
    Sound.ensure();
    const p = pt(e);
    stampDrag = {
      offX: p.x - stampC.x, offY: p.y - stampC.y,
      moved: false,
      target: null, targetRx: 0, targetRy: 0,
      pending: { seed: Math.floor(Math.random() * 1e6) + 1, rot: (rnd() * 22 - 11), md: mdLabel(getDate()) },
      url: null, hoverInk: false,
    };
    stampEl.style.left = stampC.x + 'px';
    stampEl.style.top = stampC.y + 'px';
    stampEl.classList.add('dragging');
    Sound.pick(); haptic(4);
    window.addEventListener('pointermove', onStampMove);
    window.addEventListener('pointerup', onStampUp);
    window.addEventListener('pointercancel', onStampUp);
    e.preventDefault();
  }

  function onStampMove(e) {
    const s = stampDrag; if (!s) return;
    const p = pt(e);
    const rawX = p.x - s.offX;
    const rawY = p.y - s.offY;
    const x = clamp(rawX, 26, 364);
    const y = clamp(rawY, 40, 826);
    setStampCenter(x, y);
    const prev = s.last || { x, y };
    const vx = x - prev.x;
    s.last = { x, y };
    if (!s.moved && (Math.abs(vx) > 0.5 || Math.abs(y - prev.y) > 0.5)) s.moved = true;
    const tilt = clamp(6 + vx * 0.7, -9, 17);
    stampEl.style.transform = `rotate(${tilt.toFixed(1)}deg) scale(1.07)`;

    // ink pad hover
    const inInk = Math.hypot(x - INKPAD_C.x, y - INKPAD_C.y) < 60;
    if (inInk) {
      if (!s.hoverInk) { s.hoverInk = true; inkpadEl.classList.add('hot'); Sound.tick(); }
    } else if (s.hoverInk) {
      s.hoverInk = false; inkpadEl.classList.remove('hot');
    }

    const hit = inInk ? null : cardUnderPoint(x, y, 6);
    const tEl = hit ? hit.el : null;
    if (tEl !== s.target) {
      if (s.target) {
        s.target.classList.remove('stamp-ready');
        const og = s.target.querySelector('.tc-seal');
        if (og) { og.innerHTML = ''; og.dataset.mode = ''; }
      }
      s.target = tEl;
      if (tEl) tEl.classList.add('stamp-ready');
    }
    if (hit) {
      const r = hit.r;
      const rx = clamp((x - r.left) / r.width, 0.14, 0.86);
      const ry = clamp((y - r.top) / r.height, 0.30, 0.70);
      s.targetRx = rx; s.targetRy = ry;
      const layer = tEl.querySelector('.tc-seal');
      if (state.ink) {
        if (!s.url) s.url = sealURL(s.pending);
        if (layer.dataset.mode !== 'ink') {
          layer.dataset.mode = 'ink';
          layer.innerHTML = `<img class="seal-img seal-ghost" src="${s.url}" alt="" style="left:${(rx * 100).toFixed(2)}%; top:${(ry * 100).toFixed(2)}%"><span class="ghost-ring" style="left:${(rx * 100).toFixed(2)}%; top:${(ry * 100).toFixed(2)}%"></span>`;
        } else {
          const im = layer.querySelector('.seal-ghost');
          const rg = layer.querySelector('.ghost-ring');
          if (im) { im.style.left = (rx * 100).toFixed(2) + '%'; im.style.top = (ry * 100).toFixed(2) + '%'; }
          if (rg) { rg.style.left = (rx * 100).toFixed(2) + '%'; rg.style.top = (ry * 100).toFixed(2) + '%'; }
        }
      } else {
        if (layer.dataset.mode !== 'dry') {
          layer.dataset.mode = 'dry';
          layer.innerHTML = `<span class="ghost-ring dry" style="left:${(rx * 100).toFixed(2)}%; top:${(ry * 100).toFixed(2)}%"></span>`;
        } else {
          const rg = layer.querySelector('.ghost-ring');
          if (rg) { rg.style.left = (rx * 100).toFixed(2) + '%'; rg.style.top = (ry * 100).toFixed(2) + '%'; }
        }
      }
      setHint(state.ink ? '松手落章' : '还没有墨 · 先把章拖到印泥上');
    } else if (inInk) {
      setHint('松手蘸墨');
    } else {
      setHint(hintText());
    }
  }

  function onStampUp(e) {
    const s = stampDrag; if (!s) return;
    stampDrag = null;
    window.removeEventListener('pointermove', onStampMove);
    window.removeEventListener('pointerup', onStampUp);
    window.removeEventListener('pointercancel', onStampUp);
    if (e && e.clientX != null && e.type !== 'pointercancel' && s.moved) {
      // trust last moved position; no recompute needed
    }
    const overInk = Math.hypot(stampC.x - INKPAD_C.x, stampC.y - INKPAD_C.y) < 60;
    let hitEl = null, rx = 0, ry = 0;
    if (!overInk) {
      const hit = cardUnderPoint(stampC.x, stampC.y, 6);
      if (hit) {
        hitEl = hit.el;
        rx = clamp((stampC.x - hit.r.left) / hit.r.width, 0.14, 0.86);
        ry = clamp((stampC.y - hit.r.top) / hit.r.height, 0.30, 0.70);
      }
    }
    // clear hover visuals
    clearStampHover();
    stampEl.classList.remove('dragging');
    stampEl.style.transform = '';
    if (overInk) {
      dipInk();
      return;
    }
    if (hitEl && e && e.type !== 'pointercancel' && state.today.includes(hitEl.dataset.id)) {
      setStampCenter(stampC.x, stampC.y);
      doStamp(hitEl, rx, ry, s.pending, s.url);
    } else {
      setHint(hintText());
      returnStamp();
      if (e && e.type !== 'pointercancel') Sound.drop();
    }
  }

  async function dipInk() {
    busy = true;
    // travel to ink pad center (CSS transition on left/top)
    stampEl.style.left = INKPAD_C.x + 'px';
    stampEl.style.top = INKPAD_C.y + 'px';
    stampC = { x: INKPAD_C.x, y: INKPAD_C.y };
    await wait(330);
    stampEl.classList.add('pressing');
    inkpadEl.classList.add('dipping');
    await wait(130);
    Sound.ink(); haptic(16);
    inkpadEl.classList.remove('dipping');
    inkpadEl.classList.add('rippling');
    setTimeout(() => inkpadEl.classList.remove('rippling'), 620);
    state.ink = true;
    stampEl.classList.add('inked');
    save();
    updateChrome();
    await wait(190);
    stampEl.classList.remove('pressing');
    await wait(150);
    returnStamp();
    await wait(470);
    busy = false;
    setHint(hintText());
    if (stage.dataset.view === 'home') renderHome();
  }

  async function doStamp(cardEl, rx, ry, pending, url) {
    busy = true;
    const hasInk = state.ink;
    const id = cardEl.dataset.id;
    const card = cardById(id);
    stampEl.classList.add('pressing');
    if (hasInk) { Sound.stamp(); haptic([16, 26, 20]); }
    else { Sound.dry(); haptic(10); }
    await wait(190);
    stampEl.classList.remove('pressing');

    if (!hasInk) {
      const layer = cardEl.querySelector('.tc-seal');
      if (layer) {
        layer.dataset.mode = 'dry';
        layer.innerHTML = `<span class="ghost-ring dry show" style="left:${(rx * 100).toFixed(2)}%; top:${(ry * 100).toFixed(2)}%"></span>`;
      }
      Sound.drop();
      await wait(240);
      if (layer) { layer.innerHTML = ''; layer.dataset.mode = ''; }
      returnStamp();
      busy = false;
      setHint(hintText());
      toast('干章没有墨 · 先蘸印泥，再落章', 2200);
      return;
    }

    // consume ink
    state.ink = false;
    stampEl.classList.remove('inked');
    const seal = { rx, ry, rot: pending.rot, seed: pending.seed, md: pending.md };
    const sealSrc = url || sealURL(pending);

    // stamp lifts and returns to rest
    returnStamp();

    // reveal the mark on the card
    const sealLayer = cardEl.querySelector('.tc-seal');
    if (sealLayer) {
      sealLayer.dataset.mode = 'ink';
      sealLayer.innerHTML = `<img class="seal-img reveal" src="${sealSrc}" alt="" style="left:${(rx * 100).toFixed(2)}%; top:${(ry * 100).toFixed(2)}%">`;
      const img = sealLayer.querySelector('img');
      if (img) {
        img.animate([
          { opacity: 0, transform: 'translate(-50%,-50%) scale(1.18)', filter: 'blur(2px) saturate(1.5)' },
          { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', filter: 'blur(0) saturate(1)' },
        ], { duration: 320, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
      }
    }
    Sound.swish();
    await wait(460);

    // card glides to the done pile
    await flyToDone(cardEl, id, card, seal);
    busy = false;
    updateChrome();
    save();
    if (state.today.length === 0) {
      const n = state.done.length;
      if (n >= 3) toast('三件事都落了章 · 今天很扎实', 2600);
      else if (n > 0) toast('今天的要事都落章了 · 可以撕页归档', 2400);
    }
    if (stage.dataset.view === 'home') renderHome();
  }

  async function flyToDone(cardEl, id, card, seal) {
    const lr = lrect(cardEl);
    const clone = cardEl.cloneNode(true);
    clone.classList.add('fly-card');
    clone.style.position = 'absolute';
    clone.style.left = lr.left + 'px';
    clone.style.top = lr.top + 'px';
    clone.style.width = lr.width + 'px';
    clone.style.height = lr.height + 'px';
    clone.style.margin = '0';
    clone.style.zIndex = '60';
    clone.style.pointerEvents = 'none';
    clone.style.transform = 'none';
    clone.style.transition = 'none';
    floatLayer.appendChild(clone);

    const now = new Date();
    const uid = 'd' + now.getTime();
    const time = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const item = { uid, id, title: card.title, tag: card.tag, color: card.color, seal, time, ts: now.getTime() };
    state.today = state.today.filter(x => x !== id);
    state.done.push(item);
    save();
    renderPage();
    updateChrome();

    // target: top of done pile (logical)
    const pile = lrect($('#donePile'));
    const target = { x: pile.left + 41, y: pile.top + 44 };
    const cx = lr.left + lr.width / 2, cy = lr.top + lr.height / 2;
    const dx = target.x - cx, dy = target.y - cy;
    const anim = clone.animate([
      { transform: 'translate(0,0) rotate(0deg) scale(1)', opacity: 1, offset: 0 },
      { transform: `translate(${(dx * 0.32).toFixed(1)}px, ${(dy * 0.32 - 24).toFixed(1)}px) rotate(-4deg) scale(.8)`, opacity: 1, offset: .42 },
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(14deg) scale(.18)`, opacity: 0, offset: 1 },
    ], { duration: 560, easing: 'cubic-bezier(.35,.1,.4,1)' });
    Sound.swish();
    try { await anim.finished; } catch (e) { /* ignore */ }
    clone.remove();
    renderDone();
    haptic(8);
  }

  /* ============================================================
     tear today page -> archive, next day
     ============================================================ */
  function onTearPointerDown(e) {
    if (busy || tearDrag || dragCard || stampDrag) return;
    Sound.ensure();
    const p = pt(e);
    tearDrag = { startX: p.x, startY: p.y, moved: 0, dx: 0, dy: 0 };
    page.classList.add('pulling');
    window.addEventListener('pointermove', onTearPointerMove);
    window.addEventListener('pointerup', onTearPointerUp);
    window.addEventListener('pointercancel', onTearPointerUp);
    e.preventDefault();
  }
  function onTearPointerMove(e) {
    const t = tearDrag; if (!t) return;
    const p = pt(e);
    t.dx = p.x - t.startX; t.dy = p.y - t.startY;
    t.moved = Math.hypot(t.dx, t.dy);
    const f = Math.min(1, t.moved / 120);
    page.style.transform = `translate(${(t.dx * 0.1).toFixed(1)}px, ${(t.dy * 0.05).toFixed(1)}px) rotate(${(t.dx * 0.012).toFixed(2)}deg)`;
    page.style.opacity = String(1 - f * 0.12);
  }
  function onTearPointerUp(e) {
    const t = tearDrag; if (!t) return;
    tearDrag = null;
    window.removeEventListener('pointermove', onTearPointerMove);
    window.removeEventListener('pointerup', onTearPointerUp);
    window.removeEventListener('pointercancel', onTearPointerUp);
    page.classList.remove('pulling');
    page.style.transform = '';
    page.style.opacity = '';
    const cancelled = e && e.type === 'pointercancel';
    if (!cancelled && t.moved > 80) tearDay();
  }

  async function tearDay() {
    if (busy) return;
    busy = true;
    const d = getDate();
    const label = dateLabel(d);
    const count = state.done.length;
    const carried = state.today.length;
    const entry = {
      dateKey: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
      dateLabel: label, count, carried, items: state.done.slice(),
    };
    state.history.push(entry);
    state.backlog = [...state.today, ...state.backlog];
    state.today = [];
    state.done = [];
    state.dayOffset = (state.dayOffset || 0) + 1;
    save();
    Sound.tear(); haptic([10, 22, 16]);
    const anim = page.animate([
      { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
      { transform: 'translate(24px,-36px) rotate(2deg)', opacity: 1, offset: .28 },
      { transform: 'translate(150px,-640px) rotate(16deg)', opacity: 0 },
    ], { duration: 640, easing: 'cubic-bezier(.45,.02,.72,.52)', fill: 'forwards' });
    try { await anim.finished; } catch (e) { /* ignore */ }
    anim.cancel();
    renderPage(); renderBox(); renderDone(); updateChrome();
    page.classList.remove('enter');
    void page.offsetWidth;
    page.classList.add('enter');
    await wait(520);
    page.classList.remove('enter');
    const bits = [];
    bits.push(`已盖 ${count} 章`);
    if (carried) bits.push(`${carried} 件顺延回盒子`);
    if (!count && !carried) bits.push('空白的一页也归档了');
    toast(`${label} 已归档 · ${bits.join(' · ')}`, 3200);
    Sound.place();
    busy = false;
    setHint(hintText());
    if (stage.dataset.view === 'home') renderHome();
  }

  /* ============================================================
     apply state & bind
     ============================================================ */
  function applyStateAll() {
    renderPage();
    renderBox();
    renderDone();
    updateSoundBtn();
    updateChrome();
    const view = state.view === 'home' ? 'home' : 'desk';
    stage.dataset.view = view;
    $('#deskView').setAttribute('aria-hidden', view === 'home' ? 'true' : 'false');
    $('#homeView').setAttribute('aria-hidden', view === 'home' ? 'false' : 'true');
    if (view === 'home') renderHome();
    stampC = { x: STAMP_REST.x, y: STAMP_REST.y };
    stampEl.style.left = stampC.x + 'px';
    stampEl.style.top = stampC.y + 'px';
    stampEl.classList.toggle('inked', !!state.ink);
  }

  function bindEvents() {
    $('#btnSound').addEventListener('click', toggleSound);
    $('#btnHome').addEventListener('click', () => setView('home'));
    $('#btnArchive').addEventListener('click', openArchive);
    $('#btnToDesk').addEventListener('click', () => setView('desk'));
    $('#dockDesk').addEventListener('click', () => setView('desk'));
    $('#dockArchive').addEventListener('click', openArchive);
    $('#dockCompose').addEventListener('click', openComposer);
    $('#hwCal').addEventListener('click', () => setView('desk'));
    $('#hwCal').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setView('desk'); } });
    $('#hwWide').addEventListener('click', openArchive);
    $('#hwWide').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openArchive(); } });
    $('#donePile').addEventListener('click', openArchive);
    $('#sheetBackdrop').addEventListener('click', closeSheets);
    $('#archiveClose').addEventListener('click', closeSheets);
    $('#boxDeck').addEventListener('pointerdown', onDeckPointerDown);
    slotsEl.addEventListener('click', onSlotsClick);
    stampEl.addEventListener('pointerdown', onStampPointerDown);
    $('#tearCorner').addEventListener('pointerdown', onTearPointerDown);
    $('#btnCompose').addEventListener('click', openComposer);
    $('#composeCancel').addEventListener('click', closeComposer);
    $('#composeOk').addEventListener('click', submitCompose);
    $('#newTitle').addEventListener('keydown', e => { if (e.key === 'Enter') submitCompose(); });
    $('#newNote').addEventListener('keydown', e => { if (e.key === 'Enter') submitCompose(); });
    $('#composer').addEventListener('pointerdown', e => { if (e.target === $('#composer')) closeComposer(); });
    stage.addEventListener('contextmenu', e => e.preventDefault());
    stage.addEventListener('dragstart', e => e.preventDefault());

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if ($('#composer').classList.contains('on')) closeComposer();
        else if (archiveOpen) closeSheets();
        else if (stage.dataset.view === 'home') setView('desk');
        return;
      }
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = (e.key || '').toLowerCase();
      if (k === 'h') setView(stage.dataset.view === 'home' ? 'desk' : 'home');
      else if (k === 'm') toggleSound();
    });
  }

  function init() {
    fit();
    applyStateAll();
    bindEvents();
    loadInkNoise();
    setInterval(() => { if (stage.dataset.view === 'home') updateClock(); }, 15000);
    window.__LZ = {
      get state() { return state; },
      setView, openArchive, openComposer, tearDay,
      get busy() { return busy; },
      get stampC() { return stampC; },
      get ink() { return state.ink; },
      sealURL,
    };
  }

  init();
})();
