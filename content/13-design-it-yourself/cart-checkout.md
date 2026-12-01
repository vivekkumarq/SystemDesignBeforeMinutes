```flow
{"title": "A cart that follows you, and a safe checkout",
 "nodes": {"l": "💻 Laptop@0,10", "p": "📱 Phone@0,90", "cart": "🛒 Cart service@35,50", "store": "🗄️ Cart store@70,8", "co": "🧾 Checkout@70,92", "inv": "📦 Inventory@100,50"},
 "steps": [
  {"t": "Add on laptop", "s": "Items are saved against the user ID, not the device.", "go": ["l>cart: add phone", "cart>store: cart:7 += phone"]},
  {"t": "Open on phone", "s": "The phone loads the same cart.", "go": ["p>cart: my cart", "cart>store: get cart:7", "cart>p: phone ×1"]},
  {"t": "Re-price", "tag": "idea", "s": "At checkout, prices and offers are recalculated; the cart's saved price is only a hint.", "go": ["p>co: checkout", "co>cart: items", "co>inv: current price"]},
  {"t": "Hold stock", "s": "Stock is reserved for 10 minutes while the customer pays.", "go": ["co>inv: reserve 1 (10 min)", "inv>co: reserved"]},
  {"t": "Paid, or released", "tag": "result", "s": "On payment the reservation becomes an order; if payment fails or times out, the reservation is released.", "go": "co>inv: confirm", "k": "Cart by user ID, prices recalculated at checkout, stock held briefly, released on failure."}
 ]}
```

## The brief

Design the **shopping cart and checkout** for a large e-commerce site:

- Add/remove items; the cart persists across devices and sessions (logged-in) and for guests.
- Checkout: validate prices and stock, apply coupons, compute tax and shipping, take payment, create the order.
- Prices and stock change; the customer must never be charged a price they didn't see without being told, and items must not be oversold.
- Scale: 30M DAU; carts are written often; checkout peaks at 5,000 orders/s during sales.

**Your turn:** 35 minutes on your canvas.

> [!REAL] Think Amazon or Flipkart
> You add a phone to your cart on your laptop, open the app on your phone later and it's still there. At checkout, the price is re-checked and stock is held for a few minutes while you pay.

## Hints

<details>
<summary>Hint 1: the cart and the order have different needs</summary>

A cart is a frequently changing, low-stakes, per-user document. An order is an immutable, high-stakes record. They probably belong in different stores with different consistency.

</details>

<details>
<summary>Hint 2: when do you re-check price and stock?</summary>

Prices shown in the cart may be stale. Checkout must re-price and re-validate everything authoritatively, and tell the user about changes before charging.

</details>

<details>
<summary>Hint 3: checkout spans several services</summary>

Inventory, pricing/promotions, payment and orders are separate domains. How do you keep them consistent without a distributed transaction? Think saga, reservations and idempotency.

</details>

<details>
<summary>Hint 4: guest carts and merging</summary>

What happens when a guest with items in their cart logs in, and their account already has a cart?

</details>

## Reference design

<details>
<summary>Open the reference design (after you've finished yours)</summary>

**Architecture**

```mermaid
flowchart LR
  App --> GW[API gateway]
  GW --> CART[Cart service]
  CART --> CDB[(Cart store: key-value/document<br/>key = user or guest id)]
  GW --> CO[Checkout orchestrator]
  CO --> PRICE[Pricing + promotions]
  CO --> INV[Inventory: reservations]
  CO --> TAX[Tax + shipping]
  CO --> PAY[Payment service]
  CO --> ORD[Order service]
  ORD --> ODB[(Orders DB: relational)]
  ORD -- outbox --> K[[Kafka]]
  K --> FUL[Fulfilment, email, analytics]
```

**Cart**
- Stored as a document per cart (`cartId`, items with SKU, quantity, the price **seen** when added, timestamps) in a key-value/document store (DynamoDB, Redis with persistence, MongoDB). High write rate, simple key access.
- Guest carts keyed by a cookie ID with a TTL (e.g. 30 days). On login, **merge** guest items into the user's cart (sum quantities, cap by limits) and delete the guest cart.
- Optimistic concurrency (version) handles edits from two devices at once.
- The cart shows current prices from a cached pricing service and flags changes ("price dropped").

**Checkout (orchestrated saga)**
1. `POST /checkout` with an idempotency key (the checkout session ID).
2. **Re-price** every line authoritatively (base price, promotions, coupons, tax, shipping). If the total differs from what the user saw, return a confirmation step instead of charging.
3. **Reserve inventory** atomically per SKU (`available >= qty`), with a hold that expires in ~15 minutes.
4. **Authorise payment** with a PSP idempotency key derived from the order ID.
5. **Create the order** (`CONFIRMED`) with the final priced lines (an immutable snapshot) and emit `OrderPlaced` via the outbox.
6. **Capture** payment on shipment; **commit** the inventory reservation.
7. **Compensations:** payment declined → release reservations; reservation fails → don't authorise; order creation fails after auth → void the authorisation.

**Coupons**
- Single-use codes redeemed with a conditional update/unique constraint (`coupon_id, user_id`) inside the checkout saga; released on failure.

**Sales peak (5K orders/s)**
- Hot SKUs: inventory counters for hot items in Redis with atomic decrements, reconciled to the database; or split stock into sub-buckets.
- Queue-based checkout during extreme spikes (accept and confirm asynchronously), waiting room for flash sales.

**Trade-offs**
- Cart: availability and speed over strict consistency (eventual is fine).
- Order and payment: strong consistency and idempotency.
- Prices are verified at checkout; carts store "price seen" only to detect changes.

</details>

## Self-review checklist

- [ ] Cart and order stored differently, for different needs.
- [ ] Guest carts and merge on login.
- [ ] Authoritative re-pricing and user confirmation on changes.
- [ ] Inventory reservations with expiry; payment authorise → capture.
- [ ] Saga with compensations; idempotency end to end.
- [ ] Hot-SKU and sale-spike strategy.
