```flow
{"title": "Find the closest free driver, once",
 "nodes": {"r": "🧍 Rider@0,50", "disp": "🧩 Dispatcher@38,50", "cells": "🗺️ Map cells@75,0", "d1": "🚗 Driver 1@100,50", "d2": "🚗 Driver 2@75,100"},
 "steps": [
  {"t": "Request", "s": "The rider's pickup point maps to a hexagonal map cell.", "go": "r>disp: pickup here"},
  {"t": "Look nearby", "s": "The dispatcher checks that cell and the ring around it for free drivers.", "go": ["disp>cells: free in cell + ring?", "cells>disp: drivers 1, 2"]},
  {"t": "Best ETA", "tag": "idea", "s": "Rank by estimated time to pickup on real roads, not straight-line distance.", "note": {"d1": "3 min", "d2": "6 min"}},
  {"t": "Claim atomically", "tag": "problem", "s": "Another dispatcher also wants driver 1. A compare-and-set on the driver's status lets only one claim succeed.", "go": "disp>d1: claim if FREE", "note": {"d1": "+claimed"}},
  {"t": "Offer", "tag": "result", "s": "Driver 1 gets the offer; if they decline, the next best is tried.", "go": ["d1>disp: accept", "disp>r: driver 3 min away"], "k": "Spatial index for 'who's near', ETA for ranking, atomic claim so nobody is double-booked."}
 ]}
```

Drivers' live positions sit in memory on a map grid, so finding nearby drivers means looking in a few grid cells. Candidates are ranked by real travel time, and the chosen driver is locked with an atomic status change so nobody else can grab them.

> [!REAL] The auto stand outside the station
> The coordinator doesn't phone every auto in the city; he looks at the autos waiting nearby and sends you to the closest free one. Once he points at an auto, nobody else can take it.

## The flow

```mermaid
flowchart LR
  D[Drivers: location every few seconds] --> L[Location service]
  L --> G[(In-memory grid<br/>cell → available drivers)]
  R[Rider requests trip] --> M[Matching]
  M --> G
  M --> E[ETA / routing service]
  M --> S{Atomic: driver AVAILABLE → ASSIGNED}
  S -- won --> O[Offer to driver, accept within ~10 s]
  S -- lost --> M
```

## The ideas that make it work

1. **Spatial indexing.** The map is divided into cells (geohash, quadtrees, or hexagonal grids such as H3). Each cell holds the IDs of available drivers. Finding drivers near a pickup = check its cell and neighbours, which is constant time no matter how many drivers exist worldwide.
2. **Only the latest location matters for matching.** Millions of position updates per second are kept in memory (latest value only); the full history is streamed elsewhere for analytics.
3. **Rank by ETA, not distance.** A driver 500 m away across a river or on the wrong side of a highway may be 10 minutes away. A routing engine estimates real arrival times.
4. **Batched matching.** Instead of greedily assigning each request instantly, collecting requests for a second or two and solving the assignment for all of them reduces total waiting time across the city.
5. **No double assignment.** Two riders can't get the same driver: driver state changes atomically from available to assigned; the loser moves to the next candidate.
6. **Partitioning by city/region.** Location indexes and matching run per region, so load and failures stay local.
7. **Supply/demand signals.** The same grid feeds surge pricing and driver positioning suggestions.

## What to say in an interview

> "Driver locations stream into an in-memory geospatial index of cells (H3 or geohash); matching reads the pickup cell and its neighbours, ranks candidates by routing ETA, and claims a driver with an atomic AVAILABLE→ASSIGNED transition before sending the offer. The index is partitioned by region, and requests can be batch-matched for better city-wide pickup times."

Deep version: [Design a Ride-Sharing Service](#/l/10-hld-case-studies/ride-sharing).
