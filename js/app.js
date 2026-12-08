(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: settings just won't persist */ } },
  };
  const pad = (n) => String(n).padStart(2, '0');

  // ---------- Course index ----------
  const KIND_LABEL = { concept: 'Lesson', qa: 'Q&A + Quiz', tradeoff: 'Trade-off', case: 'Case study', flaw: 'Find the flaw', lab: 'Lab', crisp: '5-min read', pattern: 'Pattern', lld: 'LLD', revision: 'Revision' };
  const LESSONS = [];
  COURSE.forEach((ch, ci) => {
    ch.lessons = ch.lessons.map(([slug, title, kind], li) => {
      const l = { id: `${ch.slug}/${slug}`, slug, title, kind: kind || ch.kind, ch, ci, li, n: LESSONS.length };
      LESSONS.push(l);
      return l;
    });
  });
  const byId = new Map(LESSONS.map((l) => [l.id, l]));
  const done = new Set(store.get('sd.done', []).filter((id) => byId.has(id)));
  const saveDone = () => { store.set('sd.done', [...done]); paintProgress(); };
  const chDone = (ch) => ch.lessons.filter((l) => done.has(l.id)).length;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const PAL = [0, 1, 2, 3, 5, 6, 4, 7].map((n) => `var(--p${n})`);
  const cc = (i) => PAL[i % PAL.length];
  // Each chapter gets its own look: stage backdrop, connector style, diagram colours and curves.
  const SKINS = ['blueprint', 'nebula', 'radar', 'dots', 'circuit', 'paper'];
  const CURVES = ['step', 'basis', 'linear', 'basis', 'step', 'natural'];
  const skinOf = (ci) => SKINS[ci % SKINS.length];
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const smooth = (fn) => {
    if (!document.startViewTransition || reduceMotion.matches) return fn();
    let done = false;
    const once = () => { if (!done) { done = true; fn(); } };
    document.startViewTransition(once).ready.catch(() => {}); // a quicker click skips the fade; the page still updates
    setTimeout(once, 200); // the fade waits for a painted frame; if the window isn't painting, update anyway
  };
  let curCi = 0;

  // ---------- Display: theme, font, text size ----------
  const root = document.documentElement;
  const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  function paintDisplay() {
    const now = { font: root.dataset.font || 'mono', theme: isDark() ? 'dark' : 'light', text: root.dataset.text || 'm' };
    $$('.seg[data-set] button').forEach((b) => b.setAttribute('aria-pressed', String(now[b.parentElement.dataset.set] === b.dataset.v)));
  }
  function setDisplay(what, v) {
    // Mermaid bakes colours, font and text size into the SVG, so diagrams are drawn again with the new look.
    smooth(() => { root.dataset[what] = v; paintDisplay(); redrawDiagrams(); });
    store.set('sd.' + what, v);
  }
  $('#themeToggle').onclick = () => setDisplay('theme', isDark() ? 'light' : 'dark');
  $('#displayMenu').onclick = (e) => { const b = e.target.closest('.seg button'); if (b) setDisplay(b.parentElement.dataset.set, b.dataset.v); };

  // ---------- Sidebar ----------
  const nav = $('#nav');
  const openChapters = new Set(store.get('sd.open', []));
  function buildNav() {
    let html = '', part = '';
    COURSE.forEach((ch, i) => {
      if (ch.part !== part) { part = ch.part; html += `<div class="nav-part">${esc(part)}</div>`; }
      html += `<div class="nav-ch${openChapters.has(ch.slug) ? ' open' : ''}" data-ch="${ch.slug}" style="--cc:${cc(i)}">
        <button type="button" aria-expanded="${openChapters.has(ch.slug)}"><svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg><span class="ch-icon">${ch.icon}</span><span class="ch-name"><small>${pad(i + 1)}</small>${esc(ch.title)}</span><span class="ch-count" data-count="${ch.slug}"></span></button>
        <div class="nav-ls"><ul>${ch.lessons.map((l) => `<li><a href="#/l/${l.id}" data-id="${l.id}"><span class="dot"></span><span>${esc(l.title)}</span></a></li>`).join('')}</ul></div>
      </div>`;
    });
    nav.innerHTML = `<a class="nav-lab" href="#/lab">🧪 <span>Simulation lab</span><small>${Sim.list().length} live</small></a>` + html;
    $('#sideTotal').textContent = `${LESSONS.length} lessons`;
    nav.onclick = (e) => {
      const b = e.target.closest('.nav-ch > button');
      if (b) toggleChapter(b.parentElement.dataset.ch);
      if (e.target.closest('a')) closeNav();
    };
  }
  function toggleChapter(slug, force) {
    const el = nav.querySelector(`[data-ch="${slug}"]`);
    const open = force ?? !el.classList.contains('open');
    el.classList.toggle('open', open);
    el.firstElementChild.setAttribute('aria-expanded', open);
    open ? openChapters.add(slug) : openChapters.delete(slug);
    store.set('sd.open', [...openChapters]);
  }
  function paintProgress() {
    $('#sideCount').textContent = `${done.size} / ${LESSONS.length}`;
    $('#sideBar').style.width = pct(done.size, LESSONS.length) + '%';
    $$('a[data-id]', nav).forEach((a) => a.firstElementChild.classList.toggle('done', done.has(a.dataset.id)));
    COURSE.forEach((ch) => { nav.querySelector(`[data-count="${ch.slug}"]`).textContent = `${chDone(ch)}/${ch.lessons.length}`; });
  }
  function markActive(id) {
    $$('a.active', nav).forEach((a) => a.classList.remove('active'));
    const a = nav.querySelector(`a[data-id="${CSS.escape(id || '')}"]`);
    if (!a) return;
    a.classList.add('active');
    toggleChapter(a.closest('.nav-ch').dataset.ch, true);
    a.scrollIntoView({ block: 'nearest' });
  }
  const closeNav = () => { document.body.classList.remove('nav-open'); $('#menuToggle').setAttribute('aria-expanded', 'false'); };
  $('#menuToggle').onclick = () => { const o = document.body.classList.toggle('nav-open'); $('#menuToggle').setAttribute('aria-expanded', o); };
  $('#scrim').onclick = closeNav;
  $('#resetProgress').onclick = () => {
    if (!done.size) return;
    const btn = $('#resetProgress');
    if (btn.dataset.armed) { done.clear(); saveDone(); route(); btn.textContent = 'Reset progress'; delete btn.dataset.armed; return; }
    btn.dataset.armed = '1'; btn.textContent = 'Click again to confirm';
    setTimeout(() => { btn.textContent = 'Reset progress'; delete btn.dataset.armed; }, 3000);
  };

  // ---------- Markdown loading ----------
  const cache = new Map();
  function loadMd(id) {
    if (!cache.has(id)) cache.set(id, fetch(`content/${id}.md`).then((r) => (r.ok ? r.text() : null)).catch(() => null));
    return cache.get(id);
  }
  const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const words = (md) => md.replace(/```[\s\S]*?```/g, ' ').split(/\s+/).length;

  // ---------- Diagrams (Mermaid) with a step-through mode ----------
  let mermaidP = null;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v * (1 - t) + hex(b)[i] * t).toString(16).padStart(2, '0')).join('');
  function diagramTheme(ci) {
    const cs = getComputedStyle(root), v = (n) => cs.getPropertyValue(n).trim();
    const c = (k) => v(`--p${[0, 1, 2, 3, 5, 6, 4, 7][(ci + k) % 8]}`);
    const S = v('--surface'), I = v('--ink');
    return {
      darkMode: isDark(), background: S, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: Math.round(14 * (parseFloat(v('--scale')) || 1)) + 'px',
      primaryColor: mix(c(0), S, 0.82), primaryBorderColor: c(0), primaryTextColor: I, mainBkg: mix(c(0), S, 0.82), nodeBorder: c(0),
      secondaryColor: mix(c(1), S, 0.82), secondaryBorderColor: c(1), secondaryTextColor: I,
      tertiaryColor: mix(c(2), S, 0.88), tertiaryBorderColor: c(2), tertiaryTextColor: I,
      lineColor: mix(c(0), I, 0.45), textColor: I, titleColor: I, edgeLabelBackground: S,
      clusterBkg: mix(c(1), S, 0.93), clusterBorder: mix(c(1), S, 0.5),
      actorBkg: mix(c(0), S, 0.8), actorBorder: c(0), actorTextColor: I, actorLineColor: mix(c(0), S, 0.35),
      signalColor: mix(c(0), I, 0.35), signalTextColor: I, labelBoxBkgColor: mix(c(1), S, 0.85), labelBoxBorderColor: c(1), labelTextColor: I, loopTextColor: I,
      noteBkgColor: mix(c(5), S, 0.8), noteBorderColor: c(5), noteTextColor: I, activationBkgColor: mix(c(2), S, 0.7), activationBorderColor: c(2),
    };
  }
  function redrawDiagrams() {
    const prose = $('#prose');
    if (!prose || !$('.diagram[data-src]', prose)) return;
    $$('.diagram[data-src]', prose).forEach((d) => { const pre = document.createElement('pre'), code = document.createElement('code'); code.className = 'language-mermaid'; code.textContent = d.dataset.src; pre.append(code); d.replaceWith(pre); });
    drawDiagrams(prose, curCi);
  }
  async function drawDiagrams(el, ci = 0) {
    const blocks = $$('pre > code.language-mermaid', el);
    if (!blocks.length) return;
    const nodes = blocks.map((c) => { const d = document.createElement('div'); d.className = 'diagram loading'; d.textContent = 'Drawing diagram…'; const src = c.textContent; c.parentElement.replaceWith(d); return [d, src]; });
    try {
      mermaidP ??= import('https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.esm.min.mjs').then((m) => m.default);
      const mermaid = await mermaidP;
      const font = getComputedStyle(document.body).fontFamily;
      mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'base', themeVariables: diagramTheme(ci), fontFamily: font, flowchart: { curve: CURVES[ci % CURVES.length] } });
      for (const [i, [d, src]] of nodes.entries()) {
        d.dataset.src = src;
        PAL.forEach((_, k) => d.style.setProperty(`--d${k + 1}`, cc(ci + k)));
        try { d.innerHTML = (await mermaid.render(`mmd${Date.now()}${i}`, src)).svg; d.classList.remove('loading'); stepper(d); }
        catch { d.textContent = 'This diagram could not be drawn.'; }
      }
    } catch { nodes.forEach(([d, src]) => { d.innerHTML = `<pre>${esc(src)}</pre>`; }); }
  }

  // Sequence diagrams step message by message; flowcharts step edge by edge. Everything later is faded out.
  function stepper(d) {
    const svg = $('svg', d);
    const msgs = $$('.messageText', svg), lines = $$('.messageLine0, .messageLine1', svg);
    let items, all;
    if (msgs.length >= 3 && msgs.length === lines.length) {
      items = msgs.map((t, k) => ({ els: [t, lines[k]], cap: t.textContent.trim() }));
      all = [...msgs, ...lines];
    } else {
      const edges = $$('path.flowchart-link', svg);
      if (edges.length < 3) return;
      const labels = $$('.edgeLabels > .edgeLabel', svg);
      const nodeEls = $$('g.node', svg);
      const node = (name) => nodeEls.find((n) => n.id.startsWith(`flowchart-${name}-`));
      items = edges.map((e, k) => {
        const a = node((e.getAttribute('class').match(/\bLS-(\S+)/) || [])[1]), b = node((e.getAttribute('class').match(/\bLE-(\S+)/) || [])[1]);
        const lab = labels.length === edges.length ? labels[k] : null;
        const name = (n) => (n ? n.textContent.trim() : '?');
        return { els: [e, lab, a, b].filter(Boolean), cap: `${name(a)} → ${name(b)}${lab && lab.textContent.trim() ? ' · ' + lab.textContent.trim() : ''}`, ends: [a, b].filter(Boolean) };
      });
      all = [...edges, ...labels, ...nodeEls];
    }
    let k = -1;
    const bar = document.createElement('div');
    bar.className = 'dg-bar';
    d.append(bar);
    const paint = () => {
      if (k < 0) {
        d.classList.remove('stepping');
        all.forEach((x) => x.classList.remove('st-later', 'st-cur'));
        bar.innerHTML = `<button type="button" data-d="start">▶ Step through <small>${items.length} steps</small></button>`;
        return;
      }
      d.classList.add('stepping');
      const seen = new Set(items.slice(0, k + 1).flatMap((it) => it.els));
      all.forEach((x) => { x.classList.toggle('st-later', !seen.has(x)); x.classList.remove('st-cur'); });
      items[k].els.forEach((x) => x.classList.add('st-cur'));
      bar.innerHTML = `<button type="button" data-d="-1" aria-label="Previous step"${k ? '' : ' disabled'}>‹</button><span class="dg-cap"><b>${k + 1}/${items.length}</b> ${esc(items[k].cap)}</span><button type="button" data-d="1" aria-label="Next step">${k < items.length - 1 ? '›' : '↺'}</button><button type="button" data-d="x" aria-label="Show the whole diagram">✕</button>`;
    };
    d.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      const act = b ? b.dataset.d : (k >= 0 && e.target.closest('svg') ? '1' : null);
      if (!act) return;
      k = act === 'start' ? 0 : act === 'x' ? -1 : act === '1' ? (k + 1) % items.length : Math.max(0, k - 1);
      paint();
    });
    paint();
  }

  function enhance(el, l) {
    // GitHub-style callouts: > [!TIP] Title
    $$('blockquote', el).forEach((bq) => {
      const p = bq.firstElementChild;
      const m = p && p.innerHTML.match(/^\[!(NOTE|TIP|WARNING|INTERVIEW|EXAMPLE|REAL)\]\s*(.*?)(<br>|\n|$)/i);
      if (!m) return;
      const type = m[1].toLowerCase();
      p.innerHTML = p.innerHTML.slice(m[0].length);
      if (!p.textContent.trim()) p.remove();
      const box = document.createElement('div');
      box.className = `callout ${type}`;
      const [ic, label] = { note: ['ℹ️', 'Note'], tip: ['💡', 'Tip'], warning: ['⚠️', 'Watch out'], interview: ['🎯', 'Interview angle'], example: ['🧪', 'Example'], real: ['🌍', 'Real life'] }[type];
      box.innerHTML = `<div class="callout-title"><i aria-hidden="true">${ic}</i>${label}${m[2] ? ' · ' + m[2] : ''}</div>`;
      box.append(...bq.childNodes);
      bq.replaceWith(box);
    });
    // Tables scroll sideways on phones instead of breaking the page.
    $$('table', el).forEach((t) => { const w = document.createElement('div'); w.className = 'table-wrap'; t.replaceWith(w); w.append(t); });
    // Walkthroughs: ```flow {...}
    $$('pre > code.language-flow', el).forEach((c) => {
      try { c.parentElement.replaceWith(Flow.mount(Flow.parse(c.textContent), l ? { skin: skinOf(l.ci), mark: l.ch.icon } : {})); }
      catch (err) { c.parentElement.insertAdjacentHTML('beforebegin', `<p class="missing">Walkthrough error: ${esc(err.message)}</p>`); }
    });
    // Live simulations: ```sim <id>
    $$('pre > code.language-sim', el).forEach((c) => {
      const id = c.textContent.trim();
      if (Sim.has(id)) c.parentElement.replaceWith(Sim.mount(id));
      else c.parentElement.insertAdjacentHTML('beforebegin', `<p class="missing">No simulation called ${esc(id)}</p>`);
    });
    // Quizzes: ```quiz [{ "q", "options", "answer", "why" }]
    $$('pre > code.language-quiz', el).forEach((c) => {
      let qs; try { qs = JSON.parse(c.textContent); } catch { return; }
      const box = document.createElement('div');
      box.className = 'quiz';
      let right = 0, answered = 0;
      box.innerHTML = `<div class="quiz-head"><b>Quick quiz</b><span class="quiz-score">${qs.length} questions</span></div>` + qs.map((q, i) => `
        <div class="qz" data-i="${i}"><p class="q">${i + 1}. ${marked.parseInline(q.q)}</p>
        <div class="opts">${q.options.map((o, j) => `<button type="button" class="opt" data-j="${j}"><i>${'ABCDEFG'[j]}</i>${marked.parseInline(o)}</button>`).join('')}</div></div>`).join('');
      box.onclick = (e) => {
        const b = e.target.closest('button.opt'); if (!b) return;
        const qz = b.closest('.qz'), q = qs[qz.dataset.i], j = +b.dataset.j;
        $$('button', qz).forEach((x) => { x.disabled = true; if (+x.dataset.j === q.answer) x.classList.add('right'); });
        if (j !== q.answer) b.classList.add('wrong'); else right++;
        answered++;
        if (q.why) qz.insertAdjacentHTML('beforeend', `<p class="why">${marked.parseInline(q.why)}</p>`);
        $('.quiz-score', box).textContent = `${right} / ${answered} correct${answered === qs.length ? ' · done' : ''}`;
      };
      c.parentElement.replaceWith(box);
    });
    // Flashcards: ```cards [["front", "back"], ...]
    $$('pre > code.language-cards', el).forEach((c) => {
      let cs; try { cs = JSON.parse(c.textContent); } catch { return; }
      const deck = document.createElement('div');
      deck.className = 'cards-deck';
      deck.innerHTML = cs.map(([f, b]) => `<button type="button" class="flash" aria-label="Flashcard: ${esc(f)}"><div class="flash-inner"><div class="flash-face flash-front">${marked.parseInline(f)}</div><div class="flash-face flash-back">${marked.parseInline(b)}</div></div></button>`).join('');
      deck.onclick = (e) => { const f = e.target.closest('.flash'); if (f) f.classList.toggle('flipped'); };
      c.parentElement.replaceWith(deck);
    });
    // Copy buttons
    $$('pre', el).forEach((pre) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'copy-btn'; b.textContent = 'Copy';
      b.onclick = () => navigator.clipboard?.writeText(pre.querySelector('code')?.textContent || '').then(() => { b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1200); });
      pre.append(b);
    });
    // Heading anchors
    $$('h2, h3', el).forEach((h) => { h.id = slugify(h.textContent); });
    $$(':scope > h2', el).forEach((h, k) => h.style.setProperty('--sc', cc(k)));
    // Terms: each h3 plus its content becomes a coloured card, so every term stands out.
    $$(':scope > h3', el).forEach((h, k) => {
      const card = document.createElement('section');
      card.className = 'term';
      card.style.setProperty('--tc', cc(k + 1));
      h.before(card);
      let n = h;
      while (n && !(n !== h && /^(H2|H3|HR)$/.test(n.tagName))) { const nx = n.nextElementSibling; card.append(n); n = nx; }
    });
  }

  // ---------- Views ----------
  const view = $('#view');
  const icon = { arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>', check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>' };

  function home() {
    const last = byId.get(store.get('sd.last', ''));
    const next = last || LESSONS.find((l) => !done.has(l.id)) || LESSONS[0];
    let html = `<section class="hero">
      <div class="hero-copy">
        <span class="eyebrow">✦ ${LESSONS.length} lessons · ${COURSE.length} chapters · free</span>
        <h1>System design you can <span>watch happen</span>.</h1>
        <p>Don't just read about load balancers and caches: push traffic at them, crash a server and watch what happens. Every lesson is in plain language, with step-by-step walkthroughs, real-life examples, interview angles and a quiz.</p>
        <div class="hero-actions">
          <a class="btn primary" href="#/l/${next.id}">${last ? 'Continue: ' + esc(next.title) : done.size ? 'Pick up where you left off' : 'Start the course'} ${icon.arrow}</a>
          <a class="btn" href="#/c/17-revision">Interview tomorrow? Revise</a>
        </div>
        <div class="stats">
          <div class="stat"><b>${LESSONS.length}</b><small>lessons</small></div>
          <div class="stat"><b>${LESSONS.filter((l) => ['case', 'crisp', 'lld'].includes(l.kind)).length}</b><small>case studies</small></div>
          <div class="stat"><b>${pct(done.size, LESSONS.length)}%</b><small>your progress</small></div>
        </div>
      </div>
      <div class="hero-demo" id="heroDemo"></div>
    </section>
    <a class="lab-banner" href="#/lab"><i>🧪</i><span><b>The simulation lab: ${Sim.list().length} systems you can break</b><small>Load balancing, caching, rate limiting, queues, circuit breakers and consistent hashing, running live with real numbers.</small></span><span>Open the lab →</span></a>
    <div class="features">${[['🧪', 'Live simulations', 'Change the traffic, crash a server, flush the cache, and watch the numbers react.', 0], ['▶', 'Step-by-step walkthroughs', 'Press Next and watch each request move through the system.', 2], ['🌍', 'Real-life examples', 'Swiggy, UPI, IRCTC, Netflix, WhatsApp: ideas you already use.', 1], ['🎯', 'Interview ready', 'What to say, the traps, and a quiz at the end of each chapter.', 4]]
      .map(([i, b, t, c]) => `<div class="feature" style="--cc:${cc(c)}"><i>${i}</i><div><b>${b}</b><small>${t}</small></div></div>`).join('')}</div>`;
    let part = '';
    COURSE.forEach((ch, i) => {
      if (ch.part !== part) {
        if (part) html += '</div>';
        part = ch.part;
        const chs = COURSE.filter((c) => c.part === part);
        html += `<div class="part-head"><h2>${esc(part)}</h2><span>${chs.reduce((n, c) => n + c.lessons.length, 0)} lessons</span></div><div class="cards">`;
      }
      const d = chDone(ch), p = pct(d, ch.lessons.length);
      html += `<a class="card" href="#/c/${ch.slug}" style="--cc:${cc(i)}">
        <div class="card-top"><span class="ch-icon">${ch.icon}</span><span class="num">${pad(i + 1)}</span><span class="card-count">${ch.lessons.length} lessons</span></div>
        <h3>${esc(ch.title)}</h3><p>${esc(ch.blurb)}</p>
        <div class="card-foot"><div class="bar"><i style="width:${p}%"></i></div><span>${p ? p + '%' : 'Start'}</span></div></a>`;
    });
    view.innerHTML = html + '</div>';
    $('#heroDemo').append(Sim.mount('load-balancing', { compact: true }));
    $('#heroDemo').insertAdjacentHTML('beforeend', '<a class="sim-more" href="#/lab/load-balancing">Try it: spike the traffic or crash a server. The full load-balancing lab →</a>');
    document.title = 'SystemDesignBeforeMinutes — System Design, Explained';
    markActive(null);
  }

  // The simulation lab: #/lab lists every simulation, #/lab/<id> runs one full size.
  function lab(id) {
    const sims = Sim.list();
    const one = sims.find((x) => x.id === id);
    const card = (x, i) => `<a class="lab-card" href="#/lab/${x.id}" style="--cc:${cc(i)}"><small>${esc(x.area)}</small><b>${esc(x.title)}</b><p>${esc(x.blurb)}</p></a>`;
    if (!one) {
      view.innerHTML = `<div class="crumbs"><a href="#/">Home</a><span>/</span><span>Simulation lab</span></div>
        <header class="lab-head"><span class="tag">🧪 ${sims.length} live simulations</span><h1>Break it and watch</h1>
        <p>Each one is a small working system. Push the traffic, crash a server, flush the cache or flip a setting, and see what happens next. The numbers are simplified models, tuned so the behaviour is easy to see.</p></header>
        <div class="lab-grid">${sims.map(card).join('')}</div>`;
      document.title = 'Simulation lab — SystemDesignBeforeMinutes';
    } else {
      const l = byId.get(one.lesson), i = sims.indexOf(one);
      view.innerHTML = `<div class="crumbs"><a href="#/">Home</a><span>/</span><a href="#/lab">Simulation lab</a><span>/</span><span>${esc(one.area)}</span></div>
        <div id="labSim"></div>
        ${l ? `<p>Want the full explanation? Read the lesson: <a href="#/l/${l.id}">${esc(l.title)}</a>.</p>` : ''}
        <nav class="pager">${i > 0 ? `<a class="prev" href="#/lab/${sims[i - 1].id}"><small>← Previous</small><b>${esc(sims[i - 1].title)}</b></a>` : ''}${i < sims.length - 1 ? `<a class="next" href="#/lab/${sims[i + 1].id}"><small>Next →</small><b>${esc(sims[i + 1].title)}</b></a>` : ''}</nav>`;
      $('#labSim').append(Sim.mount(one.id));
      document.title = `${one.title} — Simulation lab`;
    }
    markActive(null);
  }

  function chapter(slug) {
    const ch = COURSE.find((c) => c.slug === slug);
    if (!ch) return home();
    const i = COURSE.indexOf(ch), d = chDone(ch);
    const next = ch.lessons.find((l) => !done.has(l.id)) || ch.lessons[0];
    view.innerHTML = `<div class="crumbs"><a href="#/">Home</a><span>/</span><span>${esc(ch.part)}</span></div>
      <section class="ch-hero" style="--cc:${cc(i)}" data-icon="${ch.icon}"><span class="tag">Chapter ${pad(i + 1)} · ${ch.lessons.length} lessons</span><h1><span class="ic">${ch.icon}</span> ${esc(ch.title)}</h1><p>${esc(ch.blurb)}</p>
      <div class="ch-prog"><div class="bar"><i style="width:${pct(d, ch.lessons.length)}%"></i></div><span>${d} of ${ch.lessons.length} done</span></div>
      <a class="btn primary" href="#/l/${next.id}">${d ? 'Continue' : 'Start chapter'} ${icon.arrow}</a></section>
      <ol class="lesson-list" style="--cc:${cc(i)}">${ch.lessons.map((l, k) => `<li><a href="#/l/${l.id}"><span class="dot${done.has(l.id) ? ' done' : ''}"></span><span class="idx">${pad(k + 1)}</span><span class="t">${esc(l.title)}</span><span class="tag ${l.kind}">${KIND_LABEL[l.kind]}</span></a></li>`).join('')}</ol>`;
    document.title = `${ch.title} — SystemDesignBeforeMinutes`;
    markActive(null);
    toggleChapter(slug, true);
  }

  let tocObserver;
  async function lesson(id) {
    const l = byId.get(id);
    if (!l) return home();
    store.set('sd.last', id);
    const prev = LESSONS[l.n - 1], next = LESSONS[l.n + 1];
    document.title = `${l.title} — SystemDesignBeforeMinutes`;
    markActive(id);
    curCi = l.ci;
    view.innerHTML = `<div class="lesson" data-skin="${skinOf(l.ci)}" style="--cc:${cc(l.ci)}">
      <header class="lesson-head" data-icon="${l.ch.icon}"><div class="crumbs"><a href="#/c/${l.ch.slug}">${pad(l.ci + 1)}. ${esc(l.ch.title)}</a><span>/</span><span>Lesson ${l.li + 1} of ${l.ch.lessons.length}</span></div><h1>${esc(l.title)}</h1><div class="meta" id="meta"><span class="tag ${l.kind}">${KIND_LABEL[l.kind]}</span></div></header>
      <div id="heroFlow"></div>
      <div class="lesson-wrap"><article>
      <div class="prose" id="prose"><div class="skeleton" style="width:90%"></div><div class="skeleton"></div><div class="skeleton" style="width:70%"></div></div>
      <div class="complete-box"><p>${done.has(id) ? 'You have finished this lesson.' : 'Finished reading? Mark it to track your progress.'}</p>
        <button type="button" class="btn ${done.has(id) ? 'done' : 'primary'}" id="markDone">${done.has(id) ? icon.check + ' Completed' : 'Mark as complete'}</button></div>
      <nav class="pager">${prev ? `<a class="prev" href="#/l/${prev.id}"><small>← Previous</small><b>${esc(prev.title)}</b></a>` : ''}${next ? `<a class="next" href="#/l/${next.id}"><small>Next →</small><b>${esc(next.title)}</b></a>` : ''}</nav>
    </article><aside class="toc" id="toc"></aside></div></div>`;
    $('#markDone').onclick = () => {
      done.has(id) ? done.delete(id) : done.add(id);
      saveDone();
      const b = $('#markDone'), on = done.has(id);
      b.className = `btn ${on ? 'done' : 'primary'}`;
      b.innerHTML = on ? icon.check + ' Completed' : 'Mark as complete';
      b.previousElementSibling.textContent = on ? 'You have finished this lesson.' : 'Finished reading? Mark it to track your progress.';
      if (on && next) setTimeout(() => { if (location.hash === `#/l/${id}`) location.hash = `#/l/${next.id}`; }, 450);
    };

    const md = await loadMd(id);
    if (location.hash !== `#/l/${id}`) return; // navigated away while loading
    const prose = $('#prose');
    if (md == null) {
      prose.innerHTML = `<div class="missing"><p><b>This lesson is still being written.</b></p><p>Every chapter is added as it is finished. Try the next lesson or come back soon.</p></div>`;
      return;
    }
    prose.innerHTML = marked.parse(md);
    enhance(prose, l);
    // The first walkthrough is the lesson's centrepiece: lift it above the text, full width.
    const flow = $('.flow', prose);
    if (flow) $('#heroFlow').append(flow);
    $('#meta').insertAdjacentHTML('beforeend', `<span>⏱ ${Math.max(1, Math.round(words(md) / 220))} min read</span>${flow ? `<span>▶ ${flow.flow.steps}-step walkthrough</span>` : ''}${$('.diagram', prose) ? `<span>🔀 ${$$('.diagram', prose).length} diagram${$$('.diagram', prose).length > 1 ? 's' : ''}</span>` : ''}`);
    const hs = $$('h2', prose);
    const toc = $('#toc');
    if (hs.length > 1) {
      toc.innerHTML = '<b>In this lesson</b>' + hs.map((h, k) => `<a href="#${h.id}" data-to="${h.id}"><i>${pad(k + 1)}</i><span>${esc(h.textContent)}</span></a>`).join('');
      toc.onclick = (e) => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); document.getElementById(a.dataset.to).scrollIntoView({ behavior: 'smooth' }); };
      tocObserver?.disconnect();
      const links = $$('a', toc);
      tocObserver = new IntersectionObserver((es) => es.forEach((en) => {
        if (!en.isIntersecting) return;
        const at = links.findIndex((a) => a.dataset.to === en.target.id);
        links.forEach((a, k) => { a.classList.toggle('on', k === at); if (k < at) a.classList.add('seen'); });
      }), { rootMargin: '-80px 0px -70% 0px' });
      hs.forEach((h) => tocObserver.observe(h));
    }
    drawDiagrams(prose, l.ci);
  }

  function route() {
    const h = location.hash.slice(1) || '/';
    const [, type, ...rest] = h.split('/');
    smooth(() => {
      window.scrollTo(0, 0);
      if (type === 'l') lesson(rest.join('/')); // not awaited: the fade covers the page frame, then the text rises in
      else if (type === 'c') chapter(rest[0]);
      else if (type === 'lab') lab(rest[0]);
      else home();
    });
  }
  addEventListener('hashchange', route);

  // ---------- Reading progress ----------
  addEventListener('scroll', () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    $('#readProgress').style.width = (max > 0 ? (scrollY / max) * 100 : 0) + '%';
  }, { passive: true });

  // ---------- Search palette ----------
  const palette = $('#palette'), input = $('#search'), results = $('#searchResults');
  let index = null, sel = -1;
  const plain = (md) => md.replace(/\]\([^)]*\)/g, ']').replace(/```(quiz|cards|flow|mermaid|sim)[\s\S]*?```/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[#>*_`|\[\]()!-]+/g, ' ').replace(/\s+/g, ' ');
  function buildIndex() {
    index ??= Promise.all(LESSONS.map(async (l) => {
      const md = (await loadMd(l.id)) || '';
      const text = plain(md);
      return { l, text, low: text.toLowerCase(), title: l.title.toLowerCase(), chapter: l.ch.title.toLowerCase() };
    }));
    return index;
  }
  function highlight(s, terms) {
    let out = esc(s);
    terms.forEach((t) => { out = out.replace(new RegExp(`(${esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<mark>$1</mark>'); });
    return out;
  }
  function suggestions() {
    const last = byId.get(store.get('sd.last', ''));
    results.innerHTML = `<div class="sr-group">Jump to</div>` + (last ? `<a class="sr-item" role="option" href="#/l/${last.id}"><b>↩ Continue: ${esc(last.title)}</b><small>${pad(last.ci + 1)}. ${esc(last.ch.title)}</small></a>` : '')
      + COURSE.map((ch, i) => `<a class="sr-item ch" role="option" href="#/c/${ch.slug}" style="--cc:${cc(i)}"><b><span class="ch-icon">${ch.icon}</span>${esc(ch.title)}</b><small>Chapter ${pad(i + 1)} · ${ch.lessons.length} lessons</small></a>`).join('');
    sel = -1;
  }
  async function search() {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) return suggestions();
    if (!index) results.innerHTML = '<div class="sr-empty">Building the search index…</div>';
    const docs = await buildIndex();
    if (input.value.trim().toLowerCase() !== q) return;
    const terms = q.split(/\s+/).filter(Boolean);
    const hits = docs.map((d) => {
      let score = 0;
      for (const t of terms) {
        const inTitle = d.title.includes(t), inCh = d.chapter.includes(t), inText = d.low.includes(t);
        if (!inTitle && !inCh && !inText) return null;
        score += (inTitle ? 10 : 0) + (inCh ? 3 : 0) + (inText ? 1 : 0);
      }
      return { d, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 14);
    sel = -1;
    results.innerHTML = hits.length ? `<div class="sr-group">${hits.length === 14 ? 'Top matches' : hits.length + ' match' + (hits.length > 1 ? 'es' : '')}</div>` + hits.map(({ d }) => {
      const at = d.low.indexOf(terms[0]);
      const snip = at >= 0 ? (at > 60 ? '…' : '') + d.text.slice(Math.max(0, at - 60), at + 120) + '…' : '';
      return `<a class="sr-item" role="option" href="#/l/${d.l.id}"><b>${highlight(d.l.title, terms)}</b><small>${pad(d.l.ci + 1)}. ${esc(d.l.ch.title)} · ${KIND_LABEL[d.l.kind]}</small>${snip ? `<p>${highlight(snip, terms)}</p>` : ''}</a>`;
    }).join('') : `<div class="sr-empty">No lesson mentions “${esc(q)}”.</div>`;
  }
  function openSearch() {
    if (palette.open) return input.select();
    palette.showModal();
    input.value = '';
    suggestions();
    input.focus();
    buildIndex();
  }
  const closeSearch = () => palette.open && palette.close();
  $('#searchOpen').onclick = openSearch;
  let t;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(search, 120); });
  input.addEventListener('keydown', (e) => {
    const items = $$('.sr-item', results);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((it, i) => it.setAttribute('aria-selected', i === sel));
      items[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const it = items[Math.max(0, sel)];
      if (it) { e.preventDefault(); location.hash = it.getAttribute('href'); closeSearch(); }
    }
  });
  results.addEventListener('click', (e) => { if (e.target.closest('.sr-item')) closeSearch(); });
  palette.addEventListener('click', (e) => { if (e.target === palette) closeSearch(); }); // click on the backdrop

  // ---------- Keyboard ----------
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); openSearch(); return; }
    if (typing || e.altKey || e.ctrlKey || e.metaKey || palette.open) return;
    const m = location.hash.match(/^#\/l\/(.+)$/);
    const l = m && byId.get(m[1]);
    if (!l) return;
    const go = (d) => { const to = LESSONS[l.n + d]; if (to) location.hash = `#/l/${to.id}`; };
    const hero = $('#heroFlow .flow');
    if (e.key === ']') go(1);
    else if (e.key === '[') go(-1);
    else if (hero && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.shiftKey) {
      const f = hero.flow, d = e.key === 'ArrowRight' ? 1 : -1;
      if (f.step + d >= 0 && f.step + d < f.steps) { e.preventDefault(); f.show(f.step + d); }
    } else if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
  });

  buildNav();
  paintProgress();
  paintDisplay();
  route();
})();
