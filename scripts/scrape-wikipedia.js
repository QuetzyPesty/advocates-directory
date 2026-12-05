#!/usr/bin/env node
// ============================================================================
// Wikipedia categories of Indian lawyers -> data/bar-wikipedia.json (overlay).
//
//   npm run scrape:wikipedia
//
// Curated narrowly: a page enriches an existing record on an exact, unique name
// match, and becomes a new record only if its opening sentence describes the
// person as a lawyer and not as a politician. Gender and date of birth are not
// collected. Text is CC BY-SA, so every record cites its page.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { nameIndex, normaliseName } from './lib/cause-list.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data', 'bar-wikipedia.json');
const API = 'https://en.wikipedia.org/w/api.php';
const SPARQL = 'https://query.wikidata.org/sparql';
const UA = 'advocates-directory/0.1';
const ROOTS = ['21st-century Indian lawyers', '20th-century Indian lawyers', 'Indian women lawyers',
  'Senior advocates in India', 'Supreme Court of India lawyers'].map(c => `Category:${c}`);
const SKIP_CATEGORY = /judge|politician|minister|governor|member of|MLA|activist/i;
const LAWYER = /\b(lawyer|advocate|counsel|jurist|barrister|attorney|solicitor)\b/i;
const NOT_PRIMARILY = /\b(politician|actor|actress|cricketer|film|judge|justice|president|governor|minister|terrorist)\b/i;
// Left out by hand: known mainly for something other than legal practice.
const EXCLUDE = new Set(['Gurpatwant Singh Pannun']);
const SCHOOLS = [[/National Law School of India/i, 'nls-bengaluru'], [/NALSAR/i, 'nalsar'],
  [/National Law University,? Delhi/i, 'nlu-delhi'], [/Juridical Sciences/i, 'wbnujs'],
  [/Campus Law Centre/i, 'campus-law-centre'], [/Faculty of Law.*Delhi/i, 'faculty-of-law-du'],
  [/Government Law College,? Mumbai/i, 'government-law-college-mumbai'], [/ILS Law College/i, 'ils-pune'],
  [/University of Oxford/i, 'oxford'], [/University of Cambridge/i, 'cambridge'], [/Harvard Law/i, 'harvard-law']];

const sleep = ms => new Promise(r => setTimeout(r, ms));
async function json(url, params) {
  for (let attempt = 1; ; attempt++) {
    await sleep(500);
    const res = await fetch(`${url}?${new URLSearchParams({ format: 'json', ...params })}`,
      { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(60_000) });
    if (res.ok) return res.json();
    if (attempt === 5) throw new Error(`${res.status} from ${url}`);
    await sleep(attempt * 5000);
  }
}

const titles = new Set(), seen = new Set();
let queue = ROOTS.map(c => [c, 0]);
while (queue.length) {
  const [category, depth] = queue.shift();
  if (seen.has(category)) continue;
  seen.add(category);
  let cont = {};
  do {
    const r = await json(API, { action: 'query', list: 'categorymembers', cmtitle: category, cmlimit: '500', ...cont });
    for (const m of r.query?.categorymembers || []) {
      if (m.ns === 0 && !/^List of/.test(m.title)) titles.add(m.title);
      if (m.ns === 14 && depth < 2 && !SKIP_CATEGORY.test(m.title) && /lawyer|advocate|barrister/i.test(m.title)) {
        queue.push([m.title, depth + 1]);
      }
    }
    cont = r.continue;
  } while (cont);
}
console.log(`${titles.size} articles in ${seen.size} categories`);

const pages = [];
const all = [...titles].sort();
for (let i = 0; i < all.length; i += 20) {
  const r = await json(API, { action: 'query', titles: all.slice(i, i + 20).join('|'), prop: 'extracts|pageprops',
    exintro: '1', explaintext: '1', exsentences: '2', exlimit: '20', ppprop: 'wikibase_item' });
  for (const p of Object.values(r.query?.pages || {})) {
    pages.push({ title: p.title, qid: p.pageprops?.wikibase_item, summary: (p.extract || '').replace(/\s+/g, ' ').trim() });
  }
}

