```flow
{"title": "The framework on a URL shortener",
 "metrics": ["Stage"],
 "nodes": {"u": "👤 User@0,50", "api": "🖥️ API service@38,50", "c": "⚡ Cache@75,10", "db": "🗄️ Database@75,90", "id": "🔢 ID generator@100,50"},
 "steps": [
  {"t": "Requirements", "s": "Shorten a long URL; redirect a short one. About 100 redirects for every new link. Links never expire.", "add": "u", "m": {"Stage": "1 · Requirements"}},
  {"t": "API", "s": "Two endpoints: `POST /shorten` returns a code; `GET /{code}` redirects.", "go": ["u>api: POST /shorten", "api>u: code aZ3"], "m": {"Stage": "2 · API"}},
  {"t": "Data model", "s": "One table: code → long URL, plus created time. Simple key lookups, so almost any database works.", "go": ["api>db: INSERT aZ3 → url"], "m": {"Stage": "3 · Data"}},
  {"t": "Scale the reads", "tag": "fix", "s": "Reads dominate, so put a cache in front. Most redirects never touch the database.", "go": ["u>api: GET /aZ3", "api>c: aZ3?", "c>api: hit", "api>u: 301 redirect"], "m": {"Stage": "4 · Scale"}},
  {"t": "Deep dive: IDs", "tag": "idea", "s": "Codes must be unique across many servers. A counter-based ID generator plus base-62 encoding gives short, collision-free codes.", "go": ["api>id: next id", "id>api: 125312 → base62"], "m": {"Stage": "5 · Deep dive"}, "k": "Requirements → API → data → high-level design → deep dive. Same five steps for any question."}
 ]}
```

Within ten minutes, an interviewer can usually tell whether you have a plan. Having one keeps you calm, makes sure you cover what's being marked, and leaves time for the deep dives where seniority shows. Here's a plan that works for almost any "design X" question.

## The six steps

```mermaid
flowchart TD
  S1["1 · Requirements<br/>features + NFRs"] --> S2["2 · Estimates<br/>traffic, storage, bandwidth"]
  S2 --> S3["3 · API<br/>main endpoints"]
  S3 --> S4["4 · Data model<br/>entities, access patterns, store"]
  S4 --> S5["5 · High-level design<br/>request flows end to end"]
  S5 --> S6["6 · Deep dives<br/>bottlenecks, failures, trade-offs"]
```

### Step 1: Requirements (5–8 minutes)
Ask questions until the problem is concrete.
- **Functional:** the three to five core features. Say out loud what you are leaving out.
- **Non-functional:** scale, latency, availability, consistency, durability.

Write the agreed list in a corner of the board. You will refer back to it.

> [!REAL] An architect asks before drawing
> An architect designing your house first asks: how many people, any elderly parents, do you work from home? Skipping that and drawing a 2BHK for a family of eight wastes everyone's time. In an interview, those questions *are* the first scoring points.

