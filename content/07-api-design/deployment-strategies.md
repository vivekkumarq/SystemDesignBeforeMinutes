```flow
{"title": "Shipping v2 without a scary night",
 "metrics": ["Traffic on v2", "Errors"],
 "nodes": {"u": "👥 Users@0,50", "lb": "⚖️ Router@38,50", "v1": "🟦 v1 fleet@90,10", "v2": "🟩 v2 fleet@90,90"},
 "steps": [
  {"t": "Recreate", "tag": "problem", "s": "Stop v1, start v2. Simple, but users get errors in between.", "down": "v1", "go": "u>lb", "m": {"Errors": "!site down"}},
  {"t": "Blue-green", "tag": "idea", "s": "Run v2 fully alongside v1 and test it. Then flip the router in one go, and flip back if anything breaks.", "up": "v1", "add": "lb-v1", "go": ["u>lb", "lb>v2: 100%"], "m": {"Traffic on v2": "100%", "Errors": "+0"}},
  {"t": "Canary", "tag": "idea", "s": "Safer still: send 5% of users to v2 and watch error rates and latency.", "go": ["u>lb", ["lb>v1: 95%", "lb>v2: 5%"]], "m": {"Traffic on v2": "5%"}},
  {"t": "Canary looks bad", "tag": "problem", "s": "v2's error rate is 3× higher. Only 5% of users were affected.", "go": "lb>v2!: 500s", "m": {"Errors": "!3× on v2"}},
  {"t": "Roll back", "tag": "result", "s": "Send everyone back to v1 at once. Fix, then try the canary again.", "down": "v2", "go": ["u>lb", "lb>v1: 100%"], "m": {"Traffic on v2": "0%", "Errors": "+normal"}, "k": "Rolling and canary reduce risk gradually; blue-green gives an instant rollback. Feature flags let you turn code off without redeploying."}
 ]}
```

Most outages are caused by changes. A deployment strategy decides how a new version replaces the old one, and therefore how many users a bad release can hurt and how quickly you can undo it.

## Recreate (big bang)

Stop the old version, start the new one.
- **Pros:** simplest; no two versions running together.
- **Cons:** downtime; a bad release hits everyone at once.
- **Use for:** dev environments, batch jobs, or when two versions genuinely cannot coexist.

> [!REAL] Closing the shop for renovation
> Shut the shop, renovate, reopen. Simple, but customers are turned away while you work.

## Rolling deployment

Replace instances a few at a time: take one out of the load balancer, upgrade it, health-check it, put it back, repeat.

```mermaid
flowchart LR
  subgraph Step1["Step 1"]
    a1[v1] --- a2[v1] --- a3[v1] --- a4[v2]
  end
  subgraph Step2["Step 2"]
    b1[v1] --- b2[v1] --- b3[v2] --- b4[v2]
  end
  subgraph Step3["Done"]
    c1[v2] --- c2[v2] --- c3[v2] --- c4[v2]
  end
  Step1 --> Step2 --> Step3
```

- **Pros:** no downtime; no extra capacity needed; the default in Kubernetes.
- **Cons:** v1 and v2 serve traffic **at the same time**, so they must be compatible; rollback is another slow rolling deploy; a bad release gradually reaches everyone unless health checks catch it.

> [!REAL] Repainting a building one floor at a time
> Residents move between floors while each floor is painted. There's no downtime, but for a while some floors are old and some are new.

## Blue-green deployment

Run two complete environments. **Blue** serves all traffic (v1). Deploy v2 to **green**, test it, then switch the router to green in one step. Blue stays ready.

```mermaid
flowchart LR
  U[Users] --> R{Router / LB}
  R -- "100% (live)" --> B[Blue: v1]
  R -. "0% → switch" .-> G[Green: v2]
```

- **Pros:** instant switch and **instant rollback** (switch back); you can test green with production config before it gets traffic.
- **Cons:** double the infrastructure during the release; database changes must work for both versions; in-flight sessions and long connections need draining; the switch moves everyone at once, so a subtle bug affects all users until noticed.

