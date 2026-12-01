```flow
{"title": "The same payment can't be processed twice",
 "metrics": ["Payer debited"],
 "nodes": {"app": "📱 Payment app@0,50", "sw": "🔀 UPI switch@38,50", "pb": "🏦 Payer's bank@80,8", "rb": "🏦 Payee's bank@80,92"},
 "steps": [
  {"t": "Unique ID", "s": "The payment of ₹500 carries transaction ID T123.", "go": ["app>sw: pay ₹500 · T123", "sw>pb: debit T123"]},
  {"t": "Atomic debit", "s": "The bank checks the balance and debits, recording T123 in the same step.", "go": "pb>sw: debited", "m": {"Payer debited": "₹500"}},
  {"t": "Reply lost", "tag": "problem", "s": "The confirmation never reaches the app, which retries.", "go": ["sw>app!: lost", "app>sw: pay ₹500 · T123", "sw>pb: debit T123"]},
  {"t": "Seen it", "tag": "fix", "s": "The bank recognises T123 and refuses to debit again, like a cheque number already cleared.", "go": "pb>sw: already processed", "m": {"Payer debited": "+₹500 (once)"}},
  {"t": "Credit fails?", "tag": "result", "s": "If the payee's bank can't credit, the switch checks status and the debit is automatically reversed.", "go": ["sw>rb!: credit failed", "sw>pb: reverse T123"], "k": "A unique ID honoured by every party, atomic debits, status checks and automatic reversals."}
 ]}
```

**In one line:** every transaction has a globally unique ID that every party (app, payment switch, banks) uses to deduplicate; the payer's bank debits atomically with a balance check; and when a response is lost, the system **checks status** and reverses automatically instead of retrying blindly, so the same money can't be spent twice.

> [!REAL] The same cheque can't be cleared twice
> Every UPI payment carries a unique transaction ID, like a cheque number. Present the same one twice and the bank recognises it and refuses to debit you again.

## The parties

```mermaid
sequenceDiagram
  participant App as Payment app
  participant SW as Central switch
  participant PB as Payer's bank
  participant RB as Payee's bank
  App->>SW: pay ₹500, txnId=T123 (PIN-verified)
  SW->>PB: debit T123
  PB->>PB: atomic: balance ≥ 500? debit, record T123
  PB-->>SW: debited
  SW->>RB: credit T123
  RB-->>SW: credited
  SW-->>App: success
  Note over App,SW: if any response is lost → status check on T123, never a new txn
```

## The ideas that make it work

1. **Unique transaction ID everywhere.** The app generates an ID per payment; banks and the switch store it with a unique constraint. A duplicate request with the same ID returns the original result instead of debiting again.
2. **Atomic debit with a balance check.** The payer's bank debits in a single transaction (`balance >= amount`), serialised per account, so two simultaneous payments can't both spend the same balance.
3. **Strong authentication per transaction.** The PIN is verified by the payer's bank, binding the debit to that transaction ID.
4. **Timeouts → status check, not retry.** If a step times out, the transaction is "pending/deemed"; the switch and app query the status by ID. If the debit happened but the credit failed, an automatic **reversal** returns the money within a defined time window.
5. **Idempotent reversals.** Reversals are keyed by the original transaction ID, so they also happen exactly once.
6. **Settlement and reconciliation.** Interbank money movement happens in settlement cycles; reconciliation between switch and bank records catches mismatches and triggers adjustments.
7. **Wallet apps add their own ledger.** Apps with stored balances use double-entry ledgers with the same idempotency rules.

## What to say in an interview

> "The transaction ID is the idempotency key across the app, switch and both banks. The payer bank debits atomically with a balance check serialised per account. A lost response puts the transaction in pending; the parties resolve it by querying status by ID, and debits without a matching credit are auto-reversed, also keyed by the ID. Settlement reconciliation is the final check."

Related: [How Money Actually Moves](#/l/11-payments-uploads/how-money-moves).
