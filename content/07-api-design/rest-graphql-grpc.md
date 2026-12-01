```flow
{"title": "Loading one profile screen, three ways",
 "metrics": ["Round trips from the phone"],
 "nodes": {"app": "📱 Profile screen@0,50", "rest": "🌐 REST API@45,0", "gql": "🧩 GraphQL API@45,50", "be": "🖥️ Backend services@100,50", "grpc": "⚡ Posts service@100,100"},
 "steps": [
  {"t": "REST", "tag": "idea", "s": "One URL per resource: the screen needs `/users/7`, `/users/7/posts` and `/users/7/followers`. Three round trips, each returning more fields than needed.", "go": ["app>rest: /users/7", "app>rest: /users/7/posts", "app>rest: /users/7/followers", "rest>app: 3 responses"], "m": {"Round trips from the phone": "!3"}},
  {"t": "GraphQL", "tag": "idea", "s": "One query asks for exactly the fields the screen shows; the server gathers them.", "go": ["app>gql: { user { name posts(3) followers } }", "gql>be: fetch", "be>gql", "gql>app: exactly that"], "m": {"Round trips from the phone": "+1"}},
  {"t": "gRPC inside", "tag": "idea", "s": "Between backend services, gRPC sends compact binary messages over HTTP/2 with a typed contract. Fast and strict.", "go": ["be>grpc: GetPosts(user=7)", "grpc>be: protobuf"]},
  {"t": "How to choose", "tag": "result", "s": "Public, cache-friendly APIs: REST. Many client screens with different needs: GraphQL. Service-to-service: gRPC.", "k": "They aren't rivals. Plenty of companies use all three, each in the place it fits."}
 ]}
```

REST, GraphQL and gRPC are the three API styles you'll be asked to compare. Each one wins somewhere, and real systems often use all three: REST for public APIs, GraphQL for apps with lots of different screens, gRPC between internal services.

## REST

Resources identified by URLs, manipulated with HTTP methods, usually exchanging JSON.

```http
GET /v1/users/42
GET /v1/users/42/orders?limit=10
```

**Strengths**
- Universal: every language, browser, tool and developer understands it.
- **HTTP caching works naturally** (GETs, ETags, CDNs).
- Simple to debug with curl and browser tools.
- Stateless and easy to put behind load balancers and gateways.

**Weaknesses**
- **Over-fetching:** endpoints return more fields than a screen needs.
- **Under-fetching:** a screen needs data from several endpoints → several round trips (painful on mobile).
- No built-in schema or type contract (OpenAPI adds one).
- JSON is verbose; no native streaming.

> [!REAL] Ordering from a fixed menu
> REST is like a restaurant menu: `/orders`, `/orders/42`, `/menu`. Simple and universal, but you may need several dishes (calls) to get a full meal.

## GraphQL

A single endpoint where the client sends a **query describing exactly the data it wants**, following a typed schema.

```graphql
query {
  user(id: 42) {
    name
    orders(last: 3) { id total items { name } }
  }
}
```

**Strengths**
- **Exactly the data needed, in one round trip**, even across many backend services.
- **Strongly typed schema** with introspection: great tooling, autocomplete and generated types.
- Frontends evolve independently; adding fields doesn't break clients.
- **Subscriptions** for real-time updates.

**Weaknesses**
- **Caching is harder:** everything is a POST to one URL, so HTTP/CDN caching doesn't apply by default (persisted queries help).
- **N+1 problem in resolvers:** resolving `orders` for 50 users can trigger 50 queries. Solved with batching (DataLoader).
- **Expensive queries:** clients can request deeply nested data. You need depth limits, cost analysis and timeouts.
- More complex server, error handling (partial results with an `errors` array and HTTP 200), and monitoring per field.

> [!REAL] A thali you build yourself
> GraphQL lets the client say exactly what it wants on the plate: "order 42's items and the rider's name, nothing else". Facebook built it for mobile apps that needed to fetch exactly the right data in one round trip.

## gRPC

Remote procedure calls over **HTTP/2** using **Protocol Buffers** for compact binary messages and a contract defined in `.proto` files.

```protobuf
service OrderService {
  rpc GetOrder (GetOrderRequest) returns (Order);
  rpc StreamOrderUpdates (OrderId) returns (stream OrderUpdate);
}
message GetOrderRequest { int64 id = 1; }
```

**Strengths**
- **Fast and compact:** binary encoding, HTTP/2 multiplexing, low overhead.
- **Strict contracts** and generated client/server code in many languages.
- **Streaming:** client, server and bidirectional streaming built in.
- Deadlines, cancellation and metadata are first-class.

**Weaknesses**
- **Limited browser support** (needs gRPC-Web and a proxy).
- Binary payloads are not human-readable; debugging needs tools.
- Less friendly for public third-party APIs.
- Requires HTTP/2 end to end; some proxies and load balancers need configuration to balance per request.

> [!REAL] The kitchen intercom
> Inside the restaurant, staff don't fill out forms; they use a quick, strict intercom protocol. gRPC is that intercom between services: fast, binary and strongly typed. Google built it from its internal RPC system.

## Side by side

| | REST | GraphQL | gRPC |
|---|---|---|---|
| Transport | HTTP/1.1 or 2 | HTTP (usually POST) | HTTP/2 |
| Payload | JSON (usually) | JSON | Protocol Buffers (binary) |
| Contract | Optional (OpenAPI) | Required schema | Required `.proto` |
| Data shape | Server decides | Client decides | Server decides (per method) |
| Round trips for complex screens | Many | One | Depends on API design |
| HTTP/CDN caching | Excellent | Hard | Not applicable |
| Streaming | No (use SSE/WebSocket) | Subscriptions | Native, bidirectional |
| Browser support | Native | Native | Via gRPC-Web |
| Performance | Good | Good (server cost varies) | Best |
| Best for | Public APIs, simple CRUD, cacheable reads | Complex UIs, many clients, aggregating services | Internal microservice calls, low latency, streaming |

## How to choose

- **Public API for third parties?** REST. Everyone can use it and it caches well.
- **Mobile and web apps with complex screens pulling from many services?** GraphQL (often as a gateway or BFF over internal services).
- **High-volume service-to-service calls, polyglot microservices, streaming?** gRPC.
- **Real-time push to browsers?** None of them alone; add WebSockets or SSE (or GraphQL subscriptions).

```mermaid
flowchart LR
  Partners -->|REST| GW[API gateway]
  Apps[Web & mobile apps] -->|GraphQL| BFF[GraphQL BFF]
  GW -->|gRPC| S1[Order svc]
  BFF -->|gRPC| S1
  BFF -->|gRPC| S2[User svc]
  BFF -->|gRPC| S3[Catalogue svc]
```

> [!INTERVIEW] Avoid tribalism
> "We expose REST to partners because it's universal and cacheable. Our own apps use a GraphQL BFF so each screen gets its data in one round trip. Behind that, services talk gRPC for low latency and strict contracts, with deadlines propagated on every call."

> [!REAL] Who is calling?
> Public partners integrating with your API: REST. Your own mobile app with complex screens: GraphQL. Service-to-service calls inside the data centre: gRPC.

## Key takeaways

- REST: universal, cacheable, simple; risks over- and under-fetching.
- GraphQL: client-shaped queries and a typed schema; watch caching, N+1 and query cost.
- gRPC: fast binary RPC with streaming and contracts; best internally.
- Use each where it fits; combining them is normal.