const facts = new Map();
const qids = pages.map(p => p.qid).filter(Boolean);
for (let i = 0; i < qids.length; i += 100) {
  const r = await json(SPARQL, { query: `SELECT ?item ?dod ?eduLabel WHERE {
    VALUES ?item { ${qids.slice(i, i + 100).map(q => 'wd:' + q).join(' ')} }
    OPTIONAL { ?item wdt:P570 ?dod. } OPTIONAL { ?item wdt:P69 ?edu. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }` });
  for (const row of r.results.bindings) {
    const q = row.item.value.split('/').pop();
    if (!facts.has(q)) facts.set(q, { died: null, schools: new Set() });
    if (row.dod) facts.get(q).died = Number(row.dod.value.slice(0, 4));
    if (row.eduLabel) facts.get(q).schools.add(row.eduLabel.value);
  }
}

// Only committed datasets are consulted, so nothing private can shape the output.
const base = new Map();
for (const f of fs.readdirSync(path.join(ROOT, 'data')).sort()) {
  if (!f.endsWith('.json') || f === 'import-template.json' || f === path.basename(OUT)) continue;
  for (const p of JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8')).people || []) {
    const old = base.get(p.slug) || {};
    base.set(p.slug, { ...old, ...p, firm: old.firm || f === 'firm-partners.json' });
  }
}
const index = nameIndex([...base.values()]);

const people = new Map(), review = [];
for (const page of pages) {
  if (EXCLUDE.has(page.title)) continue;
  const name = page.title.replace(/\s*\(.*\)$/, '');
  const hits = [...new Set(index.get(normaliseName(name)) || [])];
  if (hits.length > 1) { review.push(`${page.title}: matches ${hits.join(', ')}; skipped`); continue; }
  const old = hits[0] && base.get(hits[0]);
  const first = page.summary.split(/(?<=[a-z)]{2}\.)\s/)[0];
  const fact = facts.get(page.qid) || { schools: new Set() };
  if (!old && (!LAWYER.test(first) || NOT_PRIMARILY.test(first) || fact.died ||
      /\bwas (a|an|the)\b/.test(first) || /terrorist|chief justice/i.test(page.summary) || !normaliseName(name).includes(' ') ||
      /^Advocate/.test(name))) continue;
  if (old?.firm) { review.push(`${page.title}: namesake of a firm lawyer (${hits[0]}); check by hand`); continue; }

  const slug = hits[0] || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const p = { slug };
  if (!old) Object.assign(p, { full_name: name, designation: /senior advocate/i.test(first) ? 'senior_advocate' : 'advocate',
    verification_status: 'source_backed', visibility: 'public', status: 'practising' });
  if (!old?.short_bio && page.summary) p.short_bio = page.summary;
  const schools = [...new Set([...fact.schools].flatMap(s => SCHOOLS.filter(([re]) => re.test(s)).map(([, id]) => id)))];
  if (!old?.education && schools.length) p.education = schools.map(institution => ({ institution }));
  // A death is applied to an existing record only where a namesake is unlikely.
  if (fact.died && old && /^senior/.test(old.designation || '') &&
      fact.died >= (old.senior_designated_year || 0)) p.status = 'deceased';
  p.sources = [{ kind: 'directory', title: `Wikipedia: ${page.title} (CC BY-SA 4.0)`,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` }];
  people.set(slug, p);
}

fs.writeFileSync(OUT, JSON.stringify({ _merge: true, _note: 'Generated by scripts/scrape-wikipedia.js.',
  _review: review, people: [...people.values()] }, null, 1));
const list = [...people.values()];
console.log(`wrote ${list.length}: ${list.filter(p => p.full_name).length} new, ` +
  `${list.filter(p => !p.full_name).length} enriched, ${list.filter(p => p.status === 'deceased').length} marked deceased, ` +
  `${list.filter(p => p.education?.some(e => e.institution === 'nls-bengaluru')).length} NLS; ${review.length} to check`);
