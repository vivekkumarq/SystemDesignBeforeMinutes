```flow
{"title": "Inside a Kafka topic",
 "nodes": {"p": "📤 Producer@0,50", "b0": "🗃️ Partition 0@45,0", "b1": "🗃️ Partition 1@45,50", "b2": "🗃️ Partition 2@45,100", "c1": "📥 Consumer A@100,20", "c2": "📥 Consumer B@100,80"},
 "steps": [
  {"t": "Keyed writes", "tag": "idea", "s": "A topic is split into partitions. Messages with the same key (here `order-7`) always go to the same partition, so their order is kept.", "go": ["p>b1: order-7 placed", "p>b1: order-7 paid"]},
  {"t": "Spread by key", "s": "Different keys hash to different partitions, spreading the load.", "go": [["p>b0: order-3", "p>b2: order-12"]]},
  {"t": "Consumer group", "s": "Consumers in one group split the partitions between them: A reads 0 and 1, B reads 2.", "go": [["b0>c1", "b1>c1", "b2>c2"]]},
  {"t": "It's a log", "tag": "idea", "s": "Reading doesn't delete anything. Each consumer just remembers its position (offset), and messages stay for the retention period, often 7 days.", "note": {"b1": "offsets 0…1,042"}},
  {"t": "Replay", "tag": "result", "s": "A new analytics service can start from offset 0 and reprocess a week of history.", "go": [["b0>c2: from offset 0", "b1>c2: from offset 0"]], "k": "Partitions give scale, keys give ordering, offsets give replay, replicas give durability."}
 ]}
```

Apache Kafka is a distributed, durable, append-only log. Producers add events to the end; consumers read at their own pace and can go back and re-read history. It handles millions of messages a second and sits underneath a lot of event-driven systems, data pipelines and stream processing.

## Core concepts

```mermaid
flowchart LR
  P1[Producer] --> T
  P2[Producer] --> T
  subgraph T["Topic: orders (3 partitions)"]
    direction TB
    Pa["Partition 0: 0 1 2 3 4 5 →"]
    Pb["Partition 1: 0 1 2 3 →"]
    Pc["Partition 2: 0 1 2 3 4 →"]
  end
  T --> G1["Consumer group: billing"]
  T --> G2["Consumer group: analytics"]
```

- **Event / record:** a key, a value, a timestamp and headers.
- **Topic:** a named stream of events, such as `orders` or `payments`.
- **Partition:** a topic is split into partitions. Each partition is an **ordered, append-only log** stored on disk. Partitions are the unit of parallelism and ordering.
- **Offset:** each record's position in its partition (0, 1, 2…). Consumers track the offset they've reached.
- **Broker:** a Kafka server storing partitions. A **cluster** has many brokers.
- **Producer:** writes records to topics.
- **Consumer:** reads records; consumers are organised into **consumer groups**.

> [!REAL] A newspaper archive
> A topic is a newspaper; each issue is appended to the archive and never edited. Readers (consumers) keep a bookmark (offset) of the last issue they read and can go back and re-read old issues.

## Partitioning and keys

The producer picks a partition for each record:
- **With a key:** `partition = hash(key) mod partitions`. All records with the same key (e.g. `order_id`) go to the same partition, so they stay **in order**.
- **Without a key:** spread across partitions (sticky batching) for throughput.

**Ordering is guaranteed only within a partition**, not across a topic. Choose the key by the ordering you need: events for one order, one user or one account.

Watch for **hot partitions**: a key with huge volume (a celebrity, a large tenant) overloads one partition. Use a more granular key or add a suffix to spread it.

> [!REAL] Billing counters by surname
> A topic split into partitions is like a bank with counters A–H, I–P, Q–Z. Everyone named Sharma always goes to the same counter, so their transactions are processed in order.

## Consumer groups

- Each partition is consumed by **exactly one consumer in a group** at a time.
- Different groups read independently, each with its own offsets: billing and analytics both see every event.
- Parallelism within a group is capped by the partition count: 12 partitions → at most 12 active consumers; extra consumers sit idle.

