# Linked distance and uncertainty

This is an audit of sampled motion. It cannot recover the full physical distance travelled.

- For each accepted pair convert degrees to radians. Set a = sin²(deltaLatitude / 2) + cos(latitude1) cos(latitude2) sin²(shortDeltaLongitude / 2). Clamp a to [0,1]. The spherical arc is 2 R atan2(sqrt(a), sqrt(1-a)). State the chosen radius. The sample uses R = 6,371,000 metres.
- A 0.02° equatorial link spans about 2,223.9 m on that sphere, including a link from 179.99° to -179.99°. Compute this once, not again for the split geometry. A stopped device can add apparent travel through measurement noise. Sparse endpoints can miss bends. Avoid describing the sum as a strict lower bound.
- Keep observed fix count, accepted link count and seconds, omitted pairs and seconds, linked metres and threshold together. Speed on accepted pairs uses accepted time only. If no pair qualifies, show speed as unavailable.
- If someone requests survey, road or navigation accuracy, ask for datum, device accuracy and required error budget. A spherical sum omits ellipsoid, altitude, road matching, turns between samples and all travel during excluded intervals.

Cross-check a known equatorial case by evaluating 2 pi R times the absolute angle divided by 360. Reverse the order of coordinates with fresh increasing timestamps and verify equal length.
