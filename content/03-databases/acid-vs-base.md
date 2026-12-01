```flow
{"title": "A bank balance vs a like counter",
 "metrics": ["Asha's balance", "Likes in Mumbai", "Likes in Singapore"],
 "nodes": {"u1": "📱 Asha@0,10", "bank": "🏦 Bank DB (ACID)@60,10", "u2": "📱 Fan@0,90", "n1": "🗃️ Mumbai node@45,90", "n2": "🗃️ Singapore node@100,90"},
 "steps": [
  {"t": "ACID transfer", "tag": "idea", "s": "Money must be exact. The transfer commits fully or not at all, and every read sees the same balance.", "go": ["u1>bank: send ₹500", "bank>u1: committed"], "m": {"Asha's balance": "₹1,500"}},
  {"t": "BASE like", "tag": "idea", "s": "A like is written to the nearest node and confirmed instantly. Fast and always available.", "go": ["u2>n1: ❤ like", "n1>u2: ok"], "m": {"Likes in Mumbai": "1,001", "Likes in Singapore": "1,000"}},
  {"t": "Briefly different", "tag": "problem", "s": "For a moment Mumbai says 1,001 and Singapore says 1,000. Nobody is harmed by that.", "note": {"n2": "!stale"}},
  {"t": "Eventually equal", "tag": "result", "s": "The nodes sync in the background and agree again.", "go": "n1>n2: sync", "m": {"Likes in Singapore": "+1,001"}, "k": "ACID gets it right now and pays a little in speed and uptime. BASE stays available now and gets it right soon. Choose for each kind of data."}
 ]}
```

ACID and BASE are two attitudes to data. ACID says correctness comes first: every transaction happens completely or not at all, and everyone sees the result straight away. BASE says staying up and scaling come first: the system always answers, and the copies catch up with each other a little later. Most large products use both, for different kinds of data.

## ACID in one paragraph

**Atomicity** (all or nothing), **Consistency** (rules always hold), **Isolation** (concurrent transactions don't interfere), **Durability** (committed means saved). The traditional promise of relational databases. Full detail in [Transactions, Isolation & ACID](#/l/03-databases/sql-and-acid).

> [!REAL] A bank transfer
> ACID is how your bank behaves: the transfer is all-or-nothing, the balance is correct the moment you look, and once confirmed it's permanent.

## BASE

- **Basically Available:** the system keeps responding even when parts of it fail, possibly with stale or partial data.
- **Soft state:** the state of the system can change over time even without new input, as replicas catch up with each other.
- **Eventually consistent:** if no new writes arrive, all replicas converge to the same value.

BASE is the natural model for distributed, replicated, partition-tolerant stores such as Cassandra, DynamoDB (by default) and many caches.

> [!REAL] The YouTube view counter
> A YouTube video can show 1,002 views on your phone and 998 on your laptop for a few seconds. Nobody is harmed and the counts converge. That's BASE: always available, eventually consistent.

## Side by side

| | ACID | BASE |
|---|---|---|
| Priority | Correctness | Availability and scale |
| After a write | Every reader sees it | Readers may briefly see old data |
| Under a network partition | May refuse requests | Keeps serving, reconciles later |
| Concurrency | Locks / MVCC / serializable checks | Conflict resolution, last-write-wins, CRDTs |
| Scaling writes | Harder (one primary, or distributed consensus) | Easier (any replica can accept writes) |
| Programming model | Simple: the database protects you | Harder: the app handles staleness and conflicts |
| Examples | PostgreSQL, MySQL, Oracle, Spanner | Cassandra, DynamoDB (eventual reads), Riak, DNS |

## Choosing per piece of data

The real skill is deciding which data needs which model.

**Needs ACID**
- Account balances, payments, ledgers
- Inventory counts when overselling is unacceptable
- Seat or room bookings
- Unique usernames
- Anything where a wrong answer costs money or trust

**Fine with BASE**
- Like and view counts
- Social feeds and timelines
- Product reviews, recommendations
- Analytics events, logs
- "Last seen" and presence indicators

```mermaid
flowchart LR
  A[Order placed] --> B["Payments + inventory<br/>ACID store"]
  B -- event --> C["Order history, search,<br/>recommendations<br/>BASE stores"]
```

A common architecture keeps the source of truth in an ACID store and feeds eventually consistent read models (search index, cache, analytics) from its change events.

> [!REAL] One app, two rules
> In Swiggy, the payment and order status need ACID; the restaurant's rating and "1,200 people ordered this" can be eventually consistent. Good designs pick per piece of data, not per company.

## It is a spectrum, not a switch

- Many NoSQL stores offer **tunable consistency**: Cassandra's `QUORUM` reads and writes, DynamoDB's strongly consistent reads, conditional writes and transactions.
- Many SQL databases run with **asynchronous replicas**, so reading from a replica is eventually consistent even though the primary is ACID.
- Between strong and eventual sit useful models such as **read-your-own-writes**, **monotonic reads** and **causal consistency**. These are often what users actually need.

> [!INTERVIEW] Make the split explicit
> "The wallet balance and ledger are ACID in PostgreSQL. A transfer is a single transaction with a double-entry insert. The activity feed showing 'Asha paid Ravi' is built from events into Cassandra and can lag by a second or two, which users won't notice."

## Key takeaways

- ACID: correctness and immediate visibility; BASE: availability, scale and eventual agreement.
- Pick per data type, based on the cost of a stale or conflicting answer.
- A common pattern is an ACID source of truth feeding BASE read models.
- Modern stores let you tune consistency per operation.
