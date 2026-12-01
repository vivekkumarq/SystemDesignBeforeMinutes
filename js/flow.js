// Interactive walkthroughs. A lesson embeds one as a ```flow block:
// { "title": "...", "metrics": ["Latency"]?,
//   "nodes": { "id": "📱 Label@x,y" },            x,y are 0-100 inside the stage
//   "steps": [{ "t": "short title", "s": "narration (markdown)", "k": "key idea"?, "tag": "problem|idea|fix|result|real"?,
//               "go": ["a>b: label", ["b>c", "b>d"]],  each item runs after the previous; an inner array runs together; "a>b!" is an error
//               "add": "id a-b", "hide": "id", "down": "id", "up": "id", "cut": "a-b", "hot": "id",
//               "note": { "id": "text" }, "m": { "Latency": "24 ms" } }] }   "!" before a note/metric marks it bad, "+" good
(() => {
  'use strict';
  const NODE = /^(\S+)\s+(.+?)\s*@\s*(-?\d+)\s*,\s*(-?\d+)\s*$/;
  const HOP = /^\s*(\w+)\s*>\s*(\w+)\s*(!?)\s*(?::\s*(.*))?$/;
  const TAG = { problem: 'Problem', idea: 'Idea', fix: 'Fix', result: 'Result', real: 'Real life', try: 'Try it' };
  const ORDER = [0, 1, 2, 3, 5, 6, 4, 7];
  const ids = (s) => String(s || '').split(/[\s,]+/).filter(Boolean);
  const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (s) => (window.marked ? window.marked.parse(String(s)) : `<p>${esc(s)}</p>`);
  const mdi = (s) => (window.marked ? window.marked.parseInline(String(s)) : esc(s));
  const sign = (v) => (v == null ? '' : String(v)[0] === '!' ? ' bad' : String(v)[0] === '+' ? ' good' : '');
  const bare = (v) => String(v).replace(/^[!+]/, '');

  // Pure: JSON text or object -> checked flow. Throws a readable error (tools/check.js uses this too).
  function parse(src) {
    const f = typeof src === 'string' ? JSON.parse(src) : src;
    if (!f.title || !f.nodes || !Array.isArray(f.steps) || !f.steps.length) throw new Error('needs title, nodes and steps');
    const nodes = {};
    Object.entries(f.nodes).forEach(([id, def], k) => {
      const m = NODE.exec(def);
      if (!/^\w+$/.test(id) || !m) throw new Error(`node ${id}: "${def}" should look like "🖥️ Label@x,y"`);
      nodes[id] = { id, icon: m[1], label: m[2], x: +m[3], y: +m[4], k };
    });
    const known = (id, where) => { if (!nodes[id]) throw new Error(`${where}: unknown node "${id}"`); return id; };
    const pair = (t, where) => { const [a, b] = t.split('-'); return [known(a, where), known(b, where)]; };
    const steps = f.steps.map((s, i) => {
      const where = `step ${i + 1}`;
      if (!s.t) throw new Error(`${where}: needs "t"`);
      const go = (typeof s.go === 'string' ? [s.go] : s.go || []).map((g) => (Array.isArray(g) ? g : [g]).map((h) => {
        const m = HOP.exec(h);
        if (!m) throw new Error(`${where}: hop "${h}" should look like "a>b: label"`);
        return { a: known(m[1], where), b: known(m[2], where), err: !!m[3], label: m[4] || '' };
      }));
      const add = ids(s.add).map((t) => (t.includes('-') ? pair(t, where) : known(t, where)));
      const note = s.note || {};
      Object.keys(note).forEach((id) => known(id, where));
      return {
        t: s.t, s: s.s || '', k: s.k || '', tag: s.tag || '', m: s.m || {}, note, go, add,
        hide: ids(s.hide).map((id) => known(id, where)), down: ids(s.down).map((id) => known(id, where)),
        up: ids(s.up).map((id) => known(id, where)), hot: ids(s.hot).map((id) => known(id, where)),
        cut: ids(s.cut).map((t) => pair(t, where)),
      };
    });
    const metrics = f.metrics || [...new Set(steps.flatMap((s) => Object.keys(s.m)))];
    return { title: f.title, nodes, steps, metrics };
  }

  // What the stage shows at step i: everything introduced so far, minus what was hidden or cut.
  function stateAt(F, i) {
    const vis = new Set(), down = new Set(), links = new Map(), m = {};
    const link = (a, b) => { vis.add(a); vis.add(b); links.set(key(a, b), [a, b]); };
    for (let k = 0; k <= i; k++) {
      const s = F.steps[k];
      s.hide.forEach((id) => vis.delete(id));
      s.cut.forEach(([a, b]) => links.delete(key(a, b)));
      s.add.forEach((t) => (Array.isArray(t) ? link(...t) : vis.add(t)));
      s.go.flat().forEach((h) => link(h.a, h.b));
      [...s.hot, ...Object.keys(s.note)].forEach((id) => vis.add(id));
      s.down.forEach((id) => { vis.add(id); down.add(id); });
      s.up.forEach((id) => down.delete(id));
      Object.assign(m, s.m);
    }
    for (const [k, [a, b]] of links) if (!vis.has(a) || !vis.has(b)) links.delete(k);
    return { vis, down, links, m };
  }

  // Each node's shape follows its role, picked from its icon; each skin has its own connector style.
  const SHAPE = {};
  [['person', '📱 👩 🧑 👥 🙋 💻 👤 🧍 🧳 📺 👵 🧑‍💻 👩‍💻 👩‍💼 🧑‍💼 🙂 🦹 🛵 ⌨️ ❌ ⭕ 🧑‍🍳 🎧 🚗 🛒 🎬 🎥'],
    ['store', '🗄️ 🗃️ 🏦 📖 💽 🐘 🍃 💾 📒 🪣 📚 🗂️ 📁 📀 🧱 🏬'],
    ['cache', '⚡ 🧠 🧮 🌸 🔑'],
    ['router', '⚖️ 🧭 🔀 🚪 🔌 🔁 🛡️ 🚧'],
    ['queue', '📨 📤 📥 🚨 📣 🪦 ⏳ 🐦'],
    ['orb', '🌍 🌐 🌏 ☁️ 📡']].forEach(([k, list]) => list.split(' ').forEach((ic) => { SHAPE[ic.replace(/\\uFE0F/g, '')] = k; }));
  const shapeOf = (icon) => SHAPE[icon.replace(/\\uFE0F/g, '')] || 'box'; // strip the emoji variation selector
  const LINK = { blueprint: 'elbow', circuit: 'elbow', radar: 'line' };

  // Geometry of the connector between two nodes, in the stage's 0-100 space. The same path is used in both directions.
  function geo(F, a, b, style) {
    const rev = a > b, A = F.nodes[rev ? b : a], B = F.nodes[rev ? a : b];
    let pts;
    if (style === 'elbow' && A.x !== B.x && A.y !== B.y) {
      const h = Math.abs(B.x - A.x) >= Math.abs(B.y - A.y), m = h ? (A.x + B.x) / 2 : (A.y + B.y) / 2;
      pts = h ? [[A.x, A.y], [m, A.y], [m, B.y], [B.x, B.y]] : [[A.x, A.y], [A.x, m], [B.x, m], [B.x, B.y]];
    } else if (style === 'curve') {
      const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
      const cx = (A.x + B.x) / 2 - (dy / len) * len * 0.18, cy = (A.y + B.y) / 2 + (dx / len) * len * 0.18;
      pts = Array.from({ length: 13 }, (_, i) => { const t = i / 12, u = 1 - t; return [u * u * A.x + 2 * u * t * cx + t * t * B.x, u * u * A.y + 2 * u * t * cy + t * t * B.y]; });
    } else pts = [[A.x, A.y], [B.x, B.y]];
    const L = [0];
    for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const off = L.map((l) => l / (L[L.length - 1] || 1));
    let i = 1;
    while (i < off.length - 1 && off[i] < 0.5) i++;
    const f = (0.5 - off[i - 1]) / ((off[i] - off[i - 1]) || 1);
    const mid = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
    return { d: 'M' + pts.map((p) => p.map((n) => +n.toFixed(2)).join(' ')).join('L'), pts, off, mid, rev };
  }

  const HOPMS = 950, GAP = 220, DWELL = 1500;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  // DOM: build a player. opts.compact = caption under the stage; opts.auto = advance by itself and loop.
  function mount(F, opts = {}) {
    const N = F.steps.length;
    const el = document.createElement('section');
    el.className = 'flow' + (opts.compact ? ' compact' : '');
    el.dataset.skin = opts.skin || 'dots';
    const style = LINK[el.dataset.skin] || 'curve';
    el.tabIndex = 0;
    el.setAttribute('aria-label', `Walkthrough: ${F.title}`);
    el.innerHTML = `
      <div class="flow-head"><span class="flow-kicker">${opts.compact ? '● Live' : '▶ Walkthrough'}</span><b class="flow-title">${esc(F.title)}</b>
        <span class="flow-ctl"><button type="button" data-a="replay" title="Replay this step (R)">⟲<span> Replay</span></button><button type="button" data-a="pause" title="Pause (Space)" aria-pressed="false"><i class="i-pause">❚❚</i><i class="i-play">▶</i><span class="l-pause"> Pause</span><span class="l-play"> Play</span></button></span></div>
      ${F.metrics.length ? `<div class="flow-metrics">${F.metrics.map((n) => `<div class="fm" data-m="${esc(n)}"><small>${esc(n)}</small><b>—</b></div>`).join('')}</div>` : ''}
      <div class="flow-body">
        <div class="flow-stage"${opts.mark ? ` data-mark="${esc(opts.mark)}"` : ''}><div class="flow-canvas">
          <svg class="flow-links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"></svg>
          ${Object.values(F.nodes).map((n) => `<div class="fn k-${shapeOf(n.icon)}" data-n="${n.id}" style="left:${n.x}%;top:${n.y}%;--nc:var(--p${ORDER[n.k % 8]})"><span class="fi"><b>${esc(n.icon)}</b></span><span class="fl">${esc(n.label)}</span><span class="fb"></span></div>`).join('')}
          <div class="flow-fx"></div></div>
          ${opts.compact ? '' : '<div class="flow-legend"><span class="lg req">request</span><span class="lg back">reply</span><span class="lg err">failure</span></div>'}
        </div>
        <div class="flow-panel" aria-live="polite"></div>
      </div>
      <ol class="flow-line" style="--n:${N}">${F.steps.map((s, i) => `<li><button type="button" data-go="${i}" aria-label="Step ${i + 1}: ${esc(s.t)}"><i>${i + 1}</i><span>${esc(s.t)}</span></button></li>`).join('')}</ol>`;

    const q = (s) => el.querySelector(s), qa = (s) => [...el.querySelectorAll(s)];
    const svg = q('svg'), fx = q('.flow-fx'), panel = q('.flow-panel'), line = q('.flow-line');
    let cur = 0, playing = !still(), visible = true, token = 0, timer;

    function show(i) {
      cur = (i + N) % N;
      const s = F.steps[cur], st = stateAt(F, cur);
      const fresh = new Set(cur ? [...st.vis].filter((id) => !stateAt(F, cur - 1).vis.has(id)) : []);
      qa('.fn').forEach((n) => {
        const id = n.dataset.n, note = s.note[id];
        n.classList.toggle('on', st.vis.has(id));
        n.classList.toggle('hot', s.hot.includes(id));
        n.classList.toggle('down', st.down.has(id));
        n.classList.toggle('new', fresh.has(id));
        n.style.transitionDelay = n.firstElementChild.style.animationDelay = fresh.has(id) ? [...fresh].indexOf(id) * 70 + 'ms' : '';
        const b = n.lastElementChild;
        b.textContent = note ? bare(note) : '';
        b.className = 'fb' + (note ? ' show' + sign(note) : '');
      });
      const live = new Set(s.go.flat().map((h) => key(h.a, h.b)));
      svg.innerHTML = [...st.links].map(([k, [a, b]]) => {
        const cls = (live.has(k) ? 'on' : '') + (st.down.has(a) || st.down.has(b) ? ' dead' : '');
        return `<path d="${geo(F, a, b, style).d}" class="${cls}" vector-effect="non-scaling-stroke"/>`;
      }).join('');
      qa('.fm').forEach((m) => {
        const n = m.dataset.m, v = st.m[n];
        m.lastElementChild.textContent = v == null ? '—' : bare(v);
        m.className = 'fm' + sign(v) + (n in s.m ? ' changed' : '');
      });
      const nxt = F.steps[cur + 1];
      panel.innerHTML = `<div class="fp-top"><span>Step ${cur + 1} of ${N}</span>${s.tag ? `<span class="ftag ${esc(s.tag)}">${TAG[s.tag] || esc(s.tag)}</span>` : ''}</div>
        <h4>${esc(s.t)}</h4><div class="fp-say">${md(s.s)}</div>${s.k ? `<div class="fp-key"><b>Key idea</b>${mdi(s.k)}</div>` : ''}
        <div class="fp-nav"><button type="button" data-a="prev"${cur ? '' : ' disabled'}>← Back</button><button type="button" data-a="next" class="pri">${nxt ? `Next: ${esc(nxt.t)} →` : '↺ Start again'}</button></div>
        ${opts.compact ? '' : '<small class="fp-keys"><kbd>←</kbd><kbd>→</kbd> step · <kbd>R</kbd> replay · <kbd>Space</kbd> pause</small>'}`;
      qa('.flow-line li').forEach((li, k) => { li.className = k < cur ? 'past' : k === cur ? 'now' : ''; });
      el.style.setProperty('--fp', N > 1 ? cur / (N - 1) : 1);
      const li = line.children[cur];
      line.scrollTo?.({ left: li.offsetLeft - line.clientWidth / 2 + li.clientWidth / 2, behavior: 'smooth' });
      run();
    }

    // Labels appear as each packet arrives; packets loop until the step changes or the user pauses.
    function run() {
      const my = ++token;
      clearTimeout(timer);
      fx.innerHTML = '';
      const s = F.steps[cur], sent = new Set(), hops = [];
      s.go.forEach((g, gi) => g.forEach((h) => {
        const back = sent.has(h.b + '>' + h.a);
        hops.push({ ...h, gi, cls: h.err ? 'err' : back ? 'back' : 'req' });
        sent.add(h.a + '>' + h.b);
      }));
      const motion = !still();
      hops.forEach((h) => {
        if (!h.label) return;
        const [mx, my] = geo(F, h.a, h.b, style).mid, c = document.createElement('span');
        c.className = `fchip ${h.cls} ${h.cls === 'back' ? 'dn' : 'up'}`;
        c.style.cssText = `left:${mx}%;top:${my}%;animation-delay:${motion ? h.gi * (HOPMS + GAP) + HOPMS * 0.55 : 0}ms`;
        c.textContent = h.label;
        fx.append(c);
      });
      const total = s.go.length * (HOPMS + GAP);
      const cycle = () => {
        if (my !== token || !el.isConnected) return;
        if (!playing || !visible) return;
        if (motion) hops.forEach((h) => {
          const g = geo(F, h.a, h.b, style);
          const path = g.pts.map((pt, i) => ({ left: pt[0] + '%', top: pt[1] + '%', offset: g.off[i] }));
          if (g.rev) path.reverse().forEach((k) => { k.offset = 1 - k.offset; });
          [0, 1, 2].forEach((j) => {
            const p = document.createElement('i');
            p.className = `fpk ${h.cls}${j ? ' tail t' + j : ''}`;
            fx.append(p);
            const timing = { duration: HOPMS, delay: h.gi * (HOPMS + GAP) + j * 55, easing: 'ease-in-out', fill: 'both' };
            const an = p.animate(path, timing);
            p.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', offset: 0.15 },
              { opacity: 1, offset: 0.85 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }], timing);
            an.onfinish = () => p.remove();
          });
        });
        const wait = total + (opts.auto ? Math.max(2600, (s.s.length + s.t.length) * 28) : DWELL);
        timer = setTimeout(() => { if (my !== token) return; opts.auto ? show(cur + 1) : cycle(); }, motion ? wait : 4000);
      };
      cycle();
    }

    function setPlaying(on) {
      playing = on;
      el.classList.toggle('paused', !on);
      q('[data-a="pause"]').setAttribute('aria-pressed', String(!on));
      if (on) run(); else { clearTimeout(timer); fx.getAnimations?.({ subtree: true }).forEach((a) => a.pause()); }
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.go) show(+b.dataset.go);
      else if (b.dataset.a === 'prev') show(cur - 1);
      else if (b.dataset.a === 'next') show(cur + 1);
      else if (b.dataset.a === 'replay') { if (!playing) setPlaying(true); else run(); }
      else if (b.dataset.a === 'pause') setPlaying(!playing);
    });
    el.addEventListener('keydown', (e) => {
      if (e.target.closest('button') && (e.key === ' ' || e.key === 'Enter')) return;
      const act = { ArrowRight: () => show(cur + 1 < N ? cur + 1 : cur), ArrowLeft: () => show(cur ? cur - 1 : 0), r: run, R: run, ' ': () => setPlaying(!playing) }[e.key];
      if (!act || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation(); act();
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([en]) => { const was = visible; visible = en.isIntersecting; if (visible && !was) run(); }).observe(el);
    }
    el.flow = { show, get step() { return cur; }, steps: N };
    el.classList.toggle('paused', !playing);
    show(0);
    return el;
  }

  window.Flow = { parse, mount, stateAt };
})();
