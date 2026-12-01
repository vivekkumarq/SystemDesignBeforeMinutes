```flow
{"title": "Who keeps the cache filled?",
 "nodes": {"app": "🖥️ App@0,50", "c": "⚡ Cache@50,10", "db": "🗄️ Database@100,60"},
 "steps": [
  {"t": "Read-through miss", "tag": "idea", "s": "**Read-through:** the app asks only the cache. On a miss, the cache itself loads from the database.", "go": ["app>c: get p:42", "c>db: load", "db>c: row", "c>app: value"]},
  {"t": "Read-through hit", "s": "Later reads are served from memory. Data enters the cache only when someone asks for it.", "go": ["app>c: get p:42", "c>app: hit"]},
  {"t": "Write-through", "tag": "idea", "s": "**Write-through:** every write goes through the cache to the database, so the cache is never stale, but each write pays both costs.", "go": ["app>c: set p:42", "c>db: write", "db>c: ok", "c>app: ok"]},
  {"t": "Together", "tag": "result", "s": "Combined, reads are fast and the cache is always current. The cost: slower writes, and a cache full of data nobody may read.", "k": "Read-through fixes cold reads; write-through fixes staleness. Many systems pair read-through with delete-on-write instead."}
 ]}
```

**The short version:** read-through decides how the cache gets filled on a **read miss**; write-through decides how the cache stays fresh on a **write**. They solve different halves of the problem and are often used together.

## Read-through

On a miss, **the cache itself** loads the value from the database (via a configured loader), stores it and returns it.

```mermaid
sequenceDiagram
  participant App
  participant Cache
  participant DB
  App->>Cache: get(42)
  Cache->>DB: load(42) on miss
  DB-->>Cache: row
  Cache-->>App: value (and keeps it)
```

- Only data that is actually requested is cached (lazy).
- The first read of each key pays the miss penalty.
- Data can be stale until TTL or invalidation.
- App code stays clean; loading logic is centralised (and can coalesce concurrent misses).

> [!REAL] The librarian fetches it
> You ask the librarian; if the book isn't at the desk, she fetches it from the stacks and keeps a copy at the desk.

## Write-through

On a write, the value is written to the cache **and** the database synchronously before the write is acknowledged.

```mermaid
sequenceDiagram
  participant App
  participant Cache
  participant DB
  App->>Cache: put(42, v)
  Cache->>DB: write(42, v)
  DB-->>Cache: ok
  Cache-->>App: ok
```

- The cache is fresh for written keys; a read right after a write hits.
- Each write pays cache + database latency.
- Cache fills with written data even if nobody reads it (use TTLs).
- On its own it doesn't help keys that were never written through the cache, so it's usually combined with read-through or cache-aside.

> [!REAL] Updating the desk and the stacks together
> Whenever a book is returned, the librarian updates both the desk copy and the stacks record before saying "done".

## Side by side

| | Read-through | Write-through |
|---|---|---|
| Triggered by | Read miss | Every write |
| Main benefit | Simple lazy loading | Fresh cache after writes |
| Main cost | First-read latency, staleness | Slower writes, cache pollution |
| Staleness | Until TTL/invalidation | Low for written keys |
| Best for | Read-heavy data | Data read soon after being written |

## Using them together

**Read-through + write-through** gives a cache that is filled lazily on reads and kept fresh on writes, so reads almost never see stale data for keys that change through the cache. The cost is slower writes.

Alternatives for the write side:
- **Write-around + delete-on-write** (with cache-aside/read-through): cheaper writes; next read reloads. The most common production choice.
- **Write-behind:** fastest writes, risk of loss.

See [Read & Write Caching Strategies](#/l/04-caching/read-write-strategies) for all five patterns.

> [!INTERVIEW] Decide by the read-after-write pattern
> "User settings are read right after they're changed, so I'd use write-through to keep the cache fresh. Product catalogue entries change rarely and are read constantly, so read-through with a TTL plus delete-on-update is enough and keeps writes cheap."

## Key takeaways

- Read-through: cache loads on miss. Write-through: cache updated synchronously on write.
- They address different moments and combine naturally.
- Write-through costs write latency; read-through costs first-read latency.
- Delete-on-write with lazy loading is the cheaper common alternative.
