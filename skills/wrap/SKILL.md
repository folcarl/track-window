# Antimeridian endpoint handling

Use this procedure to export a continuous sampled run near the ±180° longitude seam. This is a cartographic seam, independent of calendar date or time zone.

- Read GeoJSON positions as longitude then latitude in degrees. Validate ranges before wrapping anything. Keep the shortest signed delta in [-180°,180°]. For a raw change greater than 180°, subtract 360°. Below -180°, add 360°. Thus +179.98° to -179.99° goes east by 0.03°.
- Reject the ambiguous choice of exactly half a turn unless a direction is supplied. Do not infer a route over a pole from longitude alone.
- For an interior crossing, let the unwrapped destination equal the start plus the short delta. Find the fraction (seam - start) / delta. Interpolate latitude linearly at that fraction for display. End the first line at +180° for eastbound travel and start the next at -180° with the same latitude. Reverse those signs westbound.
- A fix exactly on the boundary needs care. Represent it on the side nearest the next off-seam fix. If the preceding part ended on the other side, finish that part first. Keep +180° and -180° at equal latitude co-located. Avoid a line part with only a single vertex.
- Count distance on the original accepted pair once, before inserting display vertices. One run can produce several line parts. No exported line edge should span more than 180°.

Check RFC 7946 sections 3.1.1 and 3.1.9 for coordinate order, straight coordinate interpolation and cutting multipart geometry. Long arcs and polar navigation require a different model.
