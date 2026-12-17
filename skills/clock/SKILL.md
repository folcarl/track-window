# Timestamp quarantine

When time repeats, reverses or arrives without an offset, keep the original file and identify the offending record. This procedure is for a single ordered track with one clock.

- Use explicit UTC instants. Reject absent zones instead of applying the analyst's desktop time zone. Parse the calendar strictly. A parser that silently rolls 31 April into May can manufacture a long interval.
- Require monotone increasing instants. For identical repeats, retain a count and a documented policy before deduplication. Two different positions at the same time cannot define a finite speed. The reference tool rejects both kinds of repeats.
- Check device resets, interleaved devices and file boundaries if time goes backwards. Do not sort the rows or merge track IDs to make the chart continuous.
- A record at 23:59:50Z and a record tomorrow at 00:00:20Z differ by 30 seconds. Crossing the longitude seam does not add or subtract a calendar day. Use elapsed UTC time to choose the break.
- Keep a one-based row number and a brief reason on failure. Do not paste the location into a shared error report. Require correction and rerun before emitting a route.
