```flow
{"title": "Why a 2-hour video is ready in minutes",
 "metrics": ["Processing time"],
 "nodes": {"cr": "🎬 Creator@0,50", "up": "⬆️ Upload service@30,50", "split": "✂️ Splitter@60,50", "w1": "⚙️ Worker@95,0", "w2": "⚙️ Worker@100,50", "w3": "⚙️ Worker@95,100"},
 "steps": [
  {"t": "Upload in chunks", "s": "The file arrives in resumable chunks and is saved as the original.", "go": "cr>up: chunks"},
  {"t": "One worker?", "tag": "problem", "s": "Transcoding the whole video on one machine, quality by quality, would take hours.", "go": "up>split: 2 h video", "m": {"Processing time": "!hours"}},
  {"t": "Cut into pieces", "tag": "fix", "s": "The splitter cuts the video into short pieces at keyframes, like parts on an assembly line.", "note": {"split": "720 pieces"}},
  {"t": "In parallel", "s": "Hundreds of workers transcode different pieces into every quality at the same time.", "go": [["split>w1: pieces 1–240", "split>w2: 241–480", "split>w3: 481–720"]], "m": {"Processing time": "+minutes"}},
  {"t": "Publish", "tag": "result", "s": "Finished segments are listed in a manifest; low qualities can go live first while 4K finishes.", "go": [["w1>up: done", "w2>up: done", "w3>up: done"]], "k": "Split the work, run it in parallel, publish progressively."}
 ]}
```

**In one line:** uploads go in chunks straight to storage, get split and transcoded in parallel into many small segments at several qualities, and are served from caches close to viewers, so no single machine ever handles a whole video or a whole audience.

> [!REAL] A factory assembly line
> The upload is cut into pieces, and many workers process the pieces at the same time, like an assembly line, instead of one worker building the whole car.

## The flow

```mermaid
flowchart LR
  U[Creator] -- resumable chunks --> S[(Object storage)]
  S -- event --> Q[[Job queue]]
  Q --> P[Split into pieces]
  P --> E1[Encode piece 1] & E2[Encode piece 2] & E3[Encode piece N]
  E1 & E2 & E3 --> M[Assemble segments + manifests]
  M --> CDN[Global CDN + ISP caches]
  CDN --> V[Viewers]
```

## The ideas that make it work

1. **Chunked, resumable uploads.** A dropped connection only costs one chunk. The bytes go directly to storage, not through web servers.
2. **Parallel transcoding.** A 2-hour video is cut into short pieces that hundreds of workers encode at once, then stitched. Processing time depends on piece length, not video length.
3. **Many renditions.** Each video becomes several resolutions and codecs, so phones on 3G and TVs on fibre both play smoothly.
4. **Segments + adaptive bitrate.** Videos are stored as 2–6 second segments listed in a manifest; players switch quality segment by segment as bandwidth changes.
5. **Caching near viewers.** Segments never change, so CDNs and caches inside internet providers keep popular ones close to users. Most views never reach the origin.
6. **Effort follows popularity.** New and long-tail videos get fast, cheap encodes; videos that become popular are re-encoded with heavier, more efficient settings, because bandwidth saved × millions of views pays for it.
7. **Asynchronous everything else.** Thumbnails, captions, copyright matching and view counting happen in separate pipelines, so the upload and play paths stay fast.

## What to say in an interview

> "Chunked resumable uploads to object storage; an event kicks off a DAG that splits the video and transcodes the pieces in parallel into multiple bitrates as short segments with HLS/DASH manifests; segments are immutable, so they're cached aggressively on a multi-tier CDN; encoding effort scales with popularity; counts and analytics flow through streams."

Deep version: [Design a Video Streaming Platform](#/l/10-hld-case-studies/video-streaming).
