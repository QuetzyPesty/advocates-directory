import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameIndex } from '../scripts/lib/cause-list.js';
import { parseDelhi, parseKarnataka } from '../scripts/lib/hc-lists.js';

const index = nameIndex([
  { slug: 'a', full_name: 'Asha Verma' }, { slug: 'b', full_name: 'Bimal Rao' },
  { slug: 'c1', full_name: 'Chetan Das' }, { slug: 'c2', full_name: 'Chetan Das' },
]);
const slugs = r => r.appearances.map(a => a.slug).sort();

// SPEC 2, 8
test('Delhi details block: name and side kept, contacts dropped', () => {
  const r = parseDelhi('OTHER DETAILS OF ADVOCATES:\nASHA\nVERMA(X@Y.COM)(9999999999)(PE\nTITIONER)', index);
  assert.deepEqual(r.appearances, [{ name: 'ASHA VERMA', slug: 'a', side: 'petitioner' }]);
});
test('Delhi comma list', () => {
  assert.deepEqual(slugs(parseDelhi('X Vs. SOME COMPANY\nLTD.\nASHA VERMA,BIMAL\nRAO\n', index)), ['a', 'b']);
});
test('Karnataka: wrapped names join, suffixes drop, ambiguous names are left out', () => {
  const r = parseKarnataka([{ case: 'WA 1/2026', petitioner: ['ASHA', 'VERMA FOR R1'], respondent: ['CHETAN DAS'] }], index);
  assert.deepEqual(r.appearances, [{ name: 'ASHA VERMA', slug: 'a', side: 'petitioner', case: 'WA 1/2026' }]);
  assert.equal(r.stats.ambiguous, 1);
});

import { caseArea } from '../scripts/lib/case-area.js';
// SPEC 14
test('case types map to practice areas', () => {
  const t = { 'SLP(C) No. 5701/2021': 'civil-litigation', 'Crl.A. No. 5/2020': 'criminal',
    'W.P.(Crl.) No. 1/2025': 'criminal', 'W.P.(C) No. 9/2024': 'writ-petitions', 'WA 1520/2026': 'writ-petitions',
    'ITA 12/2024': 'tax', 'COMAP 99/2023': 'commercial', 'Diary No. 123/2026': null, '': null };
  for (const [c, a] of Object.entries(t)) assert.equal(caseArea(c), a, c);
});