```text
Topic with 6 partitions, group with 3 consumers:
  consumer A ← P0, P1
  consumer B ← P2, P3
  consumer C ← P4, P5
```

When consumers join or leave, partitions are reassigned. See [Kafka Consumer Rebalancing](#/l/08-distributed/kafka-rebalancing).

> [!REAL] Two teams reading the same files
> The fraud team and the analytics team both read every order event, each at its own pace. Within the fraud team, the partitions are split among members so each event is handled once per team.

## Replication and durability

- Each partition has a **replication factor** (typically 3): one **leader** replica and followers on other brokers.
- Producers and consumers talk to the **leader**; followers copy from it.
- **ISR (in-sync replicas):** followers that are caught up. With `acks=all`, a write is acknowledged only when all ISRs have it.
- `min.insync.replicas=2` (with RF 3) means a write fails rather than being acknowledged by just one replica, protecting against data loss.
- If a leader broker dies, a new leader is elected from the ISR by the **controller** (KRaft quorum in modern Kafka; ZooKeeper in older versions).

## Why Kafka is fast

- **Sequential disk I/O:** appending to a log and reading sequentially is very fast, even on spinning disks.
- **OS page cache:** recent data is served from memory without Kafka managing its own cache.
- **Zero-copy:** data is sent from the page cache to the network socket without copying through application memory.
- **Batching and compression:** producers send batches; brokers store them compressed; consumers fetch in batches.
- **Partitioning:** load spreads across brokers and disks.

> [!REAL] Writing a diary vs filing papers
> Kafka only appends to the end of files and reads them front to back, the fastest thing a disk can do, and sends data in big batches. LinkedIn, which created Kafka, has reported trillions of messages a day through it.

## Retention and compaction

Kafka keeps data after it's consumed:
- **Time/size retention:** delete segments older than, say, 7 days or beyond 1 TB.
- **Log compaction:** keep only the **latest record per key**. A compacted topic acts like a changelog table, e.g. the current profile of each user. A record with a null value (a tombstone) deletes the key.
- **Tiered storage:** older segments move to cheap object storage while staying readable.

Because data is retained, consumers can **replay**: rebuild a search index, backfill a new service, reprocess after a bug fix.

## The ecosystem

- **Kafka Connect:** move data in and out (CDC from databases via Debezium, sinks to S3, Elasticsearch, warehouses).
- **Kafka Streams / ksqlDB / Flink:** stream processing: filter, join, aggregate and window events in real time.
- **Schema Registry:** manages Avro/Protobuf/JSON schemas and enforces compatible evolution.

## Typical uses

- Event-driven microservices (`OrderPlaced` consumed by many services).
- Change data capture pipelines from databases.
- Activity tracking, clickstreams, logs and metrics aggregation.
- Stream processing: fraud detection, real-time analytics, trending topics.
- Buffer in front of slower systems and data lakes.

> [!INTERVIEW] Sizing a topic
> "We expect a 30K events/s peak. If one consumer handles ~3K/s, we need at least 10 consumers, so 10 partitions minimum; I'd pick 24 for headroom, since adding partitions later changes key-to-partition mapping. Replication factor 3, `min.insync.replicas=2`, producers with `acks=all` and idempotence on. Keyed by `order_id` for per-order ordering."

> [!REAL] Uber's live location stream
> Every driver's phone sends location pings. Kafka carries them to the matching, pricing, ETA and analytics systems, each reading the same stream for its own purpose.

## Key takeaways

- Kafka is a partitioned, replicated, append-only log with retention and replay.
- Keys pick partitions; ordering holds only within a partition.
- Each partition is read by one consumer per group; partitions cap parallelism.
- Durability comes from replication, ISR, `acks=all` and `min.insync.replicas`.
- Speed comes from sequential I/O, page cache, zero-copy, batching and partitioning.
