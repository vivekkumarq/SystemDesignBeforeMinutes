```flow
{"title": "Placing an order: wait, retry, or hand it off",
 "nodes": {"app": "📱 App@0,50", "api": "🖥️ Order service@38,50", "pay": "💳 Payment service@92,8", "q": "📨 Queue@70,92", "mail": "✉️ Email worker@100,60"},
 "steps": [
  {"t": "Synchronous call", "tag": "idea", "s": "The order service calls payment and **waits** for the answer before replying. Simple, but the user waits for both.", "go": ["app>api: place order", "api>pay: charge ₹450", "pay>api: ok", "api>app: confirmed"]},
  {"t": "Slow dependency", "tag": "problem", "s": "Payment is having a bad minute. Without a timeout, the order service's threads all pile up waiting.", "go": "api>pay!: no reply…", "note": {"pay": "!slow"}},
  {"t": "Timeout + retry", "tag": "fix", "s": "Give up after 2 seconds and retry with backoff. The same idempotency key makes sure the card is charged once.", "go": ["api>pay!: timeout 2s", "api>pay: retry (key abc)", "pay>api: ok (already done)"]},
  {"t": "Asynchronous", "tag": "idea", "s": "The receipt email doesn't need to block the user. Drop an event on a queue and reply at once.", "go": [["api>q: order.placed", "api>app: confirmed"], "q>mail: send receipt"]},
  {"t": "Push to the client", "tag": "result", "s": "When a rider is assigned, the server pushes it over an open WebSocket instead of the app asking every few seconds.", "go": "api>app: rider assigned", "k": "Sync when you need the answer now; async when you don't. Every remote call needs a timeout."}
 ]}
```

Services and clients have to talk to each other. The choice of **how** (request/response or events, synchronous or asynchronous, which protocol) shapes latency, coupling and failure behaviour more than almost any other decision.

## Synchronous vs asynchronous communication

### Synchronous (request/response)
The caller sends a request and waits for the answer.