### Step 2: Estimates (3–5 minutes)
DAU → requests per second (average and peak) → read/write ratio → storage per year → bandwidth. Then **say what the numbers imply**: "50K reads a second at a 100:1 ratio means caching is central; 5 TB a day means object storage, not a database." See [Back-of-the-Envelope Estimation](#/l/01-fundamentals/back-of-the-envelope).

> [!REAL] Ordering for a party
> Before ordering food for a party you ask "how many guests?" because 10 people and 500 people need a different caterer. Estimates tell you whether you need one database or a hundred.

### Step 3: API (3–5 minutes)
Define the main endpoints. This forces you to pin down inputs and outputs.

```http
POST /v1/urls            { longUrl, customAlias?, expiresAt? } → { shortCode }
GET  /{shortCode}        → 301/302 redirect
GET  /v1/urls/{code}/stats → { clicks, byCountry, ... }
```

Mention pagination (cursor-based for feeds), idempotency keys for anything that creates or charges, and authentication.

> [!REAL] The restaurant menu
> The API is the menu: what the customer can ask for and in what form. The kitchen (implementation) can change completely without the menu changing.

### Step 4: Data model (3–5 minutes)
List the core entities and, more importantly, **how they are queried**. The access pattern picks the database:

- Need joins, transactions, flexible queries? Relational.
- Huge write volume, always queried by one key and a time range? Wide-column.
- Simple lookups by key at enormous scale? Key-value.
- Relationship traversal ("friends of friends")? Graph.

> [!REAL] The khata book's columns
> A shopkeeper's ledger has columns for date, customer, item, amount. Decide the columns first and the access patterns ("show all dues for one customer") tell you how to index it.

### Step 5: High-level design (10–15 minutes)
Draw the boxes and walk through each core use case as a request flowing through them.

```mermaid
flowchart LR
  C[Clients] --> CDN[CDN]
  C --> LB[Load balancer / API gateway]
  LB --> S1[Service A]
  LB --> S2[Service B]
  S1 --> Cache[(Cache)]
  S1 --> DB[(Primary DB)]
  DB --> R[(Read replicas)]
  S2 --> Q[[Queue]]
  Q --> W[Workers]
  W --> OBJ[(Object storage)]
```

Narrate as you draw: "A write goes through the gateway to the post service, which stores the row in the database and publishes an event to the queue; the fan-out workers consume it…"

Keep this first version simple. It should work for the stated scale, not for a hypothetical billion users.

> [!REAL] The city map before the street map
> First draw the city's highways and districts (clients, load balancer, services, databases, cache, queue). Street-level detail comes later, only where the interviewer wants to zoom in.

### Step 6: Deep dives (15–20 minutes)
Now improve the design where it matters. Either the interviewer chooses, or you propose: "The two hardest parts are fan-out for celebrity accounts and keeping counters accurate. Shall I start with fan-out?"

Typical deep-dive themes:
- **Scaling the bottleneck:** sharding the hot table, caching the hot read path.
- **Hot spots:** celebrity users, viral content, flash sales.
- **Consistency:** what happens with concurrent updates? Do we need transactions, locks or idempotency?
- **Failure:** what if this service, this database or this whole region goes down?
- **Data growth:** retention, archiving, tiered storage.

For each one, present **options and a choice**: "We could fan out on write or on read. Fan-out on write makes reads cheap but is terrible for accounts with 50M followers, so I'll use a hybrid…"

> [!REAL] The doctor's follow-up questions
> After the overall check-up, a good doctor zooms into the one thing that looks off. The interviewer will pick one component ("how does the feed stay fresh for 100M users?") and that conversation decides your level.

### Wrap-up (2–3 minutes)
Summarise the design in a few sentences, name the remaining risks, and say what you would add next: monitoring, alerting, a multi-region setup, analytics.

## Habits that lift your score

- **Think aloud.** Silence is unscorable.
- **Check in.** "Does this level of detail work, or would you like me to go deeper here?"
- **Start simple, then evolve.** A working simple design you improve is better than a complex one you cannot explain.
- **Use numbers.** "A Redis node handles ~100K ops/s, so three shards give us headroom for the 150K peak."
- **Always give a reason and an alternative.** That is what "trade-off discussion" means.
- **Watch the clock.** If you are 25 minutes in and still on requirements, move.

> [!WARNING] The interviewer's hints are not interruptions
> When they ask "what happens if that cache goes down?", they are steering you towards something they want to grade. Follow the hint.

## A template you can sketch in the first minute

```text
REQUIREMENTS            ESTIMATES
- F1 ...                - DAU, RPS avg/peak
- F2 ...                - R:W ratio
- NFR: latency, avail.  - storage / year
---------------------------------------------
API                     DATA MODEL
---------------------------------------------
HIGH-LEVEL DIAGRAM
---------------------------------------------
DEEP DIVES / TRADE-OFFS / RISKS
```

## Key takeaways

- Requirements → estimates → API → data model → high-level design → deep dives.
- Let the numbers and access patterns justify every component.
- Keep the first diagram simple, then improve it where the interviewer points.
- Spend the most time on deep dives; that is where the hire/no-hire decision is made.
