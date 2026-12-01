```flow
{"title": "Why a late packet is thrown away",
 "nodes": {"you": "🎥 You@0,50", "sfu": "🔀 Media server@45,50", "p1": "👩 Colleague 1@100,8", "p2": "🧑 Colleague 2@100,92"},
 "steps": [
  {"t": "Send once", "s": "You send one video stream to a media server, which forwards it to everyone else.", "go": ["you>sfu: video", ["sfu>p1", "sfu>p2"]]},
  {"t": "A packet is lost", "tag": "problem", "s": "One packet goes missing. Resending it would arrive too late to be useful.", "go": "sfu>p1!: packet 812 lost"},
  {"t": "Skip it", "tag": "idea", "s": "Over UDP, the receiver conceals the gap and moves on. A tiny glitch beats a frozen picture.", "note": {"p1": "glitch, no freeze"}},
  {"t": "Slow connection", "tag": "result", "s": "Colleague 2 is on weak Wi-Fi, so the server forwards a lower-quality layer to them only.", "go": [["sfu>p1: 720p", "sfu>p2: 180p"]], "k": "For live media, fresh beats complete. That's why it uses UDP, forwarding servers and a quality level picked per viewer."}
 ]}
```

Live audio and video travel over UDP, where a late packet is simply skipped instead of re-sent. The system adds a little redundancy, adjusts video quality to the network, smooths out jitter with a short buffer, and routes media through nearby servers that forward each stream without re-encoding it.

> [!REAL] Live TV vs a recorded show
> On a live call, a word that arrives late is useless, so it's skipped. That's why Zoom uses UDP and accepts tiny glitches rather than freezing to wait for lost data.

## Why not TCP?

TCP retransmits every lost packet and holds everything after it until the gap is filled. For a live call, a packet that arrives 300 ms late is useless: the moment has passed. So calls use UDP and handle loss smartly instead.

```mermaid
flowchart LR
  A[Participant A] -- UDP media --> SFU1[Nearest media server]
  SFU1 -- forwards chosen quality --> B[Participant B]
  SFU1 <-- server backbone --> SFU2[Media server, other region]
  SFU2 --> C[Participant C]
  A -. sends several quality layers .-> SFU1
```

## The ideas that make it work

1. **UDP + RTP.** Media packets are timestamped and sequenced so the receiver knows what's missing and when to play what.
2. **Forward error correction (FEC).** Extra recovery data is sent along with the media so a lost packet can be rebuilt without asking for it again. More redundancy when loss is high.
3. **Selective retransmission.** For video, a quick resend request (NACK) is used only if it can still arrive in time; otherwise move on.
4. **Jitter buffer.** Packets arrive unevenly; a short, adaptive buffer reorders and smooths them before playback, trading a few tens of milliseconds of delay for smooth audio.
5. **Packet-loss concealment.** For audio, the codec fills tiny gaps with plausible sound so you hear a smooth voice instead of clicks.
6. **Adaptive bitrate.** Congestion control watches loss and delay and lowers resolution or frame rate before the network chokes. Audio is protected first; video degrades gracefully.
7. **Simulcast / scalable video.** Each sender uploads a few quality layers; the **SFU** (selective forwarding unit) sends each receiver the layer their connection can handle, without decoding or re-encoding. That's cheap and scales to large meetings.
8. **Nearby media servers.** Users connect to the closest data centre; servers relay between regions over well-provisioned backbones. Fallback to TCP/TLS only when UDP is blocked.

## What to say in an interview

> "Media goes over UDP with RTP, protected by FEC and selective NACKs, smoothed by an adaptive jitter buffer, with loss concealment for audio. Congestion control adapts bitrate, and senders use simulcast so an SFU near each user forwards the right quality layer to each receiver without transcoding."

Related: [Networking Fundamentals](#/l/06-networking/fundamentals).