- **Pros:** simple mental model; immediate result; easy error handling.
- **Cons:** **temporal coupling**: if the callee is slow or down, the caller is slow or fails too. Latency adds up along call chains, and availability multiplies down (see [High Availability](#/l/02-scalability/availability)).
- **Use for:** queries the user is waiting for, and operations that need an immediate answer ("is this card valid?").

> [!REAL] A phone call
> You call and wait on the line until you get an answer. If the other person is slow, you're stuck holding the phone.

### Asynchronous (messaging / events)
The caller publishes a message and moves on; a consumer processes it later.

- **Pros:** decoupled in time; absorbs spikes; the producer survives consumer downtime; easy to add new consumers.
- **Cons:** eventual consistency; harder debugging and tracing; you need idempotent consumers, retries and dead-letter handling.
- **Use for:** side effects (emails, notifications, indexing), workflows spanning services, high-volume ingestion.

```mermaid
flowchart LR
  subgraph Sync
    A1[Order service] -->|HTTP call, waits| B1[Payment service]
  end
  subgraph Async
    A2[Order service] -->|OrderPlaced event| Q[[Broker]]
    Q --> B2[Email service]
    Q --> C2[Analytics]
    Q --> D2[Inventory]
  end
```

> [!REAL] A WhatsApp message
> You send a message and get on with your day; the reply comes when it comes. Services that talk via queues work the same way.

## Communication patterns

| Pattern | Description | Example |
|---|---|---|
| **Request/response** | Ask and wait | REST/gRPC call |
| **Fire-and-forget** | Send, don't wait for a result | Logging, metrics |
| **Point-to-point queue** | Each message processed by one consumer | Job queue for image resizing |
| **Publish/subscribe** | Each message delivered to every subscriber group | `OrderPlaced` to email, analytics, inventory |
| **Request/reply over messaging** | Async request with a reply queue and correlation ID | Long-running jobs |
| **Streaming** | Continuous flow of messages over one connection | Live prices, logs, LLM token streaming |

More detail in [Message Queue Patterns](#/l/08-distributed/message-queues).

## Real-time client communication

How does the server tell the client something changed?

### Short polling
The client asks every N seconds: "anything new?"
- Simple, works everywhere; wasteful (most responses are empty) and adds up to N seconds of delay.

> [!REAL] "Are we there yet?"
> A child asks every minute, "Are we there yet?" Most answers are "no", and each question costs effort. Short polling is checking the server every few seconds.

### Long polling
The client asks; the server **holds** the request open until there is data or a timeout, then the client immediately asks again.
- Near-real-time with plain HTTP; each update still costs a new request; holding many open requests needs an async server.

> [!REAL] "Tell me when we're there"
> The child asks once and the parent answers only when they arrive (or after a while, "not yet, ask again"). Fewer wasted questions.

### Server-Sent Events (SSE)
One long-lived HTTP response through which the server streams events.
- Simple, automatic reconnection, works through most proxies; **one direction only** (server → client); text only.
- Great for notifications, live feeds, progress updates and streaming AI responses.

> [!REAL] A live cricket commentary feed
> The server keeps talking and you just listen: score updates, ball by ball. One direction, server to client. Good for live scores and notifications.

### WebSocket
A full-duplex, persistent connection upgraded from HTTP.
- Low-latency messages in both directions; ideal for chat, multiplayer, collaborative editing, trading UIs.
- Stateful connections complicate scaling: you need connection-aware routing, a way to deliver a message to whichever server holds the recipient's connection (pub/sub between servers), heartbeats, and reconnection with resume.

> [!REAL] A phone call that stays open
> Both sides can talk at any time on the same open line. Chat apps, multiplayer games and collaborative editors use WebSockets.

### Webhooks
Server-to-server push: when something happens, your server POSTs to a URL the other party registered.
- Used by payment providers, Git hosts, SaaS integrations.
- Needs signatures (HMAC) for authenticity, retries with backoff, idempotent receivers and a way to replay missed events.

| | Direction | Latency | Overhead | Best for |
|---|---|---|---|---|
| Short polling | Client pulls | Up to interval | High | Rare updates, simplicity |
| Long polling | Client pulls (held) | Low | Medium | Fallback for real-time |
| SSE | Server → client | Low | Low | Feeds, notifications, streaming text |
| WebSocket | Both ways | Lowest | Low per message, stateful | Chat, games, collaboration |
| Webhook | Server → server | Low | Low | Integrations between systems |

See also [Short Polling vs Long Polling vs Webhooks](#/l/09-tradeoffs/polling-vs-webhooks).

> [!REAL] "Call me when it's ready"
> You leave your number at the tailor and he calls when the suit is ready. Razorpay calls your server's webhook URL when a payment succeeds, instead of you asking every few seconds.

## Protocol choices between services

- **REST over HTTP/JSON:** universal, human-readable, cache-friendly; default for public APIs.
- **gRPC (HTTP/2 + Protocol Buffers):** compact, fast, strongly typed contracts, streaming; great between internal services.
- **GraphQL:** clients ask for exactly the fields they need; great for complex UIs aggregating many sources.
- **Message brokers** (Kafka, RabbitMQ, SQS): asynchronous communication.

Compared in detail in [REST vs GraphQL vs gRPC](#/l/07-api-design/rest-graphql-grpc).

## Making calls robust

Whatever the protocol:
- **Timeouts** on every call, shorter than the caller's own deadline. Propagate deadlines down the chain.
- **Retries** with exponential backoff and jitter, only for idempotent operations.
- **Idempotency keys** for operations with side effects.
- **Circuit breakers and bulkheads** so a failing dependency doesn't drag everything down.
- **Backpressure:** bounded queues and rate limits so a fast producer can't overwhelm a slow consumer.

> [!INTERVIEW] Choosing sync vs async
> "Placing an order calls payment authorisation synchronously because the user needs the result. Everything after that (confirmation email, inventory update, analytics, recommendations) is triggered by an `OrderPlaced` event, so a slow email provider can never slow down checkout."

## Key takeaways

- Synchronous calls are simple but couple availability and latency; async decouples at the cost of eventual consistency.
- Pick the real-time mechanism by direction and frequency: polling, long polling, SSE, WebSocket, webhooks.
- REST for public APIs, gRPC internally, GraphQL for flexible client queries, brokers for async.
- Timeouts, retries with jitter, idempotency and circuit breakers apply to every call.
