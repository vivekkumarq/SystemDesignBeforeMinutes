```flow
{"title": "Push for friends, pull for celebrities",
 "nodes": {"fr": "🙂 Friend@0,10", "cel": "⭐ Celebrity@0,90", "fo": "📤 Fan-out workers@40,10", "feeds": "🗃️ Precomputed feeds@80,10", "cp": "🗄️ Celebrity posts@40,90", "you": "📱 You@100,60"},
 "steps": [
  {"t": "Friend posts", "tag": "idea", "s": "A normal account has a few hundred followers. Copy the post ID into each follower's feed right away (fan-out on write).", "go": ["fr>fo: new post", "fo>feeds: add to 300 feeds"]},
  {"t": "Celebrity posts", "tag": "problem", "s": "Copying into 300 million feeds would take ages and waste space.", "go": "cel>cp: new post", "note": {"cp": "stored once"}},
  {"t": "You open the app", "s": "Your feed is mostly ready. Posts from celebrities you follow are fetched now (fan-out on read).", "go": [["feeds>you: friends' posts", "cp>you: celebrity posts"]]},
  {"t": "Merge and rank", "tag": "result", "s": "Both lists are merged and ranked for you.", "note": {"you": "+ranked feed"}, "k": "It's a hybrid: push posts out for normal accounts, pull them in for huge ones."}
 ]}
```

Your feed is mostly built before you open the app. When someone posts, the post ID is pushed into each follower's ready-made timeline in memory. Celebrities are the exception: their posts are mixed in when you load the feed. Scrolling just reads the next page of IDs and fetches cached post details.

> [!REAL] The newspaper delivered to your door
> For normal accounts, new posts are "delivered" to followers' feeds in advance. A celebrity's posts are like a big-city newspaper: you pick it up at the stall when you open the app.

## Push for most, pull for celebrities

```mermaid
flowchart TB
  P[New post] --> C{Author has huge following?}
  C -- no --> F[Fan-out: add post ID to each active follower's timeline]
  C -- yes --> K[Keep only in author's own post list]
  O[User opens feed] --> T[Read their timeline: IDs]
  O --> CEL[Fetch latest posts of followed celebrities]
  T --> MERGE[Merge, rank, hydrate from caches]
  CEL --> MERGE
  MERGE --> PAGE[Return page + cursor]
  PAGE --> PRE[Client prefetches the next page]
```

## The ideas that make it work

1. **Fan-out on write.** Doing the work once at post time (pushing into followers' timelines) makes every read cheap. Reads vastly outnumber posts.
2. **Hybrid for celebrities.** Pushing one post to 100M+ timelines is too slow and wasteful; celebrity posts are pulled at read time and merged.
3. **Timelines hold IDs, not content.** Small lists in memory (e.g. the latest few hundred IDs per user). Details (images, captions, counts) are fetched in batches from caches at read time, so edits and deletes show up correctly.
4. **Ranking on a candidate set.** The feed ranks a few hundred candidates with a model (interest, relationship, recency) rather than scanning everything.
5. **Cursor pagination + prefetching.** The app always has the next page ready before you reach it; images come from a CDN, often preloaded.
6. **Skip inactive users.** Timelines aren't maintained for people who haven't opened the app in weeks; theirs are rebuilt on demand.
7. **Everything cached.** Posts, profiles, counters and images are all served from memory or the edge.

## What to say in an interview

> "Hybrid fan-out: posts from normal accounts are pushed into followers' precomputed timelines in Redis; celebrity posts are pulled and merged at read time. Timelines contain IDs; the feed service hydrates them in batches from caches, ranks the candidates, and paginates with cursors while the client prefetches the next page and images come from the CDN."

Deep version: [Design a Photo-Sharing Service](#/l/10-hld-case-studies/photo-sharing).
