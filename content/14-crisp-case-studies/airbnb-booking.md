```flow
{"title": "Browse loosely, book strictly",
 "nodes": {"g1": "🧳 Guest A@0,10", "g2": "🧳 Guest B@0,90", "srch": "🔍 Search index@45,10", "book": "📒 Booking service@45,90", "db": "🗄️ Availability DB@100,50"},
 "steps": [
  {"t": "Search", "s": "Search reads a fast index that may be a few seconds behind. That's fine for browsing.", "go": ["g1>srch: Goa, 3–5 May", "srch>g1: 120 stays"]},
  {"t": "Book", "tag": "idea", "s": "Booking checks the real availability table inside a transaction.", "go": ["g1>book: book stay 88", "book>db: lock 88 for 3–5 May"]},
  {"t": "Same dates", "tag": "problem", "s": "Guest B tries the same stay for overlapping dates a moment later.", "go": ["g2>book: book stay 88", "book>db: lock 88 for 4–6 May", "db>book!: dates taken"]},
  {"t": "Index catches up", "tag": "result", "s": "The booking event updates the search index, so the stay stops appearing for those dates.", "go": "db>srch: stay 88 booked", "k": "Eventually consistent reads for search; strongly consistent writes for bookings."}
 ]}
```

Searching can be a little out of date; booking can't. Search runs on a fast index that may lag a few seconds behind. When you press Book, a strict check against the real availability table claims your dates in one atomic step. That check, not the search index, is what makes a double booking impossible.

> [!REAL] Browsing a hotel catalogue vs booking at the desk
> The brochure (search) can be a little out of date. The front desk (booking) checks the actual room register before handing you a key.

## Two paths, two consistency levels

```mermaid
flowchart LR
  subgraph Search["Search: fast, eventually consistent"]
    Q[Guest searches Goa, 12–15 Dec] --> IDX[(Search index:<br/>location, price, cached availability)]
  end
  subgraph Book["Booking: strongly consistent"]
    B[Book listing 77] --> AV[(Availability DB<br/>listing × night)]
    AV -- all nights free? claim atomically --> RES[Reservation PENDING]
    RES --> PAY[Payment authorise]
    PAY --> CONF[Reservation CONFIRMED]
  end
  CONF -- event --> IDX
```

## The ideas that make it work

1. **Search can be stale.** Listings and approximate availability are indexed for fast geo + filter search. If the index briefly shows a just-booked place, the booking step catches it.
2. **Availability per night.** Availability is stored per listing per night (or as date ranges with an exclusion constraint). Booking 12–15 Dec means claiming three specific nights.
3. **Atomic claim of all nights.** In one transaction, update all requested nights from available to held/booked, only if every one is available. If any is taken, nothing changes and the guest is told immediately. Concurrent requests for overlapping dates can't both succeed.
4. **Short holds during payment.** Nights are held briefly while payment is authorised; abandoned attempts release them.
5. **Idempotent booking requests.** A retried "Book" click uses the same request key, so it can't create two reservations.
6. **Calendar sync with other platforms.** Hosts often list on several sites; external calendars sync periodically, and a booking elsewhere blocks the dates here as soon as it's imported. Short sync intervals plus instant blocking reduce cross-platform conflicts.
7. **Events update the index.** Confirmed or cancelled reservations emit events that refresh search availability within seconds.

## What to say in an interview

> "Search is served from an eventually consistent index for speed. Booking goes to the source of truth: availability rows per listing-night, claimed atomically in one transaction (or with a range exclusion constraint) only if every night is free, with a short hold during payment and an idempotency key on the request. Events then refresh the search index."

Related: [Strong vs Eventual Consistency](#/l/09-tradeoffs/strong-vs-eventual).
