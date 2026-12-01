```flow
{"title": "When one app becomes many",
 "nodes": {"u": "📱 Users@0,50", "m": "🏛️ Monolith@45,50", "gw": "🚪 Gateway@45,50", "os": "🧾 Orders@95,0", "ps": "💳 Payments@100,50", "ns": "🔔 Notifications@95,100"},
 "steps": [
  {"t": "Monolith", "tag": "idea", "s": "One codebase, one deploy, one database. Calls between modules are plain function calls. Perfect for a small team.", "go": ["u>m: everything", "m>u: response"]},
  {"t": "Growing pains", "tag": "problem", "s": "50 engineers ship to one app. A memory leak in reports takes checkout down too, and every release needs everyone's sign-off.", "note": {"m": "!one bug, all down"}},
  {"t": "Split by business area", "tag": "fix", "s": "Orders, payments and notifications become separate services, each with its own data and deploys.", "hide": "m", "add": "gw", "go": ["u>gw", ["gw>os", "gw>ps", "gw>ns"]]},
  {"t": "Scale what's busy", "s": "On sale day only payments needs 10× capacity, and only payments is scaled.", "note": {"ps": "+scaled to ×10"}, "go": [["gw>ps", "gw>ps"]]},
  {"t": "New costs", "tag": "result", "s": "Function calls became network calls that can time out, and one request now crosses several services. You need tracing, retries and careful data ownership.", "go": "os>ps!: timeout", "k": "Start with a well-structured monolith. Split when team size or scaling needs make it worth the operational cost."}
 ]}
```

A monolith is one application that you build, test and deploy as a single unit. It's simple to run, but it gets harder to work on as the team grows. Microservices split the system into services that are deployed separately, which lets big teams move independently, at the price of all the problems distributed systems bring.

## Side by side

| | Monolith | Microservices |
|---|---|---|
| Deployment | One unit | Many independent units |
| Development speed (small team) | Fast | Slower: more plumbing |
| Development speed (many teams) | Slows: coordination, merge conflicts, shared releases | Teams ship independently |
| Scaling | Scale the whole app | Scale each service separately |
| Data | One shared database, easy transactions | Database per service; sagas and events for consistency |
| Calls between parts | In-process function calls | Network calls: latency, failures, retries |
| Testing | Simpler end-to-end | Contract tests, harder integration |
| Operations | One thing to monitor | Service discovery, tracing, many pipelines |
| Failure isolation | One bug can crash everything | Failures can be contained (with bulkheads/circuit breakers) |
| Technology choice | One stack | Per service (use sparingly) |

## Why microservices exist

They are mainly a solution to an **organisational** problem: letting many teams work and release independently without stepping on each other (Conway's Law: systems mirror the communication structure of the organisations that build them). Technical benefits such as independent scaling and fault isolation are real but secondary for most companies.

> [!REAL] A joint family vs separate homes
> A joint family shares one kitchen: cheap and simple, but every decision needs everyone. Separate homes let each family decide independently, but now you have five electricity bills. Amazon split its monolith so hundreds of teams could ship without waiting for each other.

## The costs people underestimate

- **Network unreliability:** every call can be slow or fail; you need timeouts, retries, circuit breakers.
- **Distributed data:** no joins across services; no ACID transactions across them; sagas, outboxes and eventual consistency instead.
- **Observability:** distributed tracing becomes mandatory.
- **Operational overhead:** CI/CD per service, versioned APIs, service discovery, security between services.
- **The distributed monolith trap:** services that must be deployed together, share a database or call each other synchronously in long chains have all the costs and none of the benefits.

> [!REAL] Five homes, five problems
> Every separate service needs its own deployment, monitoring, on-call and network calls that can fail. Segment and Amazon Prime Video have both written about moving pieces *back* into fewer services to cut that cost.

## The modular monolith: often the best start

A single deployable application with **strong internal module boundaries**: each module owns its data (separate schemas), exposes an internal API and hides its internals. You get monolith simplicity now, and the option to extract a module into a service later when there's a real reason.

```mermaid
flowchart TB
  subgraph Monolith["Modular monolith (one deploy)"]
    O[Orders module] --- P[Payments module]
    O --- C[Catalogue module]
    O --- U[Users module]
  end
  Monolith -. extract when needed .-> S1[Payments service]
```

> [!REAL] One house, separate rooms
> One building, but each family has its own room with a door. Clean boundaries without the overhead of separate houses. Shopify runs one of the largest Rails modular monoliths.

## When to move to microservices

- Several teams are blocked by each other's releases.
- Parts of the system have very different scaling or reliability needs (e.g. a search or media pipeline vs an admin backend).
- A component needs different technology or isolation (compliance, PCI scope for payments).
- You have the platform maturity: automated deploys, monitoring, tracing, on-call.

Extract services **along domain boundaries** (bounded contexts), one at a time, typically with the **strangler fig** pattern, and give each its own data.

> [!INTERVIEW] Avoid dogma
> "For a new product with one team I'd build a modular monolith with clear module boundaries and separate schemas. We'd extract a service only when a module needs independent scaling, a separate team, or isolation. Payments might come first for PCI scope. Going microservices on day one would mostly buy us network failures and operational load."

## Key takeaways

- Monoliths are simpler and faster for small teams; microservices help many teams ship independently.
- Microservices bring network failures, distributed data and operational cost.
- A modular monolith keeps options open.
- Split along domain boundaries, one service at a time, when there's a concrete reason.
