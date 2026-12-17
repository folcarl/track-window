import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { audit } from './track.mjs';

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { gap: { type: 'string' }, geojson: { type: 'string' } },
  });
  if (positionals.length !== 1) throw new Error('Usage: node src/cli.mjs input.csv [--gap 90] [--geojson new-file.geojson]');
  const { summary, geojson } = audit(readFileSync(positionals[0], 'utf8'), Number(values.gap ?? 90));
  if (values.geojson !== undefined) {
    writeFileSync(values.geojson, JSON.stringify(geojson, null, 2) + '\n', { flag: 'wx' });
  }
  console.log(JSON.stringify(summary, null, 2));
} catch (error) {
  console.error(error.code ? 'Local operation failed (' + error.code + '). Check paths and choose a new output name.' : error.message);
  process.exitCode = 1;
}
