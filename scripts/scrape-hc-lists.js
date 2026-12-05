#!/usr/bin/env node
// Fetch the Delhi and Karnataka High Court cause lists currently published and
// record which known advocates appear. One gzipped JSON Lines file per court per
// day; re-running a day rewrites identical bytes.
//
//   npm run scrape:hc                      # both courts
//   npm run scrape:hc -- --court=delhi

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { extractText } from './lib/pdf-text.js';
import { nameIndex } from './lib/cause-list.js';
import { parseDelhi, parseKarnataka } from './lib/hc-lists.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data', 'hc-lists');
const UA = 'advocates-directory/0.1 (personal research; one request at a time)';
const only = process.argv.find(a => a.startsWith('--court='))?.split('=')[1];
// Karnataka needs the causelist checker (its parser and Python environment). The
// court's site also times out from GitHub's runners, so this court runs locally.
const KARHC = process.env.KARHC_TOOLS || path.join(os.homedir(), 'causelist tools Kar HC');
const archive = process.argv.find(a => a.startsWith('--pdfs='))?.slice(7);

function karhc(files) {
  const out = execFileSync(path.join(KARHC, '.venv', 'bin', 'python'),
    [path.join(ROOT, 'scripts', 'karhc-advocates.py'), KARHC, ...files], { maxBuffer: 1 << 28 });
  return out.toString().split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l));
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url) {
  await sleep(1500);
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

const COURTS = {
  delhi: {
    parse: parseDelhi,
    async lists() {
      const base = 'https://delhihighcourt.nic.in';
      const html = (await get(`${base}/web/cause-lists/cause-list`)).toString();
      // Advance, deletion and Lok Adalat lists are left out.
      return [...new Set([...html.matchAll(/\/files\/[^"]+\/cause-list\/(?:c|finals|rl)_?[\d.]+\.pdf/g)].map(m => m[0]))]
        .map(p => {
          const d = p.match(/(\d{2})\.?(\d{2})\.?(\d{4})\.pdf$/);
          return d && { url: base + p, date: `${d[3]}-${d[2]}-${d[1]}` };
        }).filter(Boolean);
    },
  },
  karnataka: {
    parse: parseKarnataka,
    async lists() {
      // --pdfs=DIR reads lists already on disk (any depth) instead of fetching.
      if (archive) {
        return fs.readdirSync(archive, { recursive: true }).filter(f => f.endsWith('.pdf'))
          .map(f => ({ file: path.join(archive, f) }));
      }
      return ['blrconsolidation', 'dwdconsolidation', 'klbconsolidation'].map(f => ({
        url: `https://judiciary.karnataka.gov.in/pdfs/consolidatedCauselist/${f}.pdf`,
      }));
    },
    async read(l) {
      let file = l.file;
      if (!file) {
        file = path.join(os.tmpdir(), `karhc-${path.basename(l.url)}`);
        fs.writeFileSync(file, await get(l.url));
      }
      const [doc] = karhc([file]);
      return { date: doc.date, input: doc.items };
    },
  },
};

const people = [];
for (const f of fs.readdirSync(path.join(ROOT, 'data'))) {
  if (!f.endsWith('.json') || f === 'import-template.json') continue;
  people.push(...(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')).people || []));
}
const index = nameIndex(people);

let failed = 0;
for (const [court, def] of Object.entries(COURTS)) {
  if ((only && only !== court) || (archive && court !== 'karnataka')) continue;
  const byDate = new Map();
  const unmatched = new Map();
  let lists = [];
  try { lists = await def.lists(); } catch (e) { console.error(`${court}: ${e.message}`); failed++; }
  for (const l of lists) {
    try {
      const { date, input } = def.read ? await def.read(l)
        : { date: l.date, input: extractText(await get(l.url)).text };
      const name = path.basename(l.url || l.file);
      if (!date) { console.error(`${court}: no date in ${name}`); continue; }
      const r = def.parse(input, index);
      console.log(`${court} ${date} ${name}`, r.stats);
      for (const [n, k] of r.unmatched) unmatched.set(n, (unmatched.get(n) || 0) + k);
      if (!byDate.has(date)) byDate.set(date, new Map());
      for (const a of r.appearances) byDate.get(date).set(`${a.case ?? ''}|${a.slug}`, { date, court, ...a });
    } catch (e) { console.error(`${court}: ${e.message}`); failed++; }
  }
  // Names on the lists that match nobody: a local pile to review, never imported.
  if (unmatched.size) {
    fs.mkdirSync(path.join(ROOT, 'db', 'review'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'db', 'review', `${court}-unmatched.tsv`),
      [...unmatched].filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${k}\t${n}`).join('\n') + '\n');
  }
  for (const [date, rows] of byDate) {
    if (!rows.size) continue;
    const lines = [...rows.values()].map(r => JSON.stringify(r)).sort().join('\n') + '\n';
    const gz = zlib.gzipSync(Buffer.from(lines), { level: 9, mtime: 0 });
    gz[9] = 0xff;                       // host-independent, as for the SC lists
    fs.mkdirSync(path.join(OUT, court), { recursive: true });
    fs.writeFileSync(path.join(OUT, court, `${date}.jsonl.gz`), gz);
    console.log(`  wrote data/hc-lists/${court}/${date}.jsonl.gz  (${rows.size} appearances)`);
  }
}
if (failed) process.exitCode = 1;
