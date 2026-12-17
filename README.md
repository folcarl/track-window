# Track Window

A GPS log jumps from 179.9989° east to 179.9980° west in 30 seconds. Later, 510 seconds go missing. Which link belongs in the distance total?

**Check elapsed time first.** Keep the short hop and split its map geometry at 180°. With a 90-second threshold, start a new run after the long silence. This [synthetic crossing](fixtures/channel.csv) has 18 fixes and two runs. There is no evidence for a path between fixes 10 and 11.

[Open the single-file viewer after downloading it](https://github.com/folcarl/track-window/raw/refs/heads/main/viewer.html) · [5 rules](skills) · [V5 image](pack/skills.v5) · [Receipts](receipts) · [Apache-2.0](LICENSE)

![Channel crossing at the 90-second setting](docs/channel.jpg)

## Try the boundary

Open [viewer.html](viewer.html) locally or run the CLI. Both work offline with no package install. The viewer accepts the exact CSV header shown in the fixture, UTC timestamps ending in Z, up to three fractional digits, and unquoted decimal fields. Use a single track in acquisition order. The CLI needs Node 22.15+.

```sh
node src/cli.mjs fixtures/channel.csv --gap 90
node src/cli.mjs fixtures/channel.csv --gap 510 --geojson example.geojson
npm test
```

| Maximum interval | Runs | Time excluded | Linked metres | GeoJSON geometry per run |
| --- | ---: | ---: | ---: | --- |
| 90 s | 2 | 510 s | 4,406.27 | MultiLineString, LineString |
| [510 s](docs/threshold.jpg) | 1 | 0 s | 5,645.07 | MultiLineString |

The extra 1,238.81 m is the separation between two endpoints. Raising the threshold changes the estimate without adding a single observation. The CLI prints a summary without coordinates and only writes geometry when asked. It refuses to overwrite files. If a browser prevents local downloads, open **View export text** to select either JSON output.

## Verify the Knolo image

Use a clean checkout and Node 24. The development dependencies are pinned by the lockfile. Only the install step needs the registry.

```sh
npm ci --ignore-scripts --no-fund --no-audit
npm test
npm run verify
npm run build
npm run replay
```

- **Test** checks the self-contained viewer against its sources and runs the measurement suite, including 625 seam combinations, a circular-distance check and a UTC date change.
- **Verify** checks the image and runs both CLI commands against all five saved bundles. It also checks that a changed image and an edited result root fail.
- **Build** stages only five allowlisted files in a fresh home, runs Knolo Box and exports the skills scope. It compares the new bytes, state root and policy with the committed copies. The scope excludes user tracks, memory and transcripts.
- **Replay** mounts the pin in a separate temporary config, starts the actual MCP server on stdio, issues five searches, exports fresh caller-redacted bundles and checks their verification and citation output. It compares the plan, result and authorization roots and returned object IDs with the committed records. Fresh timestamps and bundle digests can differ.

```text
sha256     7cf8715f524b7af50b011f89a2e555992df352d1ae4f1392817294ec48881508
stateRoot  sha256-2029b24471497f845b5b8a0aac810409bce3ed333564ddac11beaccc6ef6c101
```

### Follow a single decision

```sh
npx --no-install knolo receipt verify receipts/continuity.receipt.json --pack pack/skills.v5
npx --no-install knolo receipt cite receipts/continuity.receipt.json --pack pack/skills.v5
```

| Search topic | Public rule | Portable outputs |
| --- | --- | --- |
| `sampling gap threshold` | [When should a gap interrupt a route?](skills/continuity/SKILL.md) | [receipt](receipts/continuity.receipt.json) · [verify](receipts/continuity.verify.json) · [cite](receipts/continuity.cite.json) |
| `antimeridian endpoint` | [How do I keep a 180-degree crossing local?](skills/wrap/SKILL.md) | [receipt](receipts/wrap.receipt.json) · [verify](receipts/wrap.verify.json) · [cite](receipts/wrap.cite.json) |
| `timestamp quarantine` | [What happens to a repeated time?](skills/clock/SKILL.md) | [receipt](receipts/clock.receipt.json) · [verify](receipts/clock.verify.json) · [cite](receipts/clock.cite.json) |
| `distance uncertainty` | [Which distance, if any, can I report?](skills/distance/SKILL.md) | [receipt](receipts/distance.receipt.json) · [verify](receipts/distance.verify.json) · [cite](receipts/distance.cite.json) |
| `private handoff` | [Which parts may travel in a public receipt?](skills/handoff/SKILL.md) | [receipt](receipts/handoff.receipt.json) · [verify](receipts/handoff.verify.json) · [cite](receipts/handoff.cite.json) |

The receipts verify retrieval and authorization against the pinned image. They cannot establish where a device travelled or whether a rule is correct. The numerical checks are independent. Redacted receipts still include query terms. All queries here are fixed, public topics.

## Method and limits

A longer interval breaks a run before any wrap calculation. A fix by itself becomes a Point. The [haversine estimate](https://www.movable-type.co.uk/scripts/latlong.html) uses a 6,371 km sphere. Only original accepted pairs contribute distance. [RFC 7946 §3.1.9](https://www.rfc-editor.org/rfc/rfc7946.html#section-3.1.9) motivates separate line parts at the seam. Display latitude there is linearly interpolated. An observation exactly at ±180° can continue on either side without adding a one-vertex line.

Repeated times, invalid rows, polar endpoints and ambiguous half turns on a linked pair stop the audit. No altitude, ellipsoidal correction or road network is used. Device drift can add apparent motion and sparse sampling can miss turns. The viewer is a diagnostic sketch for local tracks. Keep private tracks and resulting geometry outside the repository.

The [proof script](scripts/pack.mjs) follows Knolo's [mount](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [receipt](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [citation](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md) guides. Maintainers can regenerate the viewer with `npm run viewer`. The initial `npm run proof` writes a new receipts directory and intentionally refuses to replace a published one. Use `npm run replay` for everyday checks.
