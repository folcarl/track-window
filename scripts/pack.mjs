import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
const pack = join(project, 'pack');
const temporary = join(project, '.work');
mkdirSync(temporary, { recursive: true });
const home = mkdtempSync(join(temporary, 'run-'));
const env = { HOME: home, USERPROFILE: home, TMP: home, TEMP: home, TMPDIR: home, NO_COLOR: '1' };
for (const key of ['SystemRoot', 'WINDIR', 'PATH', 'LANG']) {
  if (process.env[key]) env[key] = process.env[key];
}
const bin = (name, script) => join(project, 'node_modules', '@knolo', name, 'bin', script + '.mjs');
const cli = bin('cli', 'knolo');
const mcp = bin('mcp', 'knolo-mcp');
const box = bin('box', 'knolo-box');
const options = { cwd: home, env, windowsHide: true, timeout: 30000 };
const run = (program, ...args) => execFileSync(process.execPath, [program, ...args], { ...options, encoding: 'utf8' }).trim();
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
const cases = [
  ['continuity', 'sampling gap threshold'],
  ['wrap', 'antimeridian endpoint'],
  ['clock', 'timestamp quarantine'],
  ['distance', 'distance uncertainty'],
  ['handoff', 'private handoff'],
];

function build() {
  // Only these five plain text inputs are eligible. No host plugin is installed.
  const skills = join(home, 'skills');
  const managed = join(home, 'empty');
  mkdirSync(managed);
  for (const [id] of cases) {
    const source = join(project, 'skills', id, 'SKILL.md');
    assert(lstatSync(source).isFile());
    mkdirSync(join(skills, id), { recursive: true });
    copyFileSync(source, join(skills, id, 'SKILL.md'));
  }
  const config = join(home, 'box.config.json');
  run(box, 'init', '--config', config, '--root', home, '--skills', skills,
    '--managed-skills', managed, '--agent', 'publisher');
  const { output } = read(config);
  assert(resolve(output).startsWith(home + sep));
  run(box, 'build', '--config', config);
  const stage = join(home, 'exported');
  const report = JSON.parse(run(box, 'export', '--config', config, '--out', stage,
    '--scope', 'skills', '--license', 'Apache-2.0'));
  assert.deepEqual(report.images.map(i => i.scope), ['skills']);
  const { sha256, stateRoot, chunks } = report.images[0];
  const artifact = join(stage, 'skills.v5');
  assert.equal(digest(artifact), sha256);
  assert(chunks >= cases.length);
  run(cli, 'verify', artifact);
  const pin = { sha256, stateRoot, chunks };
  if (existsSync(pack)) {
    assert.deepEqual(pin, read(join(pack, 'pin.json')));
    assert.equal(digest(join(pack, 'skills.v5')), sha256);
    assert.equal(digest(join(output, 'policy.json')), digest(join(pack, 'policy.json')));
    console.log('Rebuilt the pinned image byte-for-byte.');
  } else {
    mkdirSync(pack);
    copyFileSync(artifact, join(pack, 'skills.v5'));
    copyFileSync(join(output, 'policy.json'), join(pack, 'policy.json'));
    save(join(pack, 'pin.json'), pin);
    console.log(pin);
  }
}

function mount() {
  const config = join(home, 'reader.json');
  const { sha256 } = read(join(pack, 'pin.json'));
  const image = join(pack, 'skills.v5');
  assert.equal(digest(image), sha256);
  const audit = join(home, 'audit');
  mkdirSync(audit);
  run(cli, 'mount', 'add', 'sha256:' + sha256, '--config', config, '--path', image,
    '--policy', join(pack, 'policy.json'), '--agent', 'route-auditor', '--audit-dir', audit);
  return { config, audit, image };
}

async function connect(config) {
  const child = spawn(process.execPath, [mcp, '--config', config],
    { ...options, timeout: 90000, stdio: ['pipe', 'pipe', 'inherit'] });
  const done = once(child, 'close');
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const input = lines[Symbol.asyncIterator]();
  let seq = 0;
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  async function rpc(method, params) {
    const id = ++seq;
    send({ id, method, params });
    for (;;) {
      const line = await input.next();
      if (line.done) throw new Error('MCP stream closed before reply');
      const packet = JSON.parse(line.value);
      if (packet.id !== id) continue;
      if (packet.error) throw new Error(packet.error.message);
      if (packet.result.isError) throw new Error(packet.result.content[0].text);
      return packet.result;
    }
  }
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {},
    clientInfo: { name: 'track-window', version: '1.0.0' } });
  send({ method: 'notifications/initialized' });
  return {
    async query(query) {
      const reply = await rpc('tools/call', { name: 'knolo_search', arguments: { query, limit: 1 } });
      return reply.structuredContent ?? JSON.parse(reply.content[0].text);
    },
    async close() {
      child.stdin.end();
      const [code] = await done;
      assert.equal(code, 0);
    },
  };
}

