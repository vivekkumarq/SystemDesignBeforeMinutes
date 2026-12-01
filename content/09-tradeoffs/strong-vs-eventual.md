```flow
{"title": "Will your friend see your comment?",
 "metrics": ["Read latency"],
 "nodes": {"u": "📱 You@0,50", "l": "🗄️ Leader@50,8", "r": "📖 Follower@50,92", "f": "📱 Friend@100,50"},
 "steps": [
  {"t": "You comment", "s": "Your comment is written to the leader.", "go": ["u>l: 'Congrats!'", "l>u: saved"]},
  {"t": "Strong read", "tag": "idea", "s": "**Strong consistency:** your friend's read goes to the leader (or a quorum), so they're guaranteed to see it.", "go": ["f>l: comments?", "l>f: includes yours"], "m": {"Read latency": "40 ms"}},
  {"t": "Eventual read", "tag": "problem", "s": "**Eventual consistency:** the read goes to a nearby follower that hasn't caught up yet.", "go": ["f>r: comments?", "r>f!: not there yet"], "m": {"Read latency": "+8 ms"}},
  {"t": "Caught up", "tag": "result", "s": "Milliseconds later the follower syncs and the comment appears.", "go": ["l>r: replicate", "f>r: comments?", "r>f: includes yours"], "k": "Strong consistency always shows the latest value but is slower and less available. Eventual consistency is fast and available but briefly stale. Use strong for a bank balance, eventual for like counts."}
 ]}
```

With strong consistency, every read sees the latest write, but you pay for it in latency and availability. With eventual consistency, the copies catch up with each other over time: you get speed and availability, and now and then a slightly old answer.

## Side by side

| | Strong consistency | Eventual consistency |
|---|---|---|
| Read after write | Always sees the write | May see older data briefly |
| Latency | Higher (coordination, quorum, leader) | Lower (any nearby replica) |
| Availability under partition | Some requests fail or wait | Keeps serving |
| Complexity for developers | Low; behaves like one machine | Higher; must handle staleness and conflicts |
| Typical mechanisms | Single leader, synchronous replication, consensus, quorum reads | Async replication, gossip, last-write-wins, CRDTs |

## Choose strong consistency for

- **Money:** balances, ledgers, payments.
- **Inventory and bookings** where overselling is unacceptable.
- **Uniqueness:** usernames, coupon redemption, seat allocation.
- **Permissions and security:** revoking access must take effect immediately.
- **Coordination:** leader election, locks, configuration.

> [!REAL] The last seat on a flight
> Two people can't both get seat 14C. Inventory, bookings and bank balances need strong consistency.

## Eventual consistency is fine for

- Like, view and follower counts.
- Feeds, timelines, comments appearing a second later.
- Product reviews, recommendations, search indexes.
- Analytics, logs, metrics.
- Presence ("online" status), "last seen".

> [!REAL] Like counts and follower numbers
> If your Instagram post shows 1,203 likes on one phone and 1,205 on another for a few seconds, nobody is hurt. Counts, feeds and recommendations are fine with eventual consistency.

## The useful middle ground

Pure strong vs pure eventual is a false choice. These models fix the anomalies users actually notice, at much lower cost than full strong consistency:

- **Read-your-own-writes:** a user always sees their own changes (read their data from the leader, or wait for the replica to catch up to their write).
- **Monotonic reads:** a user never sees time go backwards (pin them to one replica).
- **Consistent prefix:** you never see an answer before its question (keep causally related writes in one partition).
- **Causal consistency:** operations that depend on each other are seen in order by everyone.
- **Bounded staleness:** reads are at most N seconds or N versions behind.

> [!REAL] Read your own writes
> After you change your profile picture, *you* must see the new one immediately, even if your friends see it a few seconds later.

## Tuning in practice

- Quorum systems: `W + R > N` for strong reads; lower values for speed. See [Replication](#/l/03-databases/replication).
- Per-request choice: e.g. DynamoDB's strongly consistent reads, Cassandra's `QUORUM` vs `ONE`.
- Route by data type: balance read from the primary, history read from replicas.

> [!INTERVIEW] Pick per feature and name the anomaly
> "The wallet balance is strongly consistent: it's read from the primary, and transfers are single transactions. The transaction history page reads from a replica that can lag a second or so, but we guarantee read-your-own-writes, so after a transfer the user's history is read from the primary for 10 seconds."

## Key takeaways

- Strong: correct and simple, but slower and less available.
- Eventual: fast and available, but stale for a while.
- Session guarantees (read-your-writes, monotonic reads) cover most user-visible problems cheaply.
- Decide per feature by the cost of a stale or conflicting read.
