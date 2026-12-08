```flow
{"title": "Five ways a cache and database cooperate",
 "nodes": {"app": "🖥️ App@0,50", "c": "⚡ Cache@50,10", "db": "🗄️ Database@100,60"},
 "steps": [
  {"t": "Cache-aside", "tag": "idea", "s": "The app checks the cache; on a miss it reads the database and fills the cache itself. The most common pattern.", "go": ["app>c: get", "c>app: miss", "app>db: read", "db>app: row", "app>c: set"]},
  {"t": "Read-through", "s": "The app only talks to the cache; on a miss the cache loads from the database itself.", "go": ["app>c: get", "c>db: load", "db>c: row", "c>app: value"]},
  {"t": "Write-through", "s": "Writes go to the cache, which writes to the database before saying ok. Always fresh, but writes are slower.", "go": ["app>c: write", "c>db: write", "db>c: ok", "c>app: ok"]},
  {"t": "Write-back", "tag": "problem", "s": "The cache says ok at once and flushes to the database later in batches. Very fast, but a cache crash loses those writes.", "go": ["app>c: write", "c>app: ok", "c>db: batch later"], "note": {"c": "!unsaved writes"}},
  {"t": "Write-around", "tag": "result", "s": "Writes go straight to the database and skip the cache. Good for data that's rarely read back soon, such as logs.", "go": ["app>db: write", "db>app: ok"], "k": "What most systems actually do: cache-aside for reads, and delete the cached key whenever the data is written."}
 ]}
```

Every caching setup has to answer two questions. On a read, who loads the cache? On a write, how do the cache and the database stay in step? There are five standard patterns. Most systems use cache-aside for reads and pick a write pattern for each type of data.

## Read strategies

### Cache-aside (lazy loading)
The application talks to both the cache and the database.

```mermaid
sequenceDiagram
  participant App
  participant Cache
  participant DB
  App->>Cache: GET product:42
  alt hit
    Cache-->>App: value
  else miss
    Cache-->>App: (nothing)
    App->>DB: SELECT ... WHERE id = 42
    DB-->>App: row
    App->>Cache: SET product:42 value EX 600
  end
```

```java
Product get(long id) {
    Product p = cache.get("product:" + id);
    if (p != null) return p;                 // hit
    p = db.findProduct(id);                  // miss → load
    if (p != null) cache.set("product:" + id, p, Duration.ofMinutes(10));
    return p;
}
```

- **Pros:** only data that is actually requested gets cached; a cache failure degrades to slower reads, not errors; simple and flexible.
- **Cons:** the first request for each key is slow (a miss costs three steps); data can be stale until TTL or invalidation; the app carries the caching logic.
- **The default choice** for most read-heavy services.

> [!REAL] Checking the fridge before going to the shop
> You check the fridge for milk. Not there? You buy it and put some in the fridge for next time. The app checks the cache, goes to the database on a miss, then fills the cache.

### Read-through
The application only talks to the cache. On a miss, **the cache itself** loads from the database (via a configured loader) and stores the result.

- **Pros:** cleaner application code; loading logic in one place; easy to add request coalescing so only one load happens per key.
- **Cons:** needs a cache library or product that supports loaders; same first-request penalty as cache-aside.

Cache-aside and read-through behave the same from the data's point of view. The difference is *who* fetches on a miss.

> [!REAL] The library's front desk
> You ask the desk for a book; if it isn't on the shelf behind them, *they* go to the store room and fetch it. The cache itself loads from the database; the app only talks to the cache.

Here is cache-aside running live. Push the traffic up, change the TTL, flush the cache, and watch what the database has to absorb.

```sim
caching
```

## Write strategies

### Write-through
Every write goes to the cache **and** the database synchronously, before the write is acknowledged.

```mermaid
sequenceDiagram
  participant App
  participant Cache
  participant DB
  App->>Cache: write
  Cache->>DB: write (synchronously)
  DB-->>Cache: ok
  Cache-->>App: ok
```

- **Pros:** the cache is always up to date for written keys; reads after writes are fresh.
- **Cons:** every write pays both latencies; data written but never read still fills the cache (pair it with a TTL).
- **Use for:** data read soon after it is written, where freshness matters, e.g. user settings.

> [!REAL] Writing in both diaries at once
> Every time you note an expense, you write it in your diary and the shared family diary at the same moment. Both are always in sync, but every entry takes twice as long.

### Write-behind (write-back)
Writes go to the cache and are acknowledged immediately; the cache flushes them to the database **asynchronously**, often batched.

- **Pros:** very fast writes; batching and coalescing reduce database load (100 updates to one counter become one write).
- **Cons:** **risk of data loss** if the cache fails before flushing; the database lags behind; harder to reason about ordering.
- **Use for:** high-volume, loss-tolerant data: view counters, likes, analytics, game scores with periodic persistence.

> [!REAL] Jotting it now, filing it tonight
> The shopkeeper notes sales on a slate all day and copies them into the ledger at night. Fast during the day, but if the slate is wiped before then, the sales are lost.

### Write-around
Writes go straight to the database, skipping the cache. The cache gets the data only when it is read (via cache-aside), and the old cached entry is usually **deleted** on write.

- **Pros:** the cache is not flooded with data that is written but rarely read.
- **Cons:** the first read after a write is a miss.
- **Use for:** write-heavy data that is rarely re-read soon, such as logs, or large uploads.

> [!REAL] Not shelving books nobody asked for
> New books go straight to the store room, not the front display. They get displayed only once someone asks for them. Writes skip the cache; only reads fill it.

## Comparison

| Strategy | Read latency | Write latency | Freshness | Data-loss risk | Typical use |
|---|---|---|---|---|---|
| Cache-aside | Miss penalty once | DB only (+ delete key) | TTL / invalidation | None | Default for reads |
| Read-through | Miss penalty once | — | TTL / invalidation | None | Library-managed caches |
| Write-through | Fast | Higher (cache + DB) | High | None | Read-after-write data |
| Write-behind | Fast | Lowest | Cache fresh, DB lags | **Yes** | Counters, metrics |
| Write-around | Miss after write | DB only | Fresh on next load | None | Write-heavy, rarely read |

## The most common production combination

**Cache-aside for reads + update the database, then delete the cache key on writes.**

```java
void updateProduct(Product p) {
    db.update(p);                      // 1. source of truth first
    cache.delete("product:" + p.id()); // 2. next read reloads fresh data
}
```

Why **delete** rather than **set** the new value? If two writers race, "set" can leave the older value in cache permanently. Deleting forces a reload from the database. A small race still exists (a slow reader can put an old value back right after the delete), which is why TTLs stay as a safety net and some teams delete twice with a short delay. See [Cache Invalidation Strategies](#/l/04-caching/invalidation).

> [!WARNING] Order matters
> Deleting the cache *before* updating the database opens a wider race: another request can miss, read the old row, and re-cache it before your update lands. Update the database first, then invalidate.

> [!INTERVIEW] Mix strategies by data type
> "Product details: cache-aside with delete-on-write and a 10-minute TTL. View counts: increment in Redis and flush to the database every 30 seconds (write-behind), since losing a few views is acceptable. Payments: no cache at all on the write path."

## Key takeaways

- Cache-aside: the app loads on a miss. Read-through: the cache loads on a miss.
- Write-through keeps the cache fresh at the cost of write latency.
- Write-behind is fastest but can lose data; use it only for loss-tolerant data.
- Write-around avoids polluting the cache with rarely read writes.
- Default: cache-aside + update DB then delete key + TTL.
