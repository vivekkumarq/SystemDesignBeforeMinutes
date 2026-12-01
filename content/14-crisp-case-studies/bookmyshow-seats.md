```flow
{"title": "Your jacket on two seats",
 "metrics": ["Seats H7–H8"],
 "nodes": {"you": "🙋 You@0,10", "other": "🙋 Someone else@0,90", "api": "🖥️ Booking API@45,50", "hold": "💺 Seat holds@100,50"},
 "steps": [
  {"t": "Hold", "s": "You pick H7–H8. They're held for you for a few minutes, like a jacket draped over the seats.", "go": ["you>api: H7, H8", "api>hold: hold 8 min"], "m": {"Seats H7–H8": "held"}},
  {"t": "Someone else tries", "tag": "problem", "s": "Another user taps H8. The hold already exists, so they're told it's unavailable.", "go": ["other>api: H8", "api>hold: hold?", "hold>api!: taken"]},
  {"t": "Pay in time", "s": "If you pay, the hold becomes a confirmed booking.", "go": "you>api: pay"},
  {"t": "Or let it lapse", "tag": "result", "s": "If you don't, the hold expires and the seats go back on sale automatically.", "m": {"Seats H7–H8": "+free again"}, "k": "Temporary holds with expiry, and a unique constraint for the final booking."}
 ]}
```

**In one line:** when you pick seats, they're **temporarily locked** for you for a few minutes with an atomic, all-or-nothing operation; the lock either turns into a booking when payment succeeds or expires automatically, so two people can never pay for the same seat.

> [!REAL] Holding seats with your jacket
> At a crowded cinema you drape your jacket over two seats while your friend buys popcorn. If they don't come back in a few minutes, the jacket comes off and the seats are free again. That's a seat hold with a timeout.

## The seat lifecycle

```mermaid
stateDiagram-v2
  [*] --> AVAILABLE
  AVAILABLE --> LOCKED: user selects (atomic, with expiry)
  LOCKED --> BOOKED: payment confirmed (same lock id)
  LOCKED --> AVAILABLE: timer expires / user leaves
  BOOKED --> AVAILABLE: cancellation + refund
```

## The ideas that make it work

1. **Atomic, all-or-nothing locks.** Selecting seats A5–A8 locks all four in one operation, only if all four are free. Two people tapping the same seat at the same instant: exactly one wins.
2. **Locks expire on their own.** Each lock has a timeout (typically 5–10 minutes). If the user abandons checkout, the seats return automatically; no cleanup job is required for correctness.
3. **Booking is tied to the lock.** Payment confirmation converts LOCKED → BOOKED only for the lock ID that the user holds, and only if it hasn't expired.
4. **Fast lock store.** Locks often live in an in-memory store with atomic operations and TTLs (like Redis), with the booking itself written to the durable database. Or the database row itself holds `status` and `locked_until`.
5. **Partition by show.** All seats of one show live together, so multi-seat locks are local operations, and one blockbuster's traffic doesn't affect other shows.
6. **Seat map is a cached view.** Browsing shows near-live availability from a cache refreshed every few seconds; the lock step is the authoritative check.
7. **Spike protection.** Queues and rate limits for big releases; per-user seat limits to stop hoarding.
8. **Payment edge cases.** If payment succeeds just after a lock expired, the system tries to re-lock the same seats; if they're gone, it refunds automatically.

## What to say in an interview

> "Seat selection takes an atomic, all-or-nothing lock with a TTL, keyed by a lock ID; payment success converts that lock to a booking in the database only if it's still valid; expiry frees seats automatically. Seats are partitioned by show, the seat map is served from cache, and the lock step is the single source of truth for who gets a seat."

Lab version: [Lab: Ticket Booking](#/l/13-design-it-yourself/ticket-booking).