> [!REAL] A second, identical stage
> A concert has two stages. While band A plays on the blue stage, band B sets up on the green one; the lights switch to green in a second. If something's wrong, switch back.

## Canary release

Send a **small percentage** of traffic to the new version, watch metrics, and gradually increase: 1% → 5% → 25% → 50% → 100%.

```mermaid
flowchart LR
  U[Users] --> R{Router}
  R -- 95% --> S[Stable v1]
  R -- 5% --> C[Canary v2]
  C --> M[Compare errors, latency, business metrics]
```

- **Pros:** limits the **blast radius**; real production traffic validates the release; can be **automated** (progressive delivery tools compare canary metrics against the baseline and roll back automatically).
- **Cons:** more complex routing and monitoring; needs enough traffic for statistically meaningful comparison; both versions run together (compatibility again).
- Canary by user segment too: employees first, then one region, then everyone.

> [!REAL] The canary in the coal mine
> Miners carried a canary; if it got sick, they left. Send 1% of users to the new version first; if errors rise, roll back before most people notice. Big apps release to a small percentage of users first in the same way.

## Related techniques

### Feature flags
Deploy code with the new behaviour **switched off**, then enable it for chosen users at runtime. Separates **deploying** from **releasing**: a bad feature is turned off in seconds without a redeploy. Requires discipline to remove old flags.

> [!REAL] A light switch for features
> The code ships "off" and you flip the switch for 5% of users, then everyone. If it misbehaves, switch it off without a redeploy.

### Shadow (dark) traffic
Copy real requests to the new version without returning its responses to users. Compare results and performance with zero user impact. Be careful with side effects (writes, emails, payments).

> [!REAL] A trainee shadowing a senior
> The trainee handles the same cases as the senior in parallel, but only the senior's decisions count. The new service receives copies of real traffic, and its answers are compared but never shown to users.

### A/B testing
Route users to variants to measure **business outcomes** (conversion, engagement), not release safety. Uses the same traffic-splitting machinery as canaries.

## Comparison

| Strategy | Downtime | Rollback speed | Extra cost | Blast radius | Complexity |
|---|---|---|---|---|---|
| Recreate | Yes | Slow | None | Everyone | Lowest |
| Rolling | No | Slow (roll back again) | Little | Grows over the rollout | Low |
| Blue-green | No | Instant | 2× during release | Everyone at switch | Medium |
| Canary | No | Fast (shift traffic back) | Small | Small, controlled | Higher |

## Supporting practices

### Backward-compatible database changes: expand and contract
Because old and new versions run at the same time, schema changes are done in steps:
1. **Expand:** add the new column/table; old code ignores it.
2. Deploy code that writes to both old and new, and reads the old.
3. **Backfill** existing data.
4. Deploy code that reads the new.
5. **Contract:** remove the old column once nothing uses it.

Never rename or drop a column in the same release that stops using it.

> [!REAL] Renaming a road
> When a road is renamed, the old name stays on signboards alongside the new one for a year before it's removed. Add the new column, write both, migrate readers, then drop the old column.

### Trunk-based development
Developers merge small changes into the main branch frequently (at least daily), keeping it always releasable, with unfinished work hidden behind feature flags. Short-lived branches avoid painful merges and make continuous deployment possible. It pairs naturally with canaries and flags.

### Automate the safety net
- Health checks and readiness probes gate every step.
- Automatic rollback when error rate or latency crosses thresholds.
- Deploy during staffed hours; freeze during peak events.

> [!INTERVIEW] A safe release process
> "Main is always releasable (trunk-based, feature flags for unfinished work). CI builds one artifact, deploys to staging, then canaries in production at 1% for 15 minutes with automatic comparison of error rate and p99 against the baseline, then 10%, 50%, 100%. Schema changes use expand-and-contract so both versions can run together, and any feature can be switched off by flag."

## Key takeaways

- Rolling: no downtime, cheap, slow rollback. Blue-green: instant switch and rollback, double cost. Canary: smallest blast radius, needs good metrics.
- Feature flags separate deploying from releasing.
- Running two versions at once requires backward compatibility, especially in the database (expand and contract).
- Trunk-based development plus automated, progressive rollouts make frequent releases safe.
