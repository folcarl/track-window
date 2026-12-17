const byId = id => document.getElementById(id);
const slider = byId('gap');
const map = byId('map');
let input = synthetic, result, showDemo = true, version = 0;

const seconds = n => {
  const minutes = Math.floor(n / 60);
  return minutes >= 60 ? (n / 3600).toFixed(1) + ' h'
    : minutes ? minutes + 'm ' + Math.floor(n % 60).toString().padStart(2,'0') + 's'
    : Number(n.toFixed(3)) + 's';
};
const lengthLabel = m => m >= 1000 ? Number((m / 1000).toFixed(m >= 1e6 ? 0 : 3)) + ' km' : Number(m.toFixed(1)) + ' m';
const countLabel = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
function draw(data) {
  const { fixes, runs, events } = data;
  const small = window.innerWidth <= 600;
  const w = small ? 530 : 850, h = small ? 312 : 348, pad = small ? 37 : 55;
  map.setAttribute('viewBox', [0,0,w,h].join(' '));
  const middle = fixes.reduce((sum, f) => sum + f.lat, 0) / fixes.length;
  const scaleX = Math.max(Math.cos(rad(middle)), .000001);
  let x = fixes[0].lon;
  const xy = fixes.map((f, i) => {
    if (i) x += shortDelta(fixes[i - 1].lon, f.lon);
    return [x, f.lat];
  });
  const lons = xy.map(p => p[0]), lats = xy.map(p => p[1]);
  const lo = Math.min(...lons), hi = Math.max(...lons);
  const bottom = Math.min(...lats), top = Math.max(...lats);
  const scale = Math.min((w - pad*2) / Math.max((hi-lo) * scaleX, .000001),
    (h - 95) / Math.max(top-bottom, .000001));
  const X = a => (w / 2 + (a-(hi + lo)/2) * scale * scaleX).toFixed(2);
  const Y = a => (h / 2 - (a-(top + bottom)/2) * scale).toFixed(2);
  const P = xy.map(([a,b]) => [X(a), Y(b)]);
  const lines = [];
  function path(d, color, stroke=1, dash='') {
    lines.push('<path d="' + d + '" stroke="' + color + '" fill="none" stroke-width="' + stroke + '" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="' + dash + '"/>');
  }
  function dot([a,b], fill, stroke, r, t=2) {
    lines.push('<circle cx="' + a + '" cy="' + b + '" fill="' + fill + '" stroke="' + stroke + '" r="' + r + '" stroke-width="' + t + '"/>');
  }
  function note(a,b,text,color,align='middle') {
    lines.push('<text x="' + a + '" y="' + b + '" text-anchor="' + align + '" fill="' + color + '" font-size="' + (small?16:14) + '">' + text + '</text>');
  }
  for (let i=0;i<12;i++) path('M'+(w*(i+.5)/12)+' 32 V'+(h-30),'#1b4350');
  for (let i=0;i<6;i++) path('M20 '+(32+i*(h-62)/5)+' H'+(w-20),'#1b4350');
  const left = Math.ceil((lo-180)/360), right = Math.floor((hi-180)/360);
  if (right - left < 6) {
    for (let i=left;i<=right;i++) {
      const at = X(180 + i*360);
      path('M'+at+' 32 V'+(h-30), '#8caed2', 1.5, '5 6');
      note(at, 23, '180°', '#b7d8fd');
    }
  }
  for (const run of runs) {
    const coords = P.slice(run.first,run.last+1);
    if (coords.length > 1) {
      const d = 'M' + coords.map(pair => pair.join(' ')).join(' L');
      path(d, '#155659', 10);
      path(d, '#83f0ce', 3.5);
    }
  }
  const step = Math.ceil(P.length / (small ? 55 : 140));
  for (let i=0;i<P.length;i+=step) dot(P[i], '#0b303d', '#86eed0', 4);
  const breaks = events.filter(e => e.kind === 'gap');
  for (const e of breaks.slice(0,200)) {
    for (const i of [e.from,e.to]) dot(P[i], '#0b303d', '#ffc38d', 6.5, 3);
  }
  if (showDemo && breaks.length === 1) {
    const e = breaks[0], a = (Number(P[e.from][0]) + Number(P[e.to][0])) / 2;
    const b = (Number(P[e.from][1]) + Number(P[e.to][1])) / 2;
    note(a, b+4, seconds(e.seconds), '#ffc38d');
  }
  dot(P[0],'#0b303d','#fff',7);
  if (P.length>1) dot(P.at(-1),'#fff','#0b303d',7);
  if (showDemo) {
    note(P[0][0], Number(P[0][1])+28,'START','#cae1e1');
    note(P.at(-1)[0],Number(P.at(-1)[1])-17,'END','#cae1e1');
  }
  // All SVG fragments are built from validated numbers and fixed strings.
  map.innerHTML = lines.join('');
}

