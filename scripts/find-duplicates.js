#!/usr/bin/env node
// Possible duplicate records, for a person to judge. Nothing is merged.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, all } from '../src/db.js';

const key = n => n.toLowerCase().replace(/[^a-z ]/g, ' ').split(' ').filter(w => w.length > 1).sort().join(' ');
const groups = new Map();
for (const p of all(`SELECT slug, full_name, designation, base_city FROM v_person`)) {
  const k = key(p.full_name);
  if (!k.includes(' ')) continue;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(`  ${p.slug} | ${p.full_name} | ${p.designation} | ${p.base_city || '-'}`);
}
const dupes = [...groups.values()].filter(g => g.length > 1);
fs.mkdirSync(path.join(ROOT, 'db', 'review'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'db', 'review', 'duplicates.txt'), dupes.map(g => g.join('\n')).join('\n\n') + '\n');
console.log(`${dupes.length} groups of same-named records -> db/review/duplicates.txt`);
