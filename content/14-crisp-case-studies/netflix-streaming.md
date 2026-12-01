```flow
{"title": "The movie is already in your town",
 "nodes": {"tv": "📺 Your TV@0,50", "ctl": "☁️ Control plane (cloud)@50,0", "box": "📦 Cache box in your ISP@50,100", "org": "🏛️ Netflix storage@100,50"},
 "steps": [
  {"t": "Overnight fill", "tag": "idea", "s": "During quiet hours, popular titles are copied onto cache boxes inside internet providers' networks.", "go": "org>box: tonight's popular titles"},
  {"t": "Press Play", "s": "The TV asks the cloud control plane, which checks your account and picks the best nearby box.", "go": ["tv>ctl: play", "ctl>tv: stream from box 17"]},
  {"t": "Stream locally", "tag": "result", "s": "Video segments come from the box a few milliseconds away, not across the ocean.", "go": [["tv>box: segment", "box>tv: video"]], "note": {"box": "+hit"}},
  {"t": "Quality adapts", "s": "If your connection dips, the player picks lower-bitrate segments for a while.", "go": "tv>box: next segment @ 720p", "k": "Control in the cloud, bytes from the edge, prefilled off-peak."}
 ]}
```

By the time you press Play, the video is usually already on a server inside or next to your internet provider, stored in many qualities. The player starts with a small, low-quality piece and steps up the quality as its buffer fills, so playback starts in about a second.

> [!REAL] The movie is already in your town
> When you press Play, the film is not coming from the US; it's usually on a Netflix box sitting inside your internet provider's network, a few milliseconds away.

## Where the bytes come from

```mermaid
flowchart LR
  ORIGIN[(Origin: all encodes)] -- off-peak pre-positioning --> OCA[Cache appliances inside ISPs / IXPs]
  APP[Player] -- 1 which server? --> CTRL[Control plane: steering]
  CTRL -- best nearby cache --> APP
  APP -- 2 manifest + first segments --> OCA
```

## The ideas that make it work

1. **Content placed before you ask.** A purpose-built CDN puts cache servers inside ISPs and at internet exchange points. Overnight, popular titles (predicted per region) are pre-positioned there. Your stream travels a very short distance.
2. **Control plane vs data plane.** Cloud services handle browsing, recommendations and choosing which cache to use; the cache servers only stream bytes. The steering service picks the best nearby cache based on health, load and network proximity.
3. **Per-title (and per-scene) encoding.** Encoding settings are optimised for each title's complexity: a simple cartoon needs far fewer bits than an action film for the same visual quality. Many bitrate and resolution "ladders", plus efficient codecs.
4. **Adaptive bitrate with a fast start.** The player begins with a lower bitrate to fill the buffer quickly, then steps up as measured throughput allows; it steps down before the buffer runs dry.
5. **Short segments and prefetching.** Segments of a few seconds; the first segments can be prefetched when you hover on a title or when the next episode is likely.
6. **Fast connection setup.** Nearby servers, reused connections and modern TLS minimise handshake time.
7. **Resilience.** If a cache fails mid-stream, the player switches to another source and keeps going from its buffer.

## What to say in an interview

> "Titles are encoded per title into many bitrate/resolution rungs and pre-positioned overnight onto cache appliances inside ISPs. The control plane steers each player to the best nearby cache; the player starts at a modest bitrate to fill the buffer fast and adapts per segment. Separating the cloud control plane from the edge data plane is what makes both scale."

Related: [CDN Fundamentals](#/l/05-cdn/fundamentals).