let geometryText = false;
function showText() {
  byId('raw').value = result && byId('plain').open
    ? JSON.stringify(geometryText ? result.geojson : result.summary, null, 2) : '';
}
byId('plain').ontoggle = showText;
for (const id of ['showSummary', 'showGeo']) byId(id).onclick = () => {
  geometryText = id === 'showGeo';
  showText();
  byId('raw').select();
};
function update() {
  if (!input) return;
  const threshold = Number(slider.value);
  try {
    result = audit(input, threshold);
    byId('status').textContent = '';
  } catch (e) {
    if (!result) throw e;
    slider.value = result.summary.gapSeconds;
    byId('status').textContent = e.message + '. Keeping the previous threshold.';
    return;
  }
  showText();
  const { summary: s, events, fixes } = result;
  byId('name').textContent = showDemo ? 'Channel crossing' : 'Local track';
  byId('source').textContent = (showDemo ? 'Synthetic GPS track' : 'Local CSV')
    + '  ·  ' + fixes.length + ' fixes  ·  ' + seconds((fixes.at(-1).ms - fixes[0].ms)/1000) + ' elapsed';
  byId('count').textContent = countLabel(s.runs, 'run') + '  /  ' + countLabel(s.gapCount,'gap') + '  /  ' + countLabel(s.seamCuts,'seam cut');
  byId('length').textContent = lengthLabel(s.linkedMetres);
  byId('time').textContent = seconds(s.linkedSeconds);
  byId('omitted').textContent = seconds(s.excludedSeconds);
  byId('limit').textContent = threshold + ' s';
  byId('rule').textContent = 'Link fixes up to ' + threshold + ' seconds apart. Longer intervals start a new run.';
  byId('total').textContent = s.acceptedPairs + ' / ' + (s.fixes - 1) + ' linked';
  document.querySelectorAll('[data-t]').forEach(btn=>btn.setAttribute('aria-pressed', btn.dataset.t === slider.value));
  const list = byId('events');
  list.replaceChildren();
  for (const e of events.slice(0, 3)) {
    const item = document.createElement('div');
    item.className = 'item';
    const icon = document.createElement('i');
    icon.className = e.kind;
    const block = document.createElement('div');
    const heading = document.createElement('strong');
    const label = document.createElement('p');
    heading.textContent = e.kind === 'seam' ? '180° crossing' : seconds(e.seconds) + ' gap';
    label.textContent = 'Fix ' + (e.from + 1) + ' → ' + (e.to + 1)
      + (e.kind === 'seam' ? ' · keep distance, split map' : ' · no distance added');
    block.append(heading, label);
    item.append(icon, block);
    list.append(item);
  }
  if (events.length === 0 || events.length > 3) {
    const label = document.createElement('p');
    label.className = 'sub';
    label.textContent = events.length ? '+' + (events.length - 3) + ' more events'
      : fixes.length === 1 ? 'One isolated fix.' : 'No gaps or seam cuts.';
    list.append(label);
  }
  draw(result);
}
function load(text, demo) {
  result = null;
  byId('plain').open = false;
  byId('raw').value = '';
  geometryText = false;
  input = text;
  showDemo = demo;
  const error = byId('status');
  const controls = document.querySelectorAll('[data-t], #summary, #geo, #gap');
  for (const c of controls) c.disabled = false;
  error.textContent = '';
  slider.value = '90';
  try {
    if (!text) throw new Error('No track data.');
    if (parse(text).length > 25000) throw new Error('Limit the viewer to 25,000 fixes.');
    update();
  } catch (e) {
    error.textContent = e.message + ' Load a valid CSV or the demo.';
    input = null;
    result = null;
    map.replaceChildren();
    for (const id of ['source','count','length','time','omitted','rule','total','events','limit']) byId(id).replaceChildren();
    byId('name').textContent = 'Check the input';
    for (const c of controls) c.disabled = true;
  }
}
function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url), 5000);
}
byId('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const selected = ++version;
  if (file.size > 2 * 1024 * 1024) {
    load('', false);
    byId('status').textContent = 'The offline viewer accepts CSV files up to 2 MiB. Use the CLI for larger files.';
    return;
  }
  try {
    const csv = await file.text();
    if (version === selected) load(csv, false);
  } catch { if (version === selected) load('', false); }
};
byId('reset').onclick = () => { ++version; load(synthetic, true); };
slider.oninput = update;
for (const btn of document.querySelectorAll('[data-t]')) btn.onclick=()=>{ slider.value=btn.dataset.t; update(); };
byId('summary').onclick=()=>download('summary.json', JSON.stringify(result.summary,null,2), 'application/json');
byId('geo').onclick=()=>download('runs.geojson', JSON.stringify(result.geojson,null,2), 'application/geo+json');
byId('sample').onclick=()=>download('channel.csv', synthetic, 'text/csv');
window.addEventListener('resize', ()=>{ if(result) draw(result); });
load(synthetic, true);
