/* Live simulations: systems you can push, break and watch recover.
 *
 * Each simulation is a small model that runs in time. Every frame it moves the clock on,
 * updates its numbers (queues, hit rates, latencies) and emits requests, which the engine
 * draws as dots travelling between boxes. Sliders, switches and buttons change the model
 * while it runs. The numbers are simplified, tuned so the behaviour is easy to see, not to
 * match any particular product.
 *
 * Sim.mount(id, { compact }) returns an element. Sim.list() gives [{ id, title, area, blurb }].
 */
(function () {
  const SIMS = {};
  const define = (id, d) => { SIMS[id] = Object.assign({ id }, d); };
  const ema = (o, k, v, dt, tau = 1) => { o[k] = o[k] == null ? v : o[k] + (v - o[k]) * Math.min(1, dt / tau); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ms = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');
  const per = (v) => (v < 10 && v > 0 ? v.toFixed(1) : Math.round(v)) + '/s';
  const pc = (v) => Math.round(v * 100) + '%';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------------------------------------------------------------- Load balancing
  const CAPS = [60, 60, 60, 30];
  define('load-balancing', {
    title: 'A load balancer in front of four servers',
    area: 'Scaling',
    blurb: 'Round robin vs least connections, health checks, crashes and traffic spikes.',
    lesson: '02-scalability/load-balancing',
    intro: 'Requests arrive at one address, and the load balancer spreads them over four web servers. <b>web-4 is an older machine</b> that handles half as much as the others.',
    nodes: {
      users: { x: 0, y: 50, label: '👥 Users' },
      lb: { x: 36, y: 50, label: '⚖️ Load balancer' },
      w0: { x: 100, y: 12, label: '🖥️ web-1' },
      w1: { x: 100, y: 37, label: '🖥️ web-2' },
      w2: { x: 100, y: 63, label: '🖥️ web-3' },
      w3: { x: 100, y: 88, label: '🐢 web-4' },
    },
    edges: [['users', 'lb'], ['lb', 'w0'], ['lb', 'w1'], ['lb', 'w2'], ['lb', 'w3']],
    legend: { ok: 'served quickly', warn: 'waiting in a queue', fail: 'failed' },
    controls: [
      { key: 'rate', type: 'range', label: 'Traffic', min: 20, max: 400, step: 10, def: 120, unit: 'req/s' },
      { key: 'algo', type: 'seg', label: 'How it picks a server', def: 'rr', options: [['rr', 'Round robin'], ['least', 'Least connections'], ['random', 'Random']] },
      { key: 'hc', type: 'toggle', label: 'Health checks', def: true, help: 'Stop sending to a server that stops answering.' },
    ],
    actions: [
      { id: 'spike', label: '⚡ Traffic spike', run: (s) => { s.spike = 8; } },
      { id: 'crash', label: '💥 Crash a server', run: (s) => { const i = s.down.indexOf(false); if (i >= 0) s.down[i] = true; } },
      { id: 'heal', label: '🔧 Restart all', run: (s) => { s.down = s.down.map(() => false); } },
    ],
    init: () => ({ q: [0, 0, 0, 0], down: [false, false, false, false], spike: 0, inr: [0, 0, 0, 0], lat: [20, 20, 20, 20], m: {} }),
    tick(s, p, dt, emit) {
      const rate = p.rate * (s.spike > 0 ? 3 : 1);
      s.spike = Math.max(0, s.spike - dt);
      const all = [0, 1, 2, 3];
      const pool = p.hc ? all.filter((i) => !s.down[i]) : all;
      const n = rate * dt;
      let w = all.map((i) => (pool.includes(i) ? 1 : 0));
      if (p.algo === 'least') w = w.map((x, i) => x * CAPS[i] / (1 + s.q[i])); // fewer in flight wins, so fast servers get more
      const sum = w.reduce((a, b) => a + b, 0);
      let served = 0, failed = sum ? 0 : n, latSum = 0, p95 = 0;
      all.forEach((i) => {
        const share = sum ? w[i] / sum : 0;
        const inn = n * share;
        ema(s.inr, i, inn / dt, dt, 0.6);
        if (!inn) { s.q[i] = Math.max(0, s.q[i] - CAPS[i] * dt); return; }
        if (s.down[i]) { failed += inn; emit(['users', 'lb', 'w' + i], 'fail', inn); return; }
        s.q[i] += inn;
        const out = Math.min(s.q[i], CAPS[i] * dt);
        s.q[i] -= out;
        const over = s.q[i] - CAPS[i] * 2; // more than two seconds of work queued: those time out
        if (over > 0) { failed += over; s.q[i] -= over; }
        s.lat[i] = 20 + (s.q[i] / CAPS[i]) * 1000;
        served += out; latSum += out * s.lat[i];
        if (share > 0.05) p95 = Math.max(p95, s.lat[i]);
        emit(['users', 'lb', 'w' + i], over > 0 ? 'fail' : s.lat[i] > 150 ? 'warn' : 'ok', inn);
      });
      ema(s.m, 'served', served / dt, dt); ema(s.m, 'failed', failed / dt, dt);
      ema(s.m, 'avg', served ? latSum / served : 0, dt); ema(s.m, 'p95', p95, dt);
      s.rate = rate;
    },
    sub(s, k, p) {
      if (k === 'users') return `${Math.round(s.rate || p.rate)} req/s${s.spike > 0 ? ' · spike!' : ''}`;
      if (k === 'lb') return { rr: 'round robin', least: 'least busy first', random: 'random' }[p.algo] + (p.hc ? '' : ' · no checks');
      const i = +k[1];
      return s.down[i] ? 'DOWN' : `${pc(clamp(s.inr[i] / CAPS[i], 0, 9))} busy · ${CAPS[i]}/s max`;
    },
    load: (s, k) => (k[0] === 'w' ? clamp(s.inr[+k[1]] / CAPS[+k[1]], 0, 1) : null),
    status: (s, k) => (k[0] === 'w' ? (s.down[+k[1]] ? 'down' : s.inr[+k[1]] > CAPS[+k[1]] ? 'hot' : '') : ''),
    metrics: [
      { key: 'served', label: 'Served', fmt: per },
      { key: 'failed', label: 'Failed', fmt: per, bad: (v) => v > 0.5 },
      { key: 'avg', label: 'Average response', fmt: ms, bad: (v) => v > 300 },
      { key: 'p95', label: 'Slowest 5% (p95)', fmt: ms, bad: (v) => v > 500 },
    ],
    chart: { unit: 'ms', series: [['avg', 'Average', '--good'], ['p95', 'p95', '--warm']] },
    tries: [
      { text: 'Crash a server with health checks <b>on</b>. The other three take its share and nothing fails, though they get busier.', set: { hc: true, rate: 120, algo: 'least' }, act: 'crash' },
      { text: 'Now turn health checks <b>off</b> and crash a server. About a quarter of requests fail, because the balancer keeps sending them to a dead machine.', set: { hc: false, rate: 120 }, act: 'crash' },
      { text: 'At <b>200 req/s with round robin</b>, web-4 gets the same share as the fast servers, falls behind and drags the p95 up. Switch to least connections and watch it recover.', set: { rate: 200, algo: 'rr', hc: true }, act: 'heal' },
      { text: 'Press <b>Traffic spike</b> at 150 req/s. Three times the traffic for eight seconds is more than all four servers can handle, so queues build and the slow requests start timing out.', set: { rate: 150, algo: 'least', hc: true }, act: 'spike' },
    ],
    short: {
      what: 'One address in front of many servers. The balancer picks a server for each request and stops using servers that fail their health check.',
      why: 'Lets you add capacity by adding machines, and keeps the site up when one of them dies.',
      trade: 'Round robin is simple but ignores how busy or how fast each server is. Least connections adapts, but needs the balancer to track every open request.',
      say: '"An L7 load balancer with health checks and least-connections routing. Servers are stateless, so any of them can take any request, and autoscaling adds more when CPU stays high."',
    },
  });

  // ---------------------------------------------------------------- Caching
  const hitCache = {};
  function steadyHit(rate, ttl, items, hot) {
    const key = [rate, ttl, items, hot].join();
    if (hitCache[key] != null) return hitCache[key];
    // Each item is requested at rate λ. With cache-aside and a TTL of T, an item is a hit
    // unless it is the first request since the copy expired, so its hit ratio is λT / (1 + λT).
    let norm = 0;
    for (let i = 1; i <= items; i++) norm += hot ? 1 / i : 1;
    let h = 0;
    for (let i = 1; i <= items; i++) {
      const w = (hot ? 1 / i : 1) / norm, l = rate * w * ttl;
      h += w * (l / (1 + l));
    }
    return (hitCache[key] = h);
  }
  define('caching', {
    title: 'A cache in front of a database',
    area: 'Caching',
    blurb: 'Cache-aside with a TTL: hit rate, cold starts, and what the database sees.',
    lesson: '04-caching/read-write-strategies',
    intro: 'The API checks the cache first. On a miss it reads the database, then keeps the answer in the cache for a while (the <b>TTL</b>). The database can answer a limited number of queries per second.',
    nodes: {
      clients: { x: 0, y: 50, label: '👥 Clients' },
      api: { x: 44, y: 50, label: '🖥️ API server' },
      cache: { x: 100, y: 18, label: '⚡ Cache' },
      db: { x: 100, y: 82, label: '🗄️ Database' },
    },
    edges: [['clients', 'api'], ['api', 'cache'], ['api', 'db']],
    legend: { ok: 'answered from cache', warn: 'went to the database', fail: 'timed out' },
    controls: [
      { key: 'rate', type: 'range', label: 'Traffic', min: 20, max: 600, step: 10, def: 150, unit: 'req/s' },
      { key: 'on', type: 'toggle', label: 'Cache', def: true },
      { key: 'ttl', type: 'range', label: 'How long answers stay cached (TTL)', min: 1, max: 120, step: 1, def: 10, unit: 's' },
      { key: 'items', type: 'seg', label: 'Different items people ask for', def: 1000, options: [[100, '100'], [1000, '1k'], [10000, '10k'], [100000, '100k']] },
      { key: 'hot', type: 'seg', label: 'What people ask for', def: true, options: [[true, 'A few popular items'], [false, 'Everything equally']] },
      { key: 'dbcap', type: 'range', label: 'Database capacity', min: 50, max: 500, step: 10, def: 150, unit: 'queries/s' },
    ],
    actions: [
      { id: 'flush', label: '🧹 Flush the cache', run: (s) => { s.warm = 0; } },
    ],
    init: () => ({ warm: 1, dq: 0, m: {} }),
    tick(s, p, dt, emit) {
      s.warm += (1 - s.warm) * Math.min(1, dt / 2.5);
      const hit = p.on ? steadyHit(p.rate, p.ttl, p.items, p.hot) * s.warm : 0;
      const miss = p.rate * (1 - hit);
      s.dq = Math.max(0, s.dq + (miss - p.dbcap) * dt);
      let lost = 0;
      if (s.dq > p.dbcap) { lost = s.dq - p.dbcap; s.dq = p.dbcap; } // waited more than a second: give up
      const wait = (s.dq / p.dbcap) * 1000, missLat = 18 + wait;
      ema(s.m, 'hit', hit, dt, 0.5);
      ema(s.m, 'avg', 2 + hit * 1 + (1 - hit) * missLat, dt, 0.5);
      ema(s.m, 'p95', 1 - hit > 0.05 ? missLat + 2 : 3, dt, 0.5);
      ema(s.m, 'db', miss / p.dbcap, dt, 0.5);
      ema(s.m, 'lost', lost / dt, dt);
      s.missr = miss;
      emit(['clients', 'api', 'cache'], 'ok', p.rate * hit * dt);
      emit(['clients', 'api', 'db'], wait > 400 ? 'fail' : 'warn', miss * dt);
    },
    sub(s, k, p) {
      if (k === 'clients') return `${p.rate} req/s`;
      if (k === 'api') return 'cache-aside';
      if (k === 'cache') return p.on ? `${pc(s.m.hit || 0)} hits${s.warm < 0.9 ? ' · warming up' : ''}` : 'switched off';
      return `${Math.round(Math.min(s.missr || 0, p.dbcap))} of ${p.dbcap} queries/s`;
    },
    load: (s, k, p) => (k === 'db' ? clamp((s.missr || 0) / p.dbcap, 0, 1) : k === 'cache' ? (p.on ? s.m.hit || 0 : 0) : null),
    status: (s, k, p) => (k === 'db' && (s.missr || 0) > p.dbcap ? 'hot' : k === 'cache' && !p.on ? 'down' : ''),
    metrics: [
      { key: 'hit', label: 'Cache hit rate', fmt: pc },
      { key: 'avg', label: 'Average response', fmt: ms, bad: (v) => v > 200 },
      { key: 'p95', label: 'Slowest 5% (p95)', fmt: ms, bad: (v) => v > 500 },
      { key: 'db', label: 'Database load', fmt: pc, bad: (v) => v > 1 },
      { key: 'lost', label: 'Timeouts', fmt: per, bad: (v) => v > 0.5 },
    ],
    chart: { unit: 'ms', series: [['avg', 'Average', '--good'], ['p95', 'p95', '--warm']] },
    tries: [
      { text: 'At <b>400 req/s</b>, switch the cache off. Every request now reaches the database, which can only do 150 a second, so the queue grows and requests time out.', set: { rate: 400, on: false, hot: true, items: 1000 } },
      { text: '<b>Flush the cache</b> under heavy load. For a few seconds every request misses at once. This is a cold start, and when one popular key expires it is called a stampede.', set: { rate: 400, on: true, hot: true, items: 1000 }, act: 'flush' },
      { text: 'Spread requests <b>evenly over 100k items</b>. Each item is asked for so rarely that its cached copy expires before anyone asks again, and the hit rate collapses.', set: { rate: 300, on: true, items: 100000, hot: false } },
      { text: 'Raise the <b>TTL to 120 s</b>. More hits, less database load, but a changed price could now be shown wrong for up to two minutes. That is the trade-off.', set: { ttl: 120, on: true } },
    ],
    short: {
      what: 'Cache-aside: read the cache first; on a miss, read the database and store the answer with a time to live.',
      why: 'Memory answers in about a millisecond, and every hit is a query the database never has to run.',
      trade: 'Cached data can be out of date until it expires. When a popular key expires, many requests can rebuild it at once (a stampede).',
      say: '"Cache-aside in Redis with a TTL, plus request coalescing and a little random jitter on TTLs, so a popular key expiring never floods the database."',
    },
  });

  // ---------------------------------------------------------------- Rate limiting
  define('rate-limiting', {
    title: 'Rate limiting: who gets a 429',
    area: 'Reliability',
    blurb: 'Token bucket, fixed window and sliding window, against steady, bursty and edge traffic.',
    lesson: '08-distributed/rate-limiting',
    intro: 'Every request passes a rate limiter. Over the limit, it answers <b>429 Too Many Requests</b> instead of passing the request on. The three algorithms disagree about bursts.',
    nodes: {
      client: { x: 0, y: 40, label: '📱 One client' },
      lim: { x: 48, y: 40, label: '🚦 Rate limiter' },
      api: { x: 100, y: 18, label: '🖥️ API' },
      x: { x: 100, y: 82, label: '⛔ 429 reply' },
    },
    edges: [['client', 'lim'], ['lim', 'api'], ['lim', 'x']],
    legend: { ok: 'allowed', fail: 'rejected with 429' },
    controls: [
      { key: 'algo', type: 'seg', label: 'Algorithm', def: 'token', options: [['token', 'Token bucket'], ['fixed', 'Fixed window'], ['sliding', 'Sliding window']] },
      { key: 'limit', type: 'range', label: 'Limit', min: 5, max: 30, step: 1, def: 10, unit: 'req/s' },
      { key: 'burst', type: 'range', label: 'Bucket size (how big a burst is allowed)', min: 1, max: 40, step: 1, def: 10, unit: 'tokens', when: (p) => p.algo === 'token' },
      { key: 'pattern', type: 'seg', label: 'How the client sends', def: 'steady', options: [['steady', 'Steady'], ['bursty', 'In bursts'], ['edge', 'At the window edge']] },
      { key: 'rate', type: 'range', label: 'Client sends', min: 5, max: 60, step: 1, def: 15, unit: 'req/s', when: (p) => p.pattern !== 'edge' },
    ],
    actions: [],
    init: (p) => ({ t: 0, next: 0, tokens: p.burst, win: -1, count: 0, log: [], allowed: [], rej: [], max: [], m: {} }),
    onParam: (s, p, k) => { if (k === 'algo' || k === 'pattern') { s.max = []; s.next = s.t; } if (k === 'burst') s.tokens = Math.min(s.tokens, p.burst); },
    arrivals(s, p) {
      // When the next request is sent, for each traffic pattern.
      const t = s.next;
      if (p.pattern === 'steady') return t + (1 / p.rate) * (0.8 + Math.random() * 0.4);
      if (p.pattern === 'bursty') { const cyc = Math.floor(t / 2) * 2, inBurst = t - cyc < 0.4; return inBurst ? t + 0.4 / (p.rate * 2) : cyc + 2; }
      // Edge: twice the limit packed into 0.2 s around a whole second, every two seconds.
      const cyc = Math.floor(t / 2) * 2, start = cyc + 0.9;
      if (t < start) return start;
      const nt = t + 0.2 / (p.limit * 2);
      return nt < start + 0.2 ? nt : cyc + 2.9;
    },
    tick(s, p, dt, emit) {
      const end = s.t + dt;
      while (s.next <= end) {
        const t = s.next;
        if (p.algo === 'token') s.tokens = Math.min(p.burst, s.tokens + (t - (s.lastT ?? t)) * p.limit);
        s.lastT = t;
        let ok;
        if (p.algo === 'token') { ok = s.tokens >= 1; if (ok) s.tokens -= 1; }
        else if (p.algo === 'fixed') { const w = Math.floor(t); if (w !== s.win) { s.win = w; s.count = 0; } ok = s.count < p.limit; if (ok) s.count++; }
        else { s.log = s.log.filter((x) => x > t - 1); ok = s.log.length < p.limit; if (ok) s.log.push(t); }
        (ok ? s.allowed : s.rej).push(t);
        if (ok) { const inLast = s.allowed.filter((x) => x > t - 1).length; s.max.push([t, inLast]); }
        emit(['client', 'lim', ok ? 'api' : 'x'], ok ? 'ok' : 'fail', 1);
        s.next = this.arrivals(s, p);
      }
      s.t = end;
      if (p.algo === 'token') s.tokens = Math.min(p.burst, s.tokens + (end - (s.lastT ?? end)) * p.limit), s.lastT = end;
      s.allowed = s.allowed.filter((x) => x > end - 4);
      s.rej = s.rej.filter((x) => x > end - 4);
      s.max = s.max.filter((x) => x[0] > end - 6);
      s.m.ok = s.allowed.filter((x) => x > end - 2).length / 2;
      s.m.rej = s.rej.filter((x) => x > end - 2).length / 2;
      s.m.max = s.max.reduce((a, x) => Math.max(a, x[1]), 0);
    },
    sub(s, k, p) {
      if (k === 'client') return p.pattern === 'edge' ? `${p.limit * 2} req in 0.2 s` : `${p.rate} req/s · ${p.pattern}`;
      if (k === 'lim') return p.algo === 'token' ? `${Math.floor(s.tokens)} of ${p.burst} tokens left` : p.algo === 'fixed' ? `${s.count} of ${p.limit} used this second` : `${s.log.length} of ${p.limit} in the last second`;
      if (k === 'api') return `${per(s.m.ok || 0)} let through`;
      return `${per(s.m.rej || 0)} rejected`;
    },
    load: (s, k, p) => (k === 'lim' ? (p.algo === 'token' ? 1 - s.tokens / p.burst : p.algo === 'fixed' ? s.count / p.limit : s.log.length / p.limit) : null),
    status: (s, k, p) => (k === 'api' && s.m.max > p.limit ? 'hot' : ''),
    metrics: [
      { key: 'ok', label: 'Allowed', fmt: per },
      { key: 'rej', label: 'Rejected (429)', fmt: per },
      { key: 'max', label: 'Most let through in any 1 s', fmt: (v) => Math.round(v), bad: (v, p) => p.algo !== 'token' && v > p.limit },
    ],
    chart: { unit: 'req/s', series: [['ok', 'Allowed', '--good'], ['rej', 'Rejected', '--bad']] },
    tries: [
      { text: '<b>Fixed window + window edge</b>: the client sends 10 just before a second ticks over and 10 just after. Both windows look fine on their own, so 20 get through in 0.2 s, twice the limit.', set: { algo: 'fixed', pattern: 'edge', limit: 10 } },
      { text: 'Same traffic with a <b>sliding window</b>. It counts the last full second at every moment, so the burst is capped at exactly the limit.', set: { algo: 'sliding', pattern: 'edge', limit: 10 } },
      { text: '<b>Token bucket with a bucket of 30</b> and bursty traffic: short bursts get through while the long-run average stays at the limit. That suits real people, who click in bursts.', set: { algo: 'token', pattern: 'bursty', burst: 30, limit: 10, rate: 12 } },
      { text: 'Shrink the <b>bucket to 1</b>. Now even a person double-clicking gets a 429. Bursts are smoothed out completely.', set: { algo: 'token', pattern: 'bursty', burst: 1, limit: 10, rate: 12 } },
    ],
    short: {
      what: 'A rate limiter caps how many requests one client may make, and answers 429 Too Many Requests above the limit.',
      why: 'It protects a service from abuse, buggy retry loops, and one noisy customer using up everyone\'s capacity.',
      trade: 'Fixed windows are cheap but let double bursts through at the edges. Token buckets allow controlled bursts. Sliding windows are the fairest and cost the most memory.',
      say: '"A token bucket per API key, stored in Redis and updated atomically with a Lua script. Refill rate is the limit, bucket size is the allowed burst, and rejected calls get 429 with a Retry-After header."',
    },
  });

  // ---------------------------------------------------------------- Message queue
  const PER = 25;
  define('message-queue', {
    title: 'A queue between a busy app and slow workers',
    area: 'Async',
    blurb: 'Backlog, waiting time, outages and autoscaling, with and without a queue.',
    lesson: '08-distributed/message-queues',
    intro: 'Orders come in faster than workers can always process them. Each worker handles <b>25 messages a second</b>. A queue in the middle soaks up the difference instead of failing the order.',
    nodes: {
      prod: { x: 0, y: 72, label: '🛒 Order service' },
      queue: { x: 50, y: 15, label: '📬 Queue' },
      cons: { x: 100, y: 72, label: '⚙️ Workers' },
    },
    edges: [['prod', 'queue'], ['queue', 'cons'], ['prod', 'cons']],
    legend: { ok: 'processed', warn: 'waiting in the queue', fail: 'failed (no queue to wait in)' },
    controls: [
      { key: 'rate', type: 'range', label: 'Orders coming in', min: 10, max: 300, step: 10, def: 60, unit: 'msg/s' },
      { key: 'workers', type: 'range', label: 'Workers', min: 1, max: 10, step: 1, def: 3, unit: '' },
      { key: 'queue', type: 'toggle', label: 'Queue in the middle', def: true, help: 'Off means the order service calls the workers directly and waits.' },
      { key: 'auto', type: 'toggle', label: 'Autoscale workers', def: false, help: 'Add a worker when messages wait more than 5 s, remove one when the queue is empty.' },
    ],
    actions: [
      { id: 'spike', label: '⚡ Sale starts (3× orders)', run: (s) => { s.spike = 10; } },
      { id: 'outage', label: '💥 Workers down for 10 s', run: (s) => { s.out = 10; } },
    ],
    init: () => ({ backlog: 0, extra: 0, spike: 0, out: 0, coolUp: 0, coolDown: 0, m: {} }),
    tick(s, p, dt, emit) {
      const rate = p.rate * (s.spike > 0 ? 3 : 1);
      s.spike = Math.max(0, s.spike - dt); s.out = Math.max(0, s.out - dt);
      const workers = s.out > 0 ? 0 : p.workers + s.extra;
      const cap = workers * PER, n = rate * dt;
      let done, failed = 0;
      if (p.queue) {
        s.backlog += n;
        done = Math.min(s.backlog, cap * dt);
        s.backlog -= done;
        emit(['prod', 'queue'], 'warn', n);
        emit(['queue', 'cons'], 'ok', done);
      } else {
        done = Math.min(n, cap * dt); failed = n - done;
        s.backlog = 0;
        emit(['prod', 'cons'], 'ok', done); emit(['prod', 'cons'], 'fail', failed);
      }
      const wait = s.backlog / Math.max(cap, 1e-9);
      s.wait = cap ? wait : (s.wait || 0) + dt;
      if (p.auto && p.queue) {
        s.coolUp -= dt; s.coolDown -= dt;
        if (s.wait > 5 && s.coolUp <= 0 && p.workers + s.extra < 10 && s.out === 0) { s.extra++; s.coolUp = 3; }
        if (s.backlog < 1 && s.extra > 0 && s.coolDown <= 0) { s.extra--; s.coolDown = 6; }
      } else s.extra = 0;
      s.workersNow = workers; s.rate = rate;
      ema(s.m, 'in', rate, dt, 0.5); ema(s.m, 'done', done / dt, dt, 0.5); ema(s.m, 'fail', failed / dt, dt, 0.5);
      s.m.backlog = s.backlog; s.m.wait = s.wait;
    },
    sub(s, k, p) {
      if (k === 'prod') return `${Math.round(s.rate || p.rate)} orders/s${s.spike > 0 ? ' · sale!' : ''}`;
      if (k === 'queue') return p.queue ? `${Math.round(s.backlog)} waiting` : 'not used';
      return s.out > 0 ? 'DOWN' : `${s.workersNow} × ${PER}/s = ${s.workersNow * PER}/s${s.extra ? ` (+${s.extra} auto)` : ''}`;
    },
    load: (s, k) => (k === 'cons' ? clamp((s.m.done || 0) / Math.max(1, (s.workersNow || 1) * PER), 0, 1) : k === 'queue' ? clamp(s.backlog / 3000, 0, 1) : null),
    status: (s, k, p) => (k === 'cons' && s.out > 0 ? 'down' : k === 'queue' && !p.queue ? 'down' : k === 'queue' && s.wait > 5 ? 'hot' : ''),
    metrics: [
      { key: 'in', label: 'Coming in', fmt: per },
      { key: 'done', label: 'Processed', fmt: per },
      { key: 'backlog', label: 'Waiting in queue', fmt: (v) => Math.round(v).toLocaleString() },
      { key: 'wait', label: 'Newest message waits', fmt: (v) => (v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(1) + ' s'), bad: (v) => v > 10 },
      { key: 'fail', label: 'Failed', fmt: per, bad: (v) => v > 0.5 },
    ],
    chart: { unit: 'msg/s', series: [['in', 'Coming in', '--p2'], ['done', 'Processed', '--good']] },
    tries: [
      { text: 'Start the <b>sale</b>. Orders triple to 180/s against 75/s of workers. Nothing fails: the backlog grows during the sale and drains afterwards.', set: { rate: 60, workers: 3, queue: true, auto: false }, act: 'spike' },
      { text: 'Turn the <b>queue off</b> and start the sale again. With no buffer, everything above what the workers can do right now fails.', set: { rate: 60, workers: 3, queue: false, auto: false }, act: 'spike' },
      { text: 'Take the <b>workers down for 10 s</b>. Orders keep being accepted and simply wait. When the workers return they work through the backlog.', set: { rate: 60, workers: 3, queue: true, auto: false }, act: 'outage' },
      { text: 'Set orders to <b>200/s</b> with autoscaling on. Workers are added one by one until they keep up, then removed once the queue is empty.', set: { rate: 200, workers: 3, queue: true, auto: true } },
    ],
    short: {
      what: 'A queue sits between the part that accepts work and the part that does it, so the two can run at different speeds.',
      why: 'Spikes and outages become a backlog that drains later, instead of failed requests. It also lets you scale workers separately.',
      trade: 'Work happens later, not now, so the user needs a "we\'re on it" answer. You must also handle duplicates, ordering and messages that keep failing.',
      say: '"Accept the order, write it to a durable queue and reply 202. Workers scale on queue lag, retries are safe because handlers are idempotent, and messages that keep failing go to a dead-letter queue."',
    },
  });

  // ---------------------------------------------------------------- Circuit breaker
  const THREADS = 50;
  define('circuit-breaker', {
    title: 'A slow dependency, and the breaker that stops it spreading',
    area: 'Reliability',
    blurb: 'Watch one slow service use up every thread, then fail fast instead.',
    lesson: '02-scalability/availability',
    intro: 'Half of the shop\'s traffic is browsing, which needs nothing else. The other half is checkout, which calls the <b>payments</b> service. The shop has <b>50 threads</b>, and every call to payments holds one until it returns.',
    nodes: {
      users: { x: 0, y: 50, label: '👥 Shoppers' },
      a: { x: 46, y: 50, label: '🛍️ Shop service' },
      b: { x: 100, y: 18, label: '💳 Payments' },
      fb: { x: 100, y: 82, label: '🕒 Fallback reply' },
    },
    edges: [['users', 'a'], ['a', 'b'], ['a', 'fb']],
    legend: { ok: 'succeeded', warn: 'quick fallback reply', fail: 'failed' },
    controls: [
      { key: 'rate', type: 'range', label: 'Traffic', min: 20, max: 200, step: 10, def: 80, unit: 'req/s' },
      { key: 'dep', type: 'seg', label: 'Payments service is', def: 'ok', options: [['ok', 'Healthy'], ['slow', 'Slow (1.5 s)'], ['hang', 'Hanging']] },
      { key: 'timeout', type: 'range', label: 'Timeout on calls to payments', min: 200, max: 5000, step: 100, def: 3000, unit: 'ms' },
      { key: 'cb', type: 'toggle', label: 'Circuit breaker', def: false, help: 'After many failed calls, stop calling for 5 s and answer with a fallback instead.' },
    ],
    actions: [],
    init: () => ({ state: 'closed', fail: 0, openFor: 0, m: {} }),
    tick(s, p, dt, emit) {
      const half = p.rate / 2;
      const depLat = { ok: 60, slow: 1500, hang: Infinity }[p.dep];
      const callMs = Math.min(depLat, p.timeout);
      const callFails = depLat > p.timeout;
      // The breaker: closed (calling), open (not calling), half-open (letting a few test calls through).
      if (p.cb) {
        if (s.state === 'open') { s.openFor -= dt; if (s.openFor <= 0) s.state = 'half'; }
        else ema(s, 'fail', callFails ? 1 : 0, dt, 1.2);
        if (s.state === 'half') { if (callFails) { s.state = 'open'; s.openFor = 5; } else { s.state = 'closed'; s.fail = 0; } }
        else if (s.state === 'closed' && s.fail > 0.5) { s.state = 'open'; s.openFor = 5; }
      } else { s.state = 'closed'; s.fail = 0; }
      const calling = s.state !== 'open';
      // Threads in use = arrivals × how long each one is held (Little's law).
      const want = (calling ? half * (callMs / 1000) : 0) + p.rate * 0.01;
      const accept = want > THREADS ? THREADS / want : 1; // no free thread: rejected straight away
      const n = p.rate * dt * accept, rejected = p.rate * dt * (1 - accept);
      const browse = n / 2, checkout = n / 2;
      let ok = browse, fallback = 0, failed = rejected;
      emit(['users', 'a'], 'ok', browse);
      if (!calling) { fallback = checkout; emit(['users', 'a', 'fb'], 'warn', checkout); }
      else if (callFails) { failed += checkout; emit(['users', 'a', 'b'], 'fail', checkout); }
      else { ok += checkout; emit(['users', 'a', 'b'], 'ok', checkout); }
      emit(['users', 'a'], 'fail', rejected);
      const tot = p.rate * dt;
      ema(s.m, 'ok', ok / tot, dt, 0.8); ema(s.m, 'fb', fallback / tot, dt, 0.8);
      ema(s.m, 'threads', Math.min(1, want / THREADS), dt, 0.8);
      ema(s.m, 'lat', (browse * 15 + (calling ? checkout * callMs : checkout * 3)) / Math.max(n, 1e-9), dt, 0.8);
      s.depLat = depLat;
    },
    sub(s, k, p) {
      if (k === 'users') return `${p.rate} req/s · half checkout`;
      if (k === 'a') return `${pc(s.m.threads || 0)} of ${THREADS} threads busy`;
      if (k === 'b') return p.dep === 'ok' ? 'answers in 60 ms' : p.dep === 'slow' ? 'answers in 1.5 s' : 'never answers';
      return p.cb ? `breaker ${{ closed: 'closed (calling)', open: 'OPEN (not calling)', half: 'half-open (testing)' }[s.state]}` : 'breaker off';
    },
    load: (s, k) => (k === 'a' ? s.m.threads || 0 : null),
    status: (s, k, p) => (k === 'a' && (s.m.threads || 0) >= 0.99 ? 'hot' : k === 'b' && p.dep !== 'ok' ? 'down' : k === 'fb' && s.state === 'open' ? 'hot' : ''),
    metrics: [
      { key: 'ok', label: 'Requests that worked', fmt: pc, bad: (v) => v < 0.9 },
      { key: 'fb', label: 'Got the fallback reply', fmt: pc },
      { key: 'threads', label: 'Threads busy', fmt: pc, bad: (v) => v >= 0.99 },
      { key: 'lat', label: 'Average response', fmt: ms, bad: (v) => v > 1000 },
    ],
    chart: { unit: '%', pct: true, series: [['ok', 'Worked', '--good'], ['threads', 'Threads busy', '--warm']] },
    tries: [
      { text: 'Make payments <b>hang</b> with the breaker off. Each checkout holds a thread for the full 3 s timeout, all 50 threads fill up, and now even <b>browsing</b> fails. One slow service has taken the whole shop down.', set: { dep: 'hang', cb: false, timeout: 3000, rate: 80 } },
      { text: 'Lower the <b>timeout to 300 ms</b>. Threads are freed sooner, so browsing recovers, but every checkout still waits 300 ms and fails.', set: { dep: 'hang', cb: false, timeout: 300, rate: 80 } },
      { text: 'Now turn the <b>circuit breaker on</b>, timeout back at 3 s. After a burst of failures it opens: checkout gets an instant "try again soon", threads are free, and browsing works. Every 5 s it lets a test call through.', set: { dep: 'hang', cb: true, timeout: 3000, rate: 80 } },
      { text: 'With the breaker open, make payments <b>healthy</b> again. The next test call succeeds, the breaker closes and checkout goes back to normal on its own.', set: { dep: 'ok', cb: true } },
    ],
    short: {
      what: 'A circuit breaker watches calls to a dependency. When too many fail, it stops calling for a while and returns a fallback straight away.',
      why: 'A slow dependency is worse than a dead one: it ties up threads and connections until the caller fails too. Failing fast stops the damage spreading.',
      trade: 'While it is open, that feature is degraded for everyone. Thresholds that are too eager open it on small blips.',
      say: '"Every remote call gets a timeout, a circuit breaker and a fallback, with a separate thread pool per dependency (bulkheads), so a slow payments service cannot take browsing down with it."',
    },
  });

  // ---------------------------------------------------------------- Consistent hashing (drawn as a ring, no traffic)
  const fnv = (str) => { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; // mix, so similar names land far apart
    return (h >>> 0) / 4294967296; };
  const KEYS = Array.from({ length: 72 }, (_, i) => ({ id: 'user:' + (i * 7919 + 13), h: fnv('user:' + (i * 7919 + 13)) }));
  const COLORS = ['--p0', '--p1', '--p2', '--p3', '--p4', '--p6', '--p7', '--p5'];
  function owners(strategy, servers) {
    if (strategy === 'mod') return KEYS.map((k) => servers[Math.floor(k.h * 4294967296) % servers.length]);
    const v = strategy === 'vnodes' ? 40 : 1;
    const tokens = [];
    servers.forEach((sv) => { for (let j = 0; j < v; j++) tokens.push([fnv(`server-${sv}#${j}`), sv]); });
    tokens.sort((a, b) => a[0] - b[0]);
    return KEYS.map((k) => (tokens.find((t) => t[0] >= k.h) || tokens[0])[1]);
  }
  define('consistent-hashing', {
    title: 'Which server holds which key?',
    area: 'Databases',
    blurb: 'Hash mod N vs a hash ring vs virtual nodes, when you add or remove a server.',
    lesson: '03-databases/consistent-hashing',
    intro: '72 user keys are spread over cache servers. Each dot is a key, coloured by the server that holds it. Add or remove a server and see how many keys have to <b>move</b>, because a moved key is a cache miss.',
    custom: true,
    controls: [
      { key: 'strategy', type: 'seg', label: 'How keys are placed', def: 'mod', options: [['mod', 'hash mod N'], ['ring', 'Hash ring'], ['vnodes', 'Ring + virtual nodes']] },
    ],
    actions: [
      { id: 'add', label: '➕ Add a server', run: (s) => { if (s.servers.length < 8) s.change([...s.servers, s.nextId++]); } },
      { id: 'remove', label: '➖ Remove a server', run: (s) => { if (s.servers.length > 2) s.change(s.servers.filter((x, i) => i !== 1)); } },
    ],
    init(p) {
      const s = { servers: [1, 2, 3, 4], nextId: 5, moved: new Set(), flash: 0, m: { moved: 0 } };
      s.own = owners(p.strategy, s.servers);
      s.change = (list) => {
        const next = owners(s.p.strategy, list);
        s.moved = new Set(next.map((o, i) => (o !== s.own[i] ? i : -1)).filter((i) => i >= 0));
        s.m.moved = s.moved.size / KEYS.length; s.flash = 3;
        s.servers = list; s.own = next;
      };
      return s;
    },
    onParam: (s, p) => { s.own = owners(p.strategy, s.servers); s.moved = new Set(); s.m.moved = 0; },
    tick(s, p, dt) {
      s.p = p; s.flash = Math.max(0, s.flash - dt);
      const counts = s.servers.map((sv) => s.own.filter((o) => o === sv).length);
      s.m.n = s.servers.length;
      s.m.max = Math.max(...counts) / (KEYS.length / s.servers.length);
      s.counts = counts;
    },
    render(s, p) {
      const cx = 300, cy = 200, r = 150;
      const pos = (h, rr) => [cx + rr * Math.sin(h * 2 * Math.PI), cy - rr * Math.cos(h * 2 * Math.PI)];
      const col = (sv) => `var(${COLORS[(sv - 1) % COLORS.length]})`;
      let g = `<circle cx="${cx}" cy="${cy}" r="${r}" class="ring"/>`;
      if (p.strategy !== 'mod') {
        const v = p.strategy === 'vnodes' ? 40 : 1;
        s.servers.forEach((sv) => { for (let j = 0; j < v; j++) { const [x1, y1] = pos(fnv(`server-${sv}#${j}`), r - (v > 1 ? 8 : 14)), [x2, y2] = pos(fnv(`server-${sv}#${j}`), r + (v > 1 ? 8 : 14)); g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col(sv)}" stroke-width="${v > 1 ? 2 : 6}" stroke-linecap="round"/>`; } });
      } else g += `<text x="${cx}" y="${cy + 6}" class="ring-note">server = hash(key) mod ${s.servers.length}</text>`;
      KEYS.forEach((k, i) => {
        const [x, y] = pos(k.h, r);
        const moved = s.flash > 0 && s.moved.has(i);
        g += `<circle cx="${x}" cy="${y}" r="${moved ? 9 : 6}" fill="${col(s.own[i])}" class="key${moved ? ' moved' : ''}"/>`;
      });
      const bw = 300;
      s.servers.forEach((sv, i) => {
        const y = 50 + i * 40, n = s.own.filter((o) => o === sv).length, fair = KEYS.length / s.servers.length;
        g += `<text x="560" y="${y + 18}" class="bar-l">server ${sv}</text><rect x="650" y="${y + 4}" width="${bw}" height="20" rx="5" class="bar-bg"/>
          <rect x="650" y="${y + 4}" width="${(bw * n) / KEYS.length * 2.2}" height="20" rx="5" fill="${col(sv)}" class="bar-f"/>
          <text x="${660 + (bw * n) / KEYS.length * 2.2}" y="${y + 19}" class="bar-n">${n} keys</text>`;
        if (i === 0) g += `<line x1="${650 + (bw * fair) / KEYS.length * 2.2}" x2="${650 + (bw * fair) / KEYS.length * 2.2}" y1="44" y2="${50 + s.servers.length * 40}" class="fair"/><text x="${650 + (bw * fair) / KEYS.length * 2.2}" y="38" class="fair-l">fair share</text>`;
      });
      return g;
    },
    metrics: [
      { key: 'n', label: 'Servers', fmt: (v) => v },
      { key: 'moved', label: 'Keys that moved on the last change', fmt: pc, bad: (v) => v > 0.4 },
      { key: 'max', label: 'Busiest server vs fair share', fmt: (v) => v.toFixed(1) + '×', bad: (v) => v > 1.6 },
    ],
    chart: null,
    tries: [
      { text: 'With <b>hash mod N</b>, add a server. Going from 4 to 5 changes the answer for most keys, so most of the cache is suddenly empty and the database takes the hit.', set: { strategy: 'mod' }, act: 'add' },
      { text: 'Switch to the <b>hash ring</b> and add a server. Only the keys in the slice the new server takes over move; every other key stays where it was.', set: { strategy: 'ring' }, act: 'add' },
      { text: 'Look at the bars on the plain ring: with one point per server, the gaps are uneven, so one server can hold twice its fair share.', set: { strategy: 'ring' } },
      { text: 'Use <b>virtual nodes</b>: each server takes 40 points on the ring, the gaps even out, and removing a server spreads its keys over all the others instead of dumping them on one.', set: { strategy: 'vnodes' }, act: 'remove' },
    ],
    short: {
      what: 'Put servers and keys on the same circle of hash values. A key belongs to the first server clockwise from it.',
      why: 'Adding or removing a server only moves the keys next to it, instead of reshuffling almost everything like hash mod N.',
      trade: 'With few servers the split is uneven, so you add virtual nodes, which costs a little memory and a bigger lookup table.',
      say: '"Consistent hashing with around 100–200 virtual nodes per server, so a node joining or leaving moves about 1/N of the keys and load stays even. Cassandra, DynamoDB and most cache clients do this."',
    },
  });

  // ================================================================ Engine
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = 1000;

  function mount(id, opts = {}) {
    const d = SIMS[id];
    if (!d) throw new Error('No simulation called ' + id);
    const p = {};
    d.controls.forEach((c) => { p[c.key] = c.def; });
    let s = d.init(p);
    s.p = p;
    let speed = 1, paused = false, visible = true, hist = [], histT = 0, uiT = 0;
    const compact = !!opts.compact;
    // The compact version is drawn smaller on the page, so its boxes and text are bigger in the drawing.
    const big = compact || matchMedia('(max-width: 700px)').matches; // phones get the same bigger boxes
    const H = big && !d.custom ? 540 : 400, NW = big ? 250 : 230, NH = big ? 92 : 70;
    const FL = big ? 22 : 17, FS = big ? 17 : 13, fit = Math.floor((NW - 28) / (FS * 0.62));
    const clip = (t) => (t.length > fit ? t.slice(0, fit - 1) + '…' : t);

    const el = document.createElement('div');
    el.className = 'sim' + (compact ? ' compact' : '');
    el.dataset.sim = id;
    const xy = (k) => [d.nodes[k].x / 100 * (W - NW - 24) + NW / 2 + 12, d.nodes[k].y / 100 * (H - NH - 24) + NH / 2 + 12];
    const stage = d.custom ? '' : d.edges.map(([a, b]) => { const [x1, y1] = xy(a), [x2, y2] = xy(b); return `<line class="se" data-e="${a}-${b}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`; }).join('')
      + Object.entries(d.nodes).map(([k, n]) => { const [x, y] = xy(k); return `<g class="sn" data-n="${k}" transform="translate(${x - NW / 2},${y - NH / 2})">
        <rect class="sn-box" width="${NW}" height="${NH}" rx="14"/><text class="sn-l" x="14" y="${Math.round(NH * 0.4)}" style="font-size:${FL}px">${esc(n.label)}</text><text class="sn-s" x="14" y="${Math.round(NH * 0.7)}" style="font-size:${FS}px"></text>
        <rect class="sn-bg" x="14" y="${NH - 11}" width="${NW - 28}" height="4" rx="2"/><rect class="sn-bar" x="14" y="${NH - 11}" width="0" height="4" rx="2"/></g>`; }).join('');
    const ctl = (c) => {
      if (c.type === 'range') return `<label class="sc" data-c="${c.key}"><span>${esc(c.label)}<b data-v></b></span><input type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${p[c.key]}"></label>`;
      if (c.type === 'toggle') return `<label class="sc sc-t" data-c="${c.key}"><span>${esc(c.label)}${c.help ? `<small>${esc(c.help)}</small>` : ''}</span><input type="checkbox" role="switch" ${p[c.key] ? 'checked' : ''}></label>`;
      return `<div class="sc" data-c="${c.key}"><span>${esc(c.label)}</span><div class="sim-seg" role="group" aria-label="${esc(c.label)}">${c.options.map(([v, l], i) => `<button type="button" data-i="${i}">${esc(l)}</button>`).join('')}</div></div>`;
    };
    const acts = d.actions.map((a) => `<button type="button" class="sim-act" data-act="${a.id}">${esc(a.label)}</button>`).join('') + (compact ? '' : '<button type="button" class="sim-act ghost" data-act="reset">↺ Reset</button>');
    el.innerHTML = `<div class="sim-head"><span class="sim-kicker"><i></i>Live simulation</span><b class="sim-title">${esc(d.title)}</b>
        <span class="sim-speed" role="group" aria-label="Speed"><button type="button" data-sp="0" title="Pause (space)">❚❚</button><button type="button" data-sp="0.5">½×</button><button type="button" data-sp="1" aria-pressed="true">1×</button><button type="button" data-sp="2">2×</button></span></div>
      ${compact ? '' : `<p class="sim-intro">${d.intro}</p>`}
      <div class="sim-body"><div class="sim-main">
        <svg class="sim-stage${d.custom ? ' custom' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.title)}"><g class="sim-dots"></g><g class="sim-g">${stage}</g></svg>
        ${d.legend ? `<div class="sim-legend">${Object.entries(d.legend).map(([k, v]) => `<span class="lg ${k}"><i></i>${esc(v)}</span>`).join('')}</div>` : ''}
        <div class="sim-metrics">${d.metrics.map((m) => `<div class="sm" data-m="${m.key}"><b>–</b><small>${esc(m.label)}</small></div>`).join('')}</div>
        ${d.chart && !compact ? `<div class="sim-chart"><div class="sch-head">${d.chart.series.map(([k, l, c]) => `<span style="--c:var(${c})"><i></i>${esc(l)}</span>`).join('')}<em>last 60 s · up to <b data-max></b></em></div><svg viewBox="0 0 600 110" preserveAspectRatio="none">${d.chart.series.map(([k, , c]) => `<polyline data-s="${k}" style="stroke:var(${c})"/>`).join('')}</svg></div>` : ''}
        ${compact ? `<div class="sim-acts">${acts}</div>` : ''}
      </div>
      ${compact ? '' : `<div class="sim-side"><div class="sim-controls">${d.controls.map(ctl).join('')}</div><div class="sim-acts">${acts}</div></div>`}</div>
      ${compact ? '' : `<div class="sim-notes"><div class="sim-try"><h4>Try this</h4><ol>${d.tries.map((t, i) => `<li><p>${t.text}</p><button type="button" class="sim-act small" data-try="${i}">Set it up ▸</button></li>`).join('')}</ol></div>
        <div class="sim-short"><h4>In short</h4><dl><dt>What</dt><dd>${esc(d.short.what)}</dd><dt>Why</dt><dd>${esc(d.short.why)}</dd><dt>Trade-off</dt><dd>${esc(d.short.trade)}</dd></dl><div class="sim-say"><small>Say it in the interview</small><p>${esc(d.short.say)}</p></div></div></div>`}`;

    const $ = (q) => el.querySelector(q), $$ = (q) => [...el.querySelectorAll(q)];
    const dotsG = $('.sim-dots'), g = $('.sim-g');

    // ---- controls
    function syncControls() {
      d.controls.forEach((c) => {
        const box = $(`[data-c="${c.key}"]`); if (!box) return;
        box.hidden = c.when ? !c.when(p) : false;
        if (c.type === 'range') { box.querySelector('input').value = p[c.key]; box.querySelector('[data-v]').textContent = `${p[c.key]}${c.unit ? ' ' + c.unit : ''}`; }
        else if (c.type === 'toggle') box.querySelector('input').checked = !!p[c.key];
        else box.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(c.options[+b.dataset.i][0] === p[c.key])));
      });
    }
    function setParam(k, v) { p[k] = v; if (d.onParam) d.onParam(s, p, k); syncControls(); paint(); }
    el.addEventListener('input', (e) => { const box = e.target.closest('[data-c]'); if (!box) return; const c = d.controls.find((x) => x.key === box.dataset.c); setParam(c.key, c.type === 'toggle' ? e.target.checked : +e.target.value); });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const seg = b.closest('.sim-seg');
      if (seg) { const c = d.controls.find((x) => x.key === seg.parentElement.dataset.c); setParam(c.key, c.options[+b.dataset.i][0]); return; }
      if (b.dataset.sp != null) { const v = +b.dataset.sp; paused = v === 0 ? !paused : false; if (v) speed = v; $$('.sim-speed button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.sp === '0' ? paused : !paused && +x.dataset.sp === speed))); return; }
      if (b.dataset.act === 'reset') { d.controls.forEach((c) => { p[c.key] = c.def; }); s = d.init(p); s.p = p; hist = []; dots.forEach((x) => x.el.remove()); dots = []; syncControls(); paint(); return; }
      if (b.dataset.act) { const a = d.actions.find((x) => x.id === b.dataset.act); a.run(s, p); paint(); return; }
      if (b.dataset.try != null) {
        const t = d.tries[+b.dataset.try];
        Object.assign(p, t.set || {});
        if (d.onParam) Object.keys(t.set || {}).forEach((k) => d.onParam(s, p, k));
        if (t.act) d.actions.find((x) => x.id === t.act).run(s, p);
        paused = false; syncControls(); paint();
        $('.sim-stage').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      }
    });
    syncControls();

    // ---- dots: each emitted request is drawn, but only a sample of them when traffic is high
    let dots = [], acc = {}, rateEst = 0;
    function emit(path, kind, count) {
      if (!(count > 0) || reduce || compact && dots.length > 40) return;
      const k = path.join('>') + '|' + kind;
      acc[k] = (acc[k] || 0) + count;
    }
    function spawn(dt) {
      const total = Object.values(acc).reduce((a, b) => a + b, 0);
      rateEst = rateEst + ((total / Math.max(dt, 1e-6)) - rateEst) * Math.min(1, dt / 0.5);
      const scale = Math.min(1, 26 / Math.max(rateEst, 1));
      Object.keys(acc).forEach((k) => {
        let n = acc[k] * scale;
        const whole = Math.floor(n) + (Math.random() < n - Math.floor(n) ? 1 : 0);
        acc[k] = 0;
        const [path, kind] = k.split('|');
        for (let i = 0; i < whole && dots.length < 90; i++) {
          const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          c.setAttribute('r', '7'); c.setAttribute('class', 'sd ' + kind);
          dotsG.append(c);
          const pts = path.split('>').map(xy).map(([x, y]) => [x + (Math.random() - 0.5) * 18, y + (Math.random() - 0.5) * 14]);
          dots.push({ el: c, pts, t: -Math.random() * 0.25, kind });
        }
      });
    }
    function moveDots(dt) {
      const hop = 0.55;
      dots = dots.filter((o) => {
        o.t += dt / hop;
        const seg = Math.floor(o.t), f = o.t - seg;
        if (o.t < 0) { o.el.setAttribute('opacity', '0'); return true; }
        if (seg >= o.pts.length - 1) { o.el.remove(); return false; }
        const [x1, y1] = o.pts[seg], [x2, y2] = o.pts[seg + 1];
        const e = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
        o.el.setAttribute('cx', x1 + (x2 - x1) * e); o.el.setAttribute('cy', y1 + (y2 - y1) * e);
        const last = seg === o.pts.length - 2;
        o.el.setAttribute('opacity', last && f > 0.8 ? String((1 - f) * 5) : '1');
        return true;
      });
    }

    // ---- painting numbers and boxes (a few times a second is plenty)
    function paint() {
      if (d.custom) g.innerHTML = d.render(s, p);
      else Object.keys(d.nodes).forEach((k) => {
        const n = el.querySelector(`[data-n="${k}"]`);
        n.querySelector('.sn-s').textContent = clip(d.sub(s, k, p));
        const l = d.load ? d.load(s, k, p) : null;
        n.querySelector('.sn-bar').setAttribute('width', l == null ? 0 : (NW - 28) * l);
        n.querySelector('.sn-bg').style.display = l == null ? 'none' : '';
        n.setAttribute('class', 'sn ' + (d.status ? d.status(s, k, p) : ''));
      });
      d.metrics.forEach((m) => {
        const v = s.m[m.key], box = el.querySelector(`[data-m="${m.key}"]`);
        box.querySelector('b').textContent = v == null ? '–' : m.fmt(v);
        box.classList.toggle('bad', v != null && !!m.bad && m.bad(v, p));
      });
      if (d.chart && !compact && hist.length > 1) {
        const keys = d.chart.series.map((x) => x[0]);
        let max = d.chart.pct ? 1 : Math.max(...hist.flatMap((h) => keys.map((k) => h[k] || 0))) * 1.15 || 1;
        if (!d.chart.pct) max = Math.max(max, d.chart.unit === 'ms' ? 100 : 5);
        keys.forEach((k) => el.querySelector(`[data-s="${k}"]`).setAttribute('points', hist.map((h, i) => `${(i / 119) * 600},${110 - Math.min(1, (h[k] || 0) / max) * 104}`).join(' ')));
        el.querySelector('[data-max]').textContent = d.chart.pct ? '100%' : d.chart.unit === 'ms' ? ms(max) : Math.round(max) + ' ' + d.chart.unit;
      }
    }

    // ---- the clock
    let last = performance.now();
    const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; }, { rootMargin: '100px' });
    io.observe(el);
    function frame(now) {
      if (!el.isConnected && el.dataset.mounted) { io.disconnect(); return; }
      if (el.isConnected) el.dataset.mounted = '1';
      const real = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (visible && !paused && !document.hidden) {
        let dt = real * speed;
        while (dt > 0) { const step = Math.min(dt, 0.05); d.tick.call(d, s, p, step, emit); dt -= step; histT += step; }
        spawn(real * speed);
        moveDots(real * speed);
        if (histT >= 0.5) { histT = 0; if (d.chart) { hist.push(Object.fromEntries(d.chart.series.map(([k]) => [k, s.m[k]]))); if (hist.length > 120) hist.shift(); } }
        uiT += real;
        if (uiT > 0.2) { uiT = 0; paint(); }
      }
      requestAnimationFrame(frame);
    }
    d.tick.call(d, s, p, 0.05, () => {});
    paint();
    requestAnimationFrame(frame);
    el.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target === el) { e.preventDefault(); el.querySelector('[data-sp="0"]').click(); } });
    el.tabIndex = -1;
    return el;
  }

  window.Sim = {
    mount,
    list: () => Object.values(SIMS).map(({ id, title, area, blurb, lesson }) => ({ id, title, area, blurb, lesson })),
    has: (id) => !!SIMS[id],
  };
})();
