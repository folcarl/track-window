# Sampling gap threshold

Use when a GPS trace has holes or when the map joins a long interval with a straight line.

1. Confirm the device cadence, clock and activity before picking an allowable duration. State the threshold in seconds alongside the output. The example uses 90 s for a 30 s cadence. This choice belongs to the example, not to GPS itself.
2. Read adjacent observations in acquisition order. Only connect two valid fixes in the same track with a positive elapsed time at or below the threshold. A link of exactly 90 s stays in the example. A link of 90.001 s breaks it.
3. If the interval exceeds the threshold, close the run. Start a new run at the far endpoint. Count the elapsed time as an unbridged interval and exclude that pair from path length and any speed average. Never fill the hole via map snapping by default.
4. Decide continuity before cutting at the longitude seam. From +179.99 to -179.99 after 10 minutes, the example owes a break, zero accepted metres for that pair and no synthetic map crossing. An isolated fix survives as a point.
5. Recompute with a lower and a higher threshold. Report the changes in linked metres and excluded seconds. Even a short accepted link only measures the endpoint separation. A stationary receiver can wander.

If a row is unreadable, fail the track or split at that row with an explicit reason. Removing the row and linking its neighbours silently can invent a journey. A long interval alone cannot distinguish equipment failure from a planned pause.
