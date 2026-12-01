```flow
{"title": "Two patterns that solve different problems",
 "nodes": {"c": "📱 Client@0,50", "w": "✏️ Write model@38,8", "r": "📖 Read model@38,92", "ev": "📨 Event stream@72,50", "inv": "📦 Inventory service@100,8"},
 "steps": [
  {"t": "CQRS: commands", "tag": "idea", "s": "**CQRS** splits writes from reads. Commands go to a write model that enforces the rules.", "go": ["c>w: PlaceOrder", "w>ev: OrderPlaced"]},
  {"t": "CQRS: views", "s": "Events update read models shaped for each screen, so queries are fast and simple.", "go": ["ev>r: update 'my orders'", "c>r: my orders?", "r>c: ready-made view"]},
  {"t": "Saga: across services", "tag": "idea", "s": "A **saga** is about a business process across services: the same event triggers the next step elsewhere.", "go": ["ev>inv: reserve stock", "inv>ev: StockReserved"]},
  {"t": "Saga: undo", "tag": "problem", "s": "If a later step fails, compensating events undo earlier ones.", "go": ["inv>ev!: OutOfStock", "ev>w: cancel order"]},
  {"t": "Not either/or", "tag": "result", "s": "CQRS answers 'how do I read and write efficiently?'. Sagas answer 'how do I keep several services consistent?'. They often appear together.", "k": "CQRS = separate read/write models. Saga = multi-step transaction with compensations."}
 ]}
```

**The short version:** these patterns are not alternatives; they solve different problems. A **saga** keeps a multi-service *write* (a business transaction) consistent through local transactions and compensations. **CQRS** separates the *write model* from *read models* so each can be optimised independently. They are often used together.

## What each solves

| | Saga | CQRS |
|---|---|---|
| Problem | A business transaction spans several services/databases; no distributed ACID | Reads and writes have very different shapes, volumes or scaling needs |
| Core idea | Sequence of local transactions + compensating actions | Commands update a write model; queries read from separate, denormalised read models |
| Focus | Consistency of **writes** across services | Performance and simplicity of **reads** (and writes) |
| Consistency | Eventual across the saga; local ACID per step | Read models are eventually consistent with the write model |
| Coordination | Choreography (events) or orchestration (state machine) | Events/CDC project changes into read stores |
| Typical example | Order → payment → inventory → shipping with refunds on failure | Orders written to PostgreSQL; order history/search served from Elasticsearch and Redis views |

> [!REAL] Different problems
> A saga is a wedding planner coordinating many vendors in steps. CQRS is a restaurant with a kitchen (writes) and a separate display menu board (reads) optimised for the customers.

## CQRS in more detail

```mermaid
flowchart LR
  C[Client] -- command: PlaceOrder --> W[Write model / domain logic]
  W --> WDB[(Write DB)]
  WDB -- events / CDC --> P[Projectors]
  P --> R1[(Read model: order history)]
  P --> R2[(Read model: search index)]
  P --> R3[(Read model: dashboard counters)]
  C -- query --> R1
```

- **Commands** express intent (`PlaceOrder`, `CancelOrder`), are validated against business rules and change the source of truth.
- **Queries** never change state; they read from **read models** shaped exactly for each screen or API, often denormalised into different databases.
- Read models are updated asynchronously, so a query might briefly not reflect the latest command (handle with read-your-writes tricks in the UI).
- Often paired with **event sourcing** (the write model stores events, and read models are projections of them), but CQRS doesn't require it.

**Use CQRS when:** reads vastly outnumber writes and need different shapes (search, analytics, feeds), or read and write workloads must scale separately, or the domain logic is complex. **Avoid it** for simple CRUD, where it's just extra moving parts.

> [!REAL] The cricket scoreboard
> The scorer records every ball in a detailed book (write model). The giant stadium scoreboard shows a summary built from it (read model), updated a moment later.

## Saga in brief

A saga splits a cross-service transaction into steps with compensations (refund, release, cancel), coordinated by events or an orchestrator, with idempotent steps and reliable messaging via the outbox. See [The Saga Pattern](#/l/07-api-design/saga).

**Use sagas when:** a business process must update data owned by several services and you need the whole process to either complete or be compensated.

## Using them together

An e-commerce order flow:
1. `PlaceOrder` command → order service write model (CQRS write side).
2. The order saga orchestrates payment and inventory (saga).
3. Every state change emits events through an outbox.
4. Projectors build the "My orders" view, the admin dashboard and the search index (CQRS read side).

> [!INTERVIEW] Clarify the question
> "They answer different questions. The saga handles *how the order, payment and inventory writes stay consistent* across services. CQRS handles *how we serve fast, varied reads*: order history from a denormalised view, search from Elasticsearch. Both rely on events, so they fit together naturally."

## Key takeaways

- Saga = consistent multi-service writes via local transactions and compensations.
- CQRS = separate write and read models, with read models updated from events.
- Both introduce eventual consistency; both depend on reliable events (outbox).
- Use CQRS only when read and write needs genuinely differ; use sagas only when transactions truly span services.
