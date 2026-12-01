```flow
{"title": "At-most-once, at-least-once, exactly-once",
 "metrics": ["Times processed"],
 "nodes": {"k": "🗃️ Kafka partition@0,50", "c": "📥 Consumer@45,50", "off": "📒 Committed offset@45,100", "db": "🗄️ Wallet DB@100,50"},
 "steps": [
  {"t": "Commit first", "tag": "problem", "s": "**At-most-once:** commit the offset, then process. Crash in between and the message is skipped forever.", "go": ["k>c: +₹100 (msg 41)", "c>off: commit 42", "c>db!: crashed"], "m": {"Times processed": "!0"}},
  {"t": "Process first", "tag": "idea", "s": "**At-least-once:** process, then commit. Crash in between and the message comes again after restart.", "go": ["k>c: +₹100 (msg 41)", "c>db: credit", "c>off!: crashed before commit"], "m": {"Times processed": "1 so far"}},
  {"t": "Duplicate", "tag": "problem", "s": "After restart the consumer re-reads message 41. Without protection the wallet is credited twice.", "go": ["k>c: msg 41 again", "c>db: credit again?"], "m": {"Times processed": "!2"}},
  {"t": "Idempotent write", "tag": "fix", "s": "Store the message ID with the credit. The second attempt sees it was already applied and does nothing.", "go": ["c>db: credit if msg 41 not seen", "db>c: already applied"], "m": {"Times processed": "+effectively 1"}},
  {"t": "Exactly-once", "tag": "result", "s": "Kafka transactions can commit the output and the offset together, for Kafka-to-Kafka pipelines. For external systems, at-least-once plus idempotency is the usual answer.", "k": "Default to at-least-once and make every consumer idempotent."}
 ]}
```

"Will every message arrive exactly once?" is one of the most common Kafka interview questions. The honest answer is that it depends on choices you make in three places: the producer, the broker and the consumer.

## The three guarantees

| Guarantee | Lost messages? | Duplicates? |
|---|---|---|
| At most once | Possible | No |
| At least once | No | Possible |
| Exactly once | No | No (for the effect) |

> [!REAL] Three kinds of courier
> At most once: courier throws the parcel over the gate; it might be lost. At least once: courier keeps trying until you sign, so you might get it twice. Exactly once: you get it once, which takes the most coordination.

## Producer side

### Acknowledgements (`acks`)
- `acks=0`: fire and forget. Fastest; messages lost if the broker didn't get them.
- `acks=1`: the partition **leader** stored it. Lost if the leader dies before followers copy it.
- `acks=all`: all **in-sync replicas** stored it. Safest. Pair with `min.insync.replicas=2` on a replication-factor-3 topic.

### Retries and duplicates
If the producer sends a batch, the broker writes it, but the acknowledgement is lost, the producer retries, and the batch is written **twice**.

### Idempotent producer
`enable.idempotence=true` (the default in modern clients) gives each producer an ID and numbers each batch per partition. The broker discards duplicates of a sequence it has already written. So retries no longer create duplicates **within a partition, for a producer session**, and ordering is preserved even with retries.

## Consumer side: when to commit the offset

The consumer's position is the **committed offset**. When it's committed relative to processing decides the guarantee.

### At most once: commit before processing
```text
poll → commit offset → process
```
If the consumer crashes during processing, those messages are skipped on restart. Lost, never duplicated.

> [!REAL] Ticking a task before doing it
> You tick "pay electricity bill" on your list, then your phone dies before you pay. The list says done; the bill isn't paid.

### At least once: process, then commit
```text
poll → process → commit offset
```
If it crashes after processing but before committing, the messages are processed again on restart. Never lost, sometimes duplicated. **This is the usual choice.**

> [!WARNING] Auto-commit surprises
> With `enable.auto.commit=true`, offsets are committed on a timer in the background, which can commit messages you haven't finished processing (loss on crash) or not commit ones you have (duplicates). For important pipelines, commit manually after processing.

> [!REAL] Paying, then ticking
> You pay, then your phone dies before you tick it. Tomorrow you might pay again unless the biller recognises the duplicate. That's why consumers must be idempotent.

## Exactly once

Kafka offers exactly-once semantics (EOS) for **read-process-write within Kafka**:

1. Idempotent producer (no duplicates from retries).
2. **Transactions:** a producer with a `transactional.id` writes output records to several partitions **and** commits the consumer offsets **in one atomic transaction**.
3. Downstream consumers read with `isolation.level=read_committed`, so they never see records from aborted transactions.

```mermaid
sequenceDiagram
  participant App as Stream app
  participant In as Input topic
  participant Out as Output topic
  participant OT as Offsets topic
  App->>In: poll records 100 to 149
  App->>App: process
  App->>Out: begin transaction and send results
  App->>OT: send offsets in transaction (150)
  App->>Out: commit transaction, outputs and offsets together
```

If the app crashes mid-transaction, the transaction aborts: outputs are discarded and offsets not advanced, so reprocessing produces the same result once. Kafka Streams enables this with one setting (`processing.guarantee=exactly_once_v2`).

### The limit: side effects outside Kafka
Kafka transactions can't include your database, an email or a payment API. For those, exactly-once is achieved by **idempotent processing**:
- Store the processed offset (or event ID) **in the same database transaction** as the business change, and on restart resume from the stored offset.
- Or deduplicate by event ID (an inbox table with a unique constraint).
- Or make the operation naturally idempotent (`UPSERT`, `SET status = 'PAID'`).

> [!REAL] The SMS has already gone
> Kafka can make its own reads and writes exactly once, but if your consumer sends an SMS and then crashes, Kafka can't unsend the SMS. Use an idempotency key at the SMS provider or record "sent" before retrying.

## Recommended settings

**Producer (reliable):**
```properties
acks=all
enable.idempotence=true
retries=2147483647
max.in.flight.requests.per.connection=5   # safe with idempotence
delivery.timeout.ms=120000
```

**Topic:** replication factor 3, `min.insync.replicas=2`, `unclean.leader.election.enable=false` (never elect an out-of-sync replica as leader, which would lose data).

**Consumer:** `enable.auto.commit=false`, commit after processing, idempotent handlers, `isolation.level=read_committed` if consuming transactional topics.

## Choosing per use case

| Use case | Guarantee | How |
|---|---|---|
| Metrics, logs, clickstream | At most / at least once | Throughput first; duplicates tolerable |
| Order events, notifications | At least once + idempotent consumer | Manual commits, dedup by event ID |
| Stream aggregations within Kafka | Exactly once | Kafka Streams / transactions |
| Payments to an external system | Effectively once | Idempotency keys with the provider + dedup |

> [!INTERVIEW] The precise answer
> "Kafka gives exactly-once only for consume-transform-produce inside Kafka, using idempotent producers and transactions. Anything touching an external system is at-least-once delivery, made effectively-once by idempotent processing: we store the event ID in the same database transaction as the update and skip duplicates."

## Key takeaways

- `acks=all` + `min.insync.replicas=2` + no unclean elections protect against loss.
- Idempotent producers remove duplicates caused by producer retries.
- Commit after processing for at-least-once; it is the standard choice.
- Kafka transactions give exactly-once within Kafka; external side effects need idempotency.
