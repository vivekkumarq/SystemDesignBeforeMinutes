```flow
{"title": "From problem statement to classes",
 "nodes": {"req": "📋 Requirements@0,50", "cls": "🧱 Classes@33,8", "rel": "🔗 Relationships@66,8", "api": "🧭 Methods@33,92", "pat": "🧩 Patterns@66,92", "conc": "🔒 Concurrency@100,50"},
 "steps": [
  {"t": "Clarify", "s": "Pin down scope: what must the system do, and what's out?", "add": "req"},
  {"t": "Nouns → classes", "tag": "idea", "s": "'A customer books a seat for a show' gives Customer, Seat, Show and Booking.", "go": "req>cls: nouns"},
  {"t": "Verbs → methods", "s": "'books' becomes `book(show, seats)`. Decide who owns each behaviour.", "go": "req>api: verbs"},
  {"t": "Relationships", "s": "A Show has many Seats; a Booking references a Show and Seats.", "go": "cls>rel: has-a / is-a"},
  {"t": "Patterns where they fit", "s": "Pricing rules → strategy. Booking lifecycle → state. Notifications → observer.", "go": "api>pat: strategy, state, observer"},
  {"t": "Concurrency", "tag": "result", "s": "Two users, one seat: say exactly how you stop both getting it (a lock or atomic compare-and-set).", "go": [["rel>conc", "pat>conc"]], "k": "Requirements → nouns/verbs → relationships → patterns → concurrency."}
 ]}
```

A low-level design (LLD) or machine-coding round asks you to design the classes, and often write working code, for a small, self-contained system like a parking lot, a lift or a vending machine. It tests object modelling, clean code and how easily your design can be extended, not distributed systems.

## What interviewers evaluate

| Signal | What good looks like |
|---|---|
| **Requirement clarity** | You pin down scope and edge cases before coding |
| **Modelling** | Entities, responsibilities and relationships that mirror the domain |
| **Extensibility** | New vehicle types, pricing rules or payment methods need new classes, not edits everywhere |
| **Correctness** | Edge cases handled; invalid states impossible |
| **Concurrency** | Shared resources (spots, seats, stock) can't be double-allocated |
| **Code quality** | Readable names, small methods, no god classes, sensible use of patterns |
| **Working code** (machine coding) | Runs, with a simple driver/test showing the main flows |

## A step-by-step method

### 1. Clarify requirements (5 minutes)
- List the **actors** (customer, admin, system) and the **use cases** ("park a vehicle", "pay", "exit").
- Ask about variations: types of vehicles/spots, pricing rules, multiple floors/entrances, payments, concurrency.
- Agree on scope: "I'll do parking, unparking and fees; no reservations or UI."

### 2. Identify entities (nouns) and behaviours (verbs)
Read the requirements and underline nouns (ParkingLot, Floor, Spot, Vehicle, Ticket, Payment) and verbs (park, unpark, calculateFee, pay). Nouns usually become classes; verbs become methods on the class that owns the data needed.

> [!REAL] Underline the nouns
> "A **customer** **books** a **seat** for a **show**." Nouns become classes (Customer, Seat, Show, Booking); verbs become methods (`book()`). It's the same trick from school grammar.

### 3. Define relationships
- **Composition** (owns, lifecycle tied): a `ParkingLot` has `Floor`s.
- **Aggregation/association** (uses, independent): a `Ticket` refers to a `Vehicle`.
- **Inheritance** only for true "is-a" with shared behaviour; otherwise interfaces.

### 4. Draw the class diagram
Key classes with main fields and methods, plus interfaces for anything that varies.

### 5. Find what varies and isolate it
Fee rules, spot assignment strategy, payment method, notification channel → interfaces + strategies. That's where patterns earn their place. See [Why Design Patterns Exist](#/l/15-design-patterns/intro).

### 6. Model state explicitly
Anything with a lifecycle (ticket, order, elevator, machine) gets an enum or the State pattern, with allowed transitions.

### 7. Handle concurrency
Two entry gates allocating the same spot, two users booking the same seat: use thread-safe structures, atomic operations or locks around the critical section.

> [!REAL] Two people grabbing the last samosa
> Whenever two users can touch the same thing at once (a seat, a parking spot, a driver), say how you prevent both from getting it: a lock, an atomic compare-and-set or a database constraint.

### 8. Write code (machine coding)
Start with models and interfaces, then the core service, then a small `main` or tests that exercise the main flows. Keep it compiling as you go.

### 9. Walk through extensions
"To add electric-vehicle charging spots, I add a `SpotType.EV` and a fee strategy; nothing else changes."

## Common building blocks

| Need | Typical design |
|---|---|
| Varying algorithm (fees, matching) | Strategy interface |
| Object lifecycle | Enum + transitions, or State pattern |
| Creating the right subtype | Factory |
| Notifying displays/users | Observer |
| One shared instance (the lot, the system) | Single instance managed by the caller/DI (avoid global singletons in code you want to test) |
| Many optional fields | Builder |
| Storage | Repository interfaces with in-memory implementations |

## Code-quality checklist

- [ ] Each class has one clear responsibility.
- [ ] No `switch` on type codes that would need editing for new types.
- [ ] Fields are private; objects are immutable where possible (IDs, money, value objects).
- [ ] Money is in integer minor units or `BigDecimal`, never `double`.
- [ ] Time is injectable (a `Clock`) so fee logic can be tested.
- [ ] Exceptions are specific (`SpotUnavailableException`), not generic.
- [ ] Concurrency hotspots are identified and protected.
- [ ] A driver or tests show it working.

## Common mistakes

- Jumping into code before agreeing on requirements.
- A single `Manager` class doing everything.
- Inheritance for everything (`Car extends Vehicle extends ParkingThing`).
- Ignoring concurrency when resources are shared.
- Pattern-stuffing: patterns with no variation to justify them.
- Running out of time without anything runnable.

> [!INTERVIEW] Narrate your trade-offs
> "I'm making `SpotAllocationStrategy` an interface because the problem says allocation could be nearest-to-entrance or by floor. For now there's one implementation, but swapping is a one-line change in configuration."

## The case studies in this chapter

Parking lot, library management, vending machine, tic-tac-toe, movie ticket booking, elevator system, food delivery, ride sharing, stock exchange order book and social media feed. Each lists requirements, a class diagram, key code and the extension points.
