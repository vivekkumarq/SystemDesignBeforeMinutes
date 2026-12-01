```flow
{"title": "10,000 phones, 2 million shoppers",
 "metrics": ["Stock left"],
 "nodes": {"fans": "👥 Shoppers@0,50", "wr": "⏳ Waiting room@30,100", "cdn": "🌍 Cached product page@30,0", "stock": "⚡ Stock counter@65,50", "q": "📨 Order queue@100,0", "ord": "🧾 Order workers@100,100"},
 "steps": [
  {"t": "Static page from CDN", "s": "The product page is cached at the edge, so millions of refreshes never touch your servers.", "go": [["fans>cdn: refresh", "fans>cdn: refresh"]], "m": {"Stock left": "10,000"}},
  {"t": "Waiting room", "tag": "idea", "s": "At 12:00, buyers are let in at a rate the backend can handle.", "go": [["fans>wr", "fans>wr"], "wr>stock: next 2,000"]},
  {"t": "Atomic decrement", "s": "Each buy decrements an in-memory counter atomically. When it hits zero, everyone else is told 'sold out' instantly.", "go": [["wr>stock: buy", "wr>stock: buy"]], "m": {"Stock left": "9,998"}},
  {"t": "Queue the orders", "s": "Winning buyers get a reservation; order creation and payment happen through a queue at a steady pace.", "go": ["stock>q: reservation", "q>ord: create order"]},
  {"t": "Sold out", "tag": "result", "s": "The counter reaches zero and the waiting room closes. The database only ever sees 10,000 orders.", "go": "wr>fans!: sold out", "m": {"Stock left": "+0"}, "k": "Cache the page, throttle entry, decide in memory, write to the database in an orderly queue."}
 ]}
```

**In one line:** most traffic is absorbed before it reaches the core: pages are cached at the edge, users pass through a virtual waiting room, stock is decremented atomically in memory, and orders are processed asynchronously from a queue, so the database only ever sees a controlled trickle.

> [!REAL] Crowd control at a stadium gate
> Police don't let 50,000 fans rush one door; they use barricades, queues and tickets checked in batches. The waiting room, cache and queue in a flash sale are those barricades.

## Shaping a stampede into a stream

```mermaid
flowchart LR
  U[Millions refreshing] --> CDN[CDN: cached sale pages, static assets]
  CDN --> WR[Virtual waiting room<br/>admit N users/sec, tokens]
  WR --> GW[Gateway: rate limits, bot defence]
  GW --> INV[(Redis: atomic stock counter per SKU)]
  INV -- reserved --> Q[[Order queue]]
  INV -- sold out --> SO[Sold out page instantly]
  Q --> OW[Order workers] --> DB[(Orders DB)]
  OW --> PAY[Payments]
```

## The ideas that make it work

1. **Edge caching.** Sale and product pages are cached on the CDN (with stock shown approximately, refreshed every second or two). Refreshing the page costs the origin nothing.
2. **Virtual waiting room.** At sale start, users are placed in a queue and admitted at the rate the backend can handle, with a visible position. Fair, and it protects every downstream service.
3. **Bot and abuse defences.** Rate limits per user/IP/device, bot detection and per-user purchase limits stop scalpers from soaking up capacity.
4. **Atomic in-memory stock.** Each sale SKU has a counter in Redis decremented atomically (only if > 0). Thousands of requests per second resolve instantly to "reserved" or "sold out" without touching the database.
5. **Asynchronous order creation.** A successful reservation enqueues an order; workers write to the database and process payments at a steady pace. The user sees "order placed, confirming payment".
6. **Reservation expiry.** If payment doesn't complete in a few minutes, the unit returns to the counter.
7. **Pre-scaling and pre-warming.** Capacity is scaled up before the sale; caches are warmed; non-essential features (recommendations, reviews) are degraded or turned off via flags during the peak.
8. **Reconciliation.** Redis counters are reconciled with the database afterwards; the database remains the source of truth for orders.

## What to say in an interview

> "We absorb load at each layer: CDN-cached pages, a waiting room that admits users at a sustainable rate, rate limits and bot checks, then an atomic Redis decrement per SKU that instantly answers reserved or sold out. Reservations become queued orders that workers persist and charge at a steady rate, with expiring holds and post-sale reconciliation."

Related: [Find the Flaw: E-commerce Checkout](#/l/12-find-the-flaw/checkout).
