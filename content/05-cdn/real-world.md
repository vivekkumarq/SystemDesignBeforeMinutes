```flow
{"title": "The IPL final on a streaming app",
 "metrics": ["Concurrent viewers", "Origin requests/s"],
 "nodes": {"fans": "👥 Millions of fans@0,50", "e1": "🌍 Edge Mumbai@40,10", "e2": "🌍 Edge Delhi@40,90", "sh": "🛡️ Origin shield@70,50", "o": "🎥 Live encoder@100,0"},
 "steps": [
  {"t": "Video in chunks", "tag": "idea", "s": "Live video is cut into small segments of a few seconds each. Each new segment is a new file.", "go": "o>sh: segment 1023", "m": {"Concurrent viewers": "20M+"}},
  {"t": "Shield fans out", "s": "A shield layer fetches once from the encoder and feeds every edge.", "go": [["sh>e1: seg 1023", "sh>e2: seg 1023"]]},
  {"t": "Millions ask", "s": "Fans everywhere request the same segment within the same few seconds. The edges serve it from memory.", "go": [["fans>e1", "fans>e2"], ["e1>fans", "e2>fans"]]},
  {"t": "Collapse requests", "tag": "fix", "s": "If 10,000 requests arrive before the segment is cached, the edge sends **one** request upstream and makes the rest wait for it.", "note": {"e1": "+1 upstream fetch"}, "go": "e1>sh: one fetch"},
  {"t": "Origin is calm", "tag": "result", "s": "The encoder serves a handful of requests per segment while the CDN serves tens of millions.", "m": {"Origin requests/s": "+a few"}, "k": "For live events, the CDN does almost all the work. Plan capacity per edge, and test before match day."}
 ]}
```

Here is how you would put a CDN in front of a real application, step by step, using an online store with a web app, an API, product images and a few promotional videos as the example.

## Step 1: Classify the traffic

| Content | Example | Cacheable? | TTL / rule |
|---|---|---|---|
| Versioned static assets | `/assets/app.3f9a1c.js` | Yes, forever | `max-age=31536000, immutable` |
| HTML shell | `/`, `/product/42` | Briefly | `s-maxage=60, stale-while-revalidate=300` |
| Product images | `/img/p42/main.webp` | Yes | Long TTL, versioned on change |
| Public API | `GET /api/products?cat=shoes` | Yes, short | `s-maxage=30` |
| Personal API | `GET /api/cart`, `/api/me` | No | `private, no-store` |
| Writes | `POST /api/orders` | Never | Pass through to origin |
| Video | `/video/promo/720p/seg_0042.ts` | Yes | Long TTL; segments never change |

Classifying first prevents the classic mistakes: caching user data, or caching nothing at all.

> [!REAL] Sorting the shop's stock
> A kirana owner sorts stock into "lasts a year" (rice), "lasts a week" (bread) and "must be fresh" (milk). Product images, product pages and the cart are the same three classes for an online store.

## Step 2: Set up origins

```mermaid
flowchart LR
  U[Users] --> CDN[CDN edge]
  CDN -- "/assets, /img, /video" --> B[(Object storage bucket)]
  CDN -- "/, /product/*" --> W[Web servers]
  CDN -- "/api/*" --> A[API load balancer]
```

- Static files and media live in **object storage**, with the bucket private and readable only by the CDN.
- HTML and API traffic go to load balancers in your region(s).
- Path-based routing rules send each prefix to the right origin.

## Step 3: Make the build CDN-friendly

- The build pipeline fingerprints filenames and uploads assets to the bucket **before** deploying the new HTML, so the HTML never references files that don't exist yet.
- Keep old assets for a while after deploy; users with an old HTML page still need them.
- HTML references assets by their hashed names.

## Step 4: Configure cache keys and headers

- Strip marketing parameters (`utm_*`, `gclid`, `fbclid`) from cache keys.
- `Vary: Accept-Encoding` only; serve WebP/AVIF through image optimisation rather than varying on `User-Agent`.
- Make the origin send correct `Cache-Control` per route (the origin is the best place to know what is cacheable). Use CDN rules as a guard rail.

## Step 5: Handle updates

| Change | How it reaches users |
|---|---|
| New JS/CSS deploy | New filenames; nothing to purge |
| Product image replaced | Upload under a new versioned path (`main.v2.webp`) and update the reference; or purge the single URL |
| Price change on product page | HTML TTL of 60 s + `stale-while-revalidate`; for instant updates, purge by **cache tag** (`product-42`) |
| Emergency takedown | Purge the URL or tag immediately |

**Cache tags (surrogate keys):** the origin labels responses (`Surrogate-Key: product-42 category-shoes`). One API call then purges every cached page that mentions product 42, without knowing their URLs.

> [!REAL] Price changed during a sale
> During Big Billion Days, a price drop must show within seconds. Versioned image files stay cached for a year, while the price comes from a short-TTL API or is purged instantly with a tag-based purge.

## Step 6: Secure it

- WAF with managed rules on all routes; rate limits on `/api/login`, `/api/search`.
- Origin accepts only CDN traffic.
- Signed URLs for any paid or private media.
- TLS everywhere; HSTS.

## Step 7: Video specifics

- Transcode videos into multiple bitrates and split into 2–6 second **segments** with a manifest (HLS/DASH).
- Segments are immutable → long TTLs and very high hit ratios.
- Manifests for live streams change constantly → TTL of a second or two, with request collapsing.
- The player switches bitrate based on bandwidth (adaptive bitrate).

> [!REAL] How Netflix ships movies
> Netflix's Open Connect places its own cache servers inside ISPs, including Indian ones, and fills them overnight with the titles people are likely to watch the next day. Most viewing never crosses the open internet.

## Step 8: Observe and iterate

- Dashboard: hit ratio (requests and bytes), origin requests per second, edge TTFB by region, 4xx/5xx by PoP.
- Inspect `X-Cache`/`Age` headers on sample requests after every config change.
- Run real-user monitoring to see actual latency by country.

## Expected results for the example store

| Metric | Before CDN | After |
|---|---|---|
| Origin requests | 100% | ~10–20% (mostly API and writes) |
| Static asset latency (India users, US origin) | 300–800 ms | 20–60 ms |
| Origin egress | All bytes | A few percent |
| Flash-sale spike | Hits origin | Mostly absorbed at edge |

> [!INTERVIEW] Explain it as a request journey
> "A shopper in Pune loads the product page. DNS resolves to the nearest PoP. The HTML is cached at the edge for 60 seconds, assets are cached forever under hashed names, images come from the bucket via the edge in WebP. The add-to-cart call is `no-store` and goes to the API origin. When the merchant changes the price, we purge the `product-42` tag, so pages update within seconds."

## Key takeaways

- Classify every route as forever-cacheable, briefly cacheable or never cacheable.
- Use object storage as the origin for static and media content; route by path.
- Fingerprint assets so deploys need no purges; use cache tags for targeted purges.
- Secure the origin, sign private URLs, and measure hit ratio and edge latency continuously.
