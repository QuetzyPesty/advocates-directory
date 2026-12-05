// ============================================================================
// Delhi and Karnataka High Court cause lists -> advocate appearances.
//
// Neither list tags counsel as cleanly as the Supreme Court's, so only an exact,
// unambiguous match on a name of two or more words attaches to a person.
// The Delhi list prints emails and phone numbers beside names. They are matched
// only to find where a name ends, and are never returned.
// ============================================================================

import { normaliseName } from './cause-list.js';

/** "NAME(email)(phone)(SIDE)" — the Delhi list's advocate details block. */
const DETAIL = /([A-Z][A-Za-z.' \n]{2,60}?)\s*\([^()]*\)\s*\([\d\s,+-]*\)\s*\(\s*([A-Z][A-Z\s]{5,20})\)/g;
const KAR_SUFFIX = /(,|\bFOR\b|\bADVOCATE\b|\bAGA\b|\bHCGP\b|\bCGC\b|\().*$/i;

function collector(index) {
  const seen = new Map();
  const stats = { names: 0, matched: 0, ambiguous: 0, unmatched: 0 };
  const unmatched = new Map();
  return {
    add(raw, extra = {}) {
      const name = normaliseName(raw);
      if (name.split(' ').filter(w => w.length > 1).length < 2) return false;
      stats.names++;
      const slugs = index.get(name);
      if (!slugs) { stats.unmatched++; unmatched.set(name, (unmatched.get(name) || 0) + 1); return false; }
      if (new Set(slugs).size > 1) { stats.ambiguous++; return false; }
      stats.matched++;
      const key = `${extra.case ?? ''}|${slugs[0]}`;
      if (!seen.has(key)) seen.set(key, { name, slug: slugs[0], ...extra });
      return true;
    },
    result: () => ({ appearances: [...seen.values()], stats, unmatched }),
  };
}

export function parseDelhi(text, index) {
  const c = collector(index);
  for (const m of text.matchAll(DETAIL)) {
    const side = m[2].replace(/\s/g, '').toLowerCase();
    c.add(m[1].replace(/\n/g, ' '), { side });
  }
  // Lists without the details block give counsel as a comma-separated cell. The
  // first segment carries the end of the party name, so try each line start.
  for (const block of text.split(/\bVs\.? /).slice(1)) {
    const parts = block.split(/\n\d{1,4}\n/)[0].split(',');
    if (parts.length < 2) continue;
    const lines = parts[0].split('\n');
    for (let i = 1; i < lines.length; i++) if (c.add(lines.slice(i).join(' '))) break;
    for (const p of parts.slice(1)) c.add(p.split(/\n(?=\d)|\nITEM\b/)[0].replace(/\n/g, ' '));
  }
  return c.result();
}

/**
 * `docs` is the output of karhc-advocates.py: advocate-column lines per item.
 * A long name can wrap, so a line that matches nothing is also tried joined to
 * the next one.
 */
export function parseKarnataka(items, index) {
  const c = collector(index);
  const clean = l => l.replace(KAR_SUFFIX, '').replace(/^(SRI|SMT|MS|MR)[. ]+/i, '').trim();
  for (const item of items) {
    for (const side of ['petitioner', 'respondent']) {
      const lines = item[side] || [];
      for (let i = 0; i < lines.length; i++) {
        const joined = lines[i + 1] && clean(`${lines[i]} ${lines[i + 1]}`);
        if (!index.has(normaliseName(clean(lines[i]))) && joined && index.has(normaliseName(joined))) {
          c.add(joined, { side, case: item.case });
          i++;
        } else c.add(clean(lines[i]), { side, case: item.case });
      }
    }
  }
  return c.result();
}
