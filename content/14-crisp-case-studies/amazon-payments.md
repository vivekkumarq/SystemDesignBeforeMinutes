```flow
{"title": "'Did my payment go through?'",
 "metrics": ["Times charged"],
 "nodes": {"u": "📱 Shopper@0,50", "co": "🧾 Checkout@35,50", "ps": "💳 Payment service@68,50", "bank": "🏦 Card network@100,50"},
 "steps": [
  {"t": "Tap Pay", "s": "The order gets an idempotency key before the first attempt.", "go": ["u>co: pay", "co>ps: charge (key k1)", "ps>bank: authorise"]},
  {"t": "Network drops", "tag": "problem", "s": "The reply never reaches the phone. The shopper taps Pay again.", "go": ["bank>ps: approved", "ps>co: ok", "co>u!: connection lost"], "m": {"Times charged": "1"}},
  {"t": "Same key", "tag": "fix", "s": "The retry carries the same key. The payment service returns the stored result instead of charging again.", "go": ["u>co: pay again", "co>ps: charge (key k1)", "ps>co: already approved"], "m": {"Times charged": "+1"}},
  {"t": "Unknown? Ask", "tag": "result", "s": "If the service itself never heard back from the bank, it asks the bank for the status before doing anything.", "go": ["ps>bank: status?", "bank>ps: approved"], "k": "Idempotency keys, status checks and reconciliation together are what stop double charges."}
 ]}
```

Every payment attempt carries its own idempotency key. If a payment times out, it's treated as "we don't know yet", not "failed", and the system asks the payment provider what actually happened. A state machine plus daily reconciliation makes sure the customer is charged exactly once.

> [!REAL] "Did my payment go through?"
> When the network drops right after you tap Pay, you don't tap again blindly; you check your bank SMS. The payment system does the same: it asks the provider for the status before doing anything else.

## When the network drops mid-payment

```mermaid
sequenceDiagram
  participant App as Checkout
  participant P as Payment service
  participant X as Payment provider
  App->>P: pay (key = order-981)
  P->>X: charge (key = pay-981)
  X--xP: (network drops, no response)
  P->>P: status = UNKNOWN
  App->>P: retry pay (key = order-981)
  P-->>App: same payment, still processing
  P->>X: status of pay-981?
  X-->>P: succeeded
  P->>P: UNKNOWN → CAPTURED, confirm order
```

## The ideas that make it work

1. **Idempotency keys end to end.** The checkout sends a key tied to the order; the payment service passes a derived key to the provider. Retries at any layer return the original result instead of charging again.
2. **"Unknown" is a real state.** A timeout doesn't mean the charge failed, and treating it as failure invites a second charge. The payment waits in an unknown/pending state.
3. **Ask, don't guess.** A recovery process queries the provider's status API (or waits for its webhook) to learn what actually happened.
4. **State machine with atomic transitions.** Payments move through defined states; a late webhook and a retry can't both apply conflicting changes.
5. **Reliable follow-up events.** The status change and the "payment succeeded" event are saved together (outbox), so the order is always confirmed, even if a service crashes right after.
6. **Reconciliation.** Daily comparison with the provider's settlement reports catches anything that slipped through, such as a charge with no order, and fixes it (refund or fulfil).
7. **Friendly UX.** The customer sees "processing" instead of an error, avoiding the instinct to pay again.

## What to say in an interview

> "Idempotency keys from the client through to the payment provider; timeouts move the payment to UNKNOWN and a worker resolves it via the provider's status API or webhook; transitions are atomic in a state machine with an outbox for events; daily reconciliation against settlement files is the final safety net."

Deep version: [Design a Payment System](#/l/11-payments-uploads/payment-architecture).
