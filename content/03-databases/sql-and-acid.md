```flow
{"title": "Sending ₹500 from Asha to Bilal",
 "metrics": ["Asha", "Bilal", "Total"],
 "nodes": {"app": "📱 Payment app@0,50", "db": "🗄️ Database@45,50", "a": "👩 Asha's account@100,10", "b": "🧑 Bilal's account@100,90"},
 "steps": [
  {"t": "Begin", "s": "The transfer is two updates wrapped in one **transaction**.", "go": "app>db: BEGIN", "m": {"Asha": "₹2,000", "Bilal": "₹1,000", "Total": "₹3,000"}},
  {"t": "Debit Asha", "s": "First update: take ₹500 from Asha.", "go": "db>a: −500", "m": {"Asha": "₹1,500"}},
  {"t": "Crash!", "tag": "problem", "s": "The server crashes before Bilal is credited. Without a transaction, ₹500 would simply vanish.", "go": "db>b!: never sent", "note": {"db": "!crash"}, "m": {"Total": "!₹2,500?"}},
  {"t": "Atomicity", "tag": "fix", "s": "On restart the unfinished transaction is rolled back. All or nothing: Asha gets her money back.", "go": "db>a: undo −500", "m": {"Asha": "₹2,000", "Total": "+₹3,000"}},
  {"t": "Commit", "s": "Retried: both updates succeed, then `COMMIT` makes them permanent together.", "go": [["db>a: −500", "db>b: +500"], "db>app: COMMIT ok"], "m": {"Asha": "₹1,500", "Bilal": "₹1,500", "Total": "+₹3,000"}},
  {"t": "Durability", "tag": "result", "s": "The commit is written to a log on disk before 'ok' is returned, so even a power cut can't undo it.", "note": {"db": "+log flushed"}, "k": "Atomic means all or nothing. Consistent means the rules always hold. Isolated means nobody sees half-done work. Durable means it survives a crash."}
 ]}
```

A transaction bundles several operations into one unit: either they all happen or none of them do. ACID is the four promises a database makes about those units. Interviewers like asking what each letter really means and where the promises bend.

## The classic example

Transfer ₹1,000 from Asha to Ravi:

```sql
BEGIN;
UPDATE accounts SET balance = balance - 1000 WHERE id = 'asha';
UPDATE accounts SET balance = balance + 1000 WHERE id = 'ravi';
INSERT INTO transfers (from_id, to_id, amount) VALUES ('asha', 'ravi', 1000);
COMMIT;
```

If the server crashes between the two updates, money must not disappear. If two transfers from Asha run at the same time, her balance must not go negative. ACID is how the database makes sure.

> [!REAL] Sending ₹1,000 to a friend
> Your account must go down by ₹1,000 and your friend's must go up by ₹1,000. If the server crashes in between, either both happen or neither. Money must never disappear or appear from nowhere.

```mermaid
sequenceDiagram
  participant App
  participant DB
  App->>DB: BEGIN
  App->>DB: debit you ₹1,000
  App->>DB: credit friend ₹1,000
  alt both succeed
    App->>DB: COMMIT (both saved)
  else crash or error
    DB-->>App: ROLLBACK (neither saved)
  end
```

## A: Atomicity

All or nothing. If any statement fails, or the process crashes before `COMMIT`, every change in the transaction is rolled back.

*How:* databases write changes to a **write-ahead log (WAL)** before applying them; on recovery they replay committed transactions and undo uncommitted ones.

> [!REAL] A train ticket with a berth
> Either you get a confirmed ticket *and* the money is debited, or neither happens. A "debited but no ticket" state is the bug every IRCTC user fears.

## C: Consistency

The transaction moves the database from one **valid** state to another. Valid means every declared rule holds: constraints, foreign keys, `CHECK (balance >= 0)`.

Note that this "C" is about *integrity rules*, and the database can only enforce the rules you declare. It is a different idea from consistency in CAP, which is about replicas agreeing.

> [!REAL] The rules of the game
> If a rule says "balance can't go below zero" or "every order belongs to a real customer", a transaction that would break it is rejected. The database is never left in a state the rules forbid.

## I: Isolation

Concurrent transactions do not see each other's half-finished work; the result is as if they ran in some order. In practice, full isolation (serializability) is expensive, so databases offer **weaker levels** that allow certain anomalies.

> [!REAL] Two people booking the last seat
> Two people click "Book" on the last seat of a BookMyShow show at the same moment. Isolation makes it as if they went one after the other: one gets the seat, the other sees "sold out".