function check(file, topic) {
  const image = join(pack, 'skills.v5');
  const pin = read(join(pack, 'pin.json'));
  const bundle = read(file);
  assert.deepEqual(bundle.redacted, { caller: true });
  assert(!('caller' in bundle.receipt || 'recordDigest' in bundle.receipt));
  assert.equal(bundle.receipt.query, topic);
  assert.equal(bundle.receipt.match, 'all');
  assert.equal(bundle.receipt.returned.length, 1);
  const outputs = ['verify', 'cite'].map(op => JSON.parse(run(cli, 'receipt', op, file, '--pack', image)));
  const [v, cite] = outputs;
  assert.equal(v.ok, true);
  assert.equal(v.decision, 'allow');
  assert.equal(v.integrity, 'record-and-replay');
  assert.equal(v.byteSha256, pin.sha256);
  assert.equal(v.stateRoot, pin.stateRoot);
  assert.equal(cite.bundleSha256, 'sha256-' + digest(file));
  assert.deepEqual(cite.pack, bundle.pack);
  return { verify: v, cite };
}

async function proof(where) {
  const { config, audit } = mount();
  const server = await connect(config);
  try {
    for (const [id, topic] of cases) {
      const result = await server.query(topic);
      assert.equal(result.hits.length, 1);
      const hit = result.hits[0];
      assert(hit.excerpt.includes('skills/' + id + '/SKILL.md'), topic);
      const matches = readdirSync(audit).filter(f => /^qr_[a-z0-9]+\.json$/.test(f))
        .map(f => read(join(audit, f))).filter(entry => entry.query === topic);
      assert.equal(matches.length, 1);
      const file = join(where, id + '.receipt.json');
      run(cli, 'receipt', 'export', matches[0].receiptId, '--config', config, '--redact', '--out', file);
      const record = read(file).receipt;
      assert.equal(record.returned[0].objectId, hit.objectId);
      const resultFiles = check(file, topic);
      for (const [kind, data] of Object.entries(resultFiles)) {
        save(join(where, id + '.' + kind + '.json'), data);
      }
      if (where !== canonical) {
        const published = read(join(canonical, id + '.receipt.json')).receipt;
        for (const key of ['planRoot', 'resultRoot']) {
          assert.equal(record.queryResult[key], published.queryResult[key]);
        }
        assert.equal(record.authorization.authorizationRoot, published.authorization.authorizationRoot);
        assert.deepEqual(record.returned, published.returned);
      }
      console.log(id, 'matched expected rule, exported, verified, cited');
    }
  } finally {
    await server.close();
  }
}

function verify() {
  const image = join(pack, 'skills.v5');
  const pin = read(join(pack, 'pin.json'));
  assert.equal(digest(image), pin.sha256);
  run(cli, 'verify', image);
  for (const [id, topic] of cases) {
    const file = join(canonical, id + '.receipt.json');
    for (const [kind, data] of Object.entries(check(file, topic))) {
      assert.deepEqual(data, read(join(canonical, id + '.' + kind + '.json')));
    }
    console.log(id, 'pinned receipt and both CLI outputs verified');
  }
  // A changed image or a changed replay result must fail even when the other input is intact.
  const wrongImage = join(home, 'changed.v5');
  const bytes = readFileSync(image);
  bytes[bytes.length >> 1] ^= 1;
  writeFileSync(wrongImage, bytes, { flag: 'wx' });
  const first = join(canonical, 'continuity.receipt.json');
  const edited = read(first);
  const root = edited.receipt.queryResult.resultRoot;
  edited.receipt.queryResult.resultRoot = root.slice(0, -1) + (root.endsWith('0') ? '1' : '0');
  const wrongFile = join(home, 'changed.receipt.json');
  save(wrongFile, edited);
  for (const [file, data] of [[first, wrongImage], [wrongFile, image]]) {
    assert.throws(() => execFileSync(process.execPath, [cli, 'receipt', 'verify', file, '--pack', data],
      { ...options, stdio: 'pipe' }), error => Number.isInteger(error.status) && error.status > 0);
  }
  console.log('Negative controls passed: changed image and changed result root both rejected.');
}

const canonical = join(project, 'receipts');
try {
  switch (process.argv[2]) {
    case 'build': build(); break;
    case 'proof':
      mkdirSync(canonical);
      await proof(canonical);
      break;
    case 'verify': verify(); break;
    case 'replay': await proof(home); break;
    default: throw new Error('Choose build, proof, verify or replay.');
  }
} finally {
  if (dirname(home) === temporary && basename(home).startsWith('run-')) {
    rmSync(home, { recursive: true, force: true });
  }
}