## D: Durability

Once `COMMIT` returns, the data survives crashes and power loss. The WAL is flushed to disk (`fsync`) before the commit is acknowledged, and in replicated setups, often copied to another machine too.

> [!REAL] The SMS after payment
> Once you get "Payment successful", the record survives even if the bank's server loses power a second later. It's already on disk and on a replica.

## Isolation levels and anomalies

### The anomalies

- **Dirty read:** reading another transaction's uncommitted change, which might be rolled back.
- **Non-repeatable read:** reading the same row twice in one transaction and getting different values because someone committed in between.
- **Phantom read:** running the same query twice and getting a different *set* of rows because someone inserted or deleted matching rows.
- **Lost update:** two transactions read a value, both modify it, and the second write silently overwrites the first. (Two people add 1 to a counter of 10; the result is 11, not 12.)
- **Write skew:** two transactions each read overlapping data, make decisions based on it and write to *different* rows, together breaking a rule. Classic example: two on-call doctors each see "two doctors on call", each removes themselves, and nobody is left.

> [!REAL] Real-life versions
> - **Dirty read:** you see a friend's "paid" status that is then rolled back.
> - **Lost update:** two shop clerks both read "10 in stock", each sell one, both write "9". One sale vanished.
> - **Phantom:** you count today's orders twice in one report and get different totals because new orders arrived in between.

### The levels

| Level | Dirty read | Non-repeatable read | Phantom | Typical default in |
|---|---|---|---|---|
| Read uncommitted | possible | possible | possible | rarely used |
| Read committed | prevented | possible | possible | PostgreSQL, Oracle, SQL Server |
| Repeatable read | prevented | prevented | possible* | MySQL InnoDB |
| Serializable | prevented | prevented | prevented | opt-in |

\*Implementations differ. PostgreSQL's repeatable read uses snapshots and prevents phantoms, but neither it nor MySQL's version prevents every write skew. Only serializable does.

### How databases implement isolation

- **Locking (two-phase locking):** readers and writers take locks; conflicting transactions wait. Correct but can deadlock and limits concurrency.
- **MVCC (multi-version concurrency control):** each write creates a new version of the row; each transaction reads from a consistent snapshot. Readers never block writers and vice versa. Used by PostgreSQL, MySQL InnoDB and Oracle.
- **Serializable snapshot isolation (SSI):** MVCC plus conflict detection; transactions that would cause an anomaly are aborted and must retry.

## Preventing lost updates in practice

1. **Atomic updates:** `UPDATE counters SET n = n + 1 WHERE id = 7` instead of read-modify-write in application code.
2. **Pessimistic locking:** `SELECT ... FOR UPDATE` locks the row until the transaction ends. Good when conflicts are frequent.
3. **Optimistic locking:** add a `version` column; update with `WHERE id = ? AND version = ?`. If zero rows changed, someone else won; reload and retry. Good when conflicts are rare.

```sql
UPDATE seats SET status = 'HELD', held_by = 'u42', version = version + 1
WHERE id = 'A12' AND status = 'FREE' AND version = 7;
-- 1 row updated → you got the seat. 0 rows → someone else did.
```

4. **Constraints:** a `UNIQUE (show_id, seat_id)` on bookings makes double booking impossible regardless of application bugs.

> [!INTERVIEW] Name the level you need
> "For seat booking I'll use a conditional update on the seat row (optimistic concurrency) plus a unique constraint on show and seat, so even concurrent requests cannot double book. Read committed is enough because the conditional update does the check and write atomically."

> [!REAL] The Google Docs "someone else edited this" warning
> Optimistic locking works like an editor warning "this document changed since you opened it". The update says `WHERE version = 7`; if someone else already moved it to version 8, your update fails and you retry with fresh data.

## Transactions across services

ACID transactions live inside one database. Once data is split across services or shards, you need other tools: **two-phase commit** (atomic but blocking and fragile), or more commonly **sagas** with compensating actions and the **outbox pattern** for reliable events. See [The Saga Pattern](#/l/07-api-design/saga) and [The Transactional Outbox](#/l/07-api-design/outbox).

## Key takeaways

- Atomicity: all or nothing. Consistency: rules always hold. Isolation: concurrent transactions don't interfere. Durability: committed means saved.
- Most databases default to read committed, which still allows lost updates and write skew.
- Fix concurrency with atomic updates, row locks, optimistic versioning and constraints.
- Cross-service consistency needs sagas or 2PC, not local ACID.
