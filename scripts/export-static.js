#!/usr/bin/env node
// ============================================================================
// Export the directory as ONE self-contained HTML file.
//
//   npm run export                    # -> dist/index.html
//   npm run export -- --out=share.html
//   npm run export -- --verified-only # drop records with no source behind them
//   npm run export -- --substantive   # drop bare roll entries (name + AoR only)
//   npm run export -- --include-notes # DANGER: ships your private notes
//
// No server, no build step, no external requests. Open it with file://, drop it
// on GitHub Pages / Netlify / S3, or email it. Everything works client-side:
// browse, facets, search, profiles, the relationship graph.
//
// PRIVATE NOTES ARE EXCLUDED BY DEFAULT. Passing --include-notes puts them in
// the shared file in plain text; the script says so loudly when you do.
// ============================================================================

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, all } from '../src/db.js';

// A few rules that only apply to the exported page.
const EXTRA_CSS = `
.mine-panel { border-left: 3px solid var(--accent); }
.mine-sentence { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; margin: 0 0 .4rem; }
.picker { position: relative; max-width: 28rem; }
.picker input[name=q] { width: 100%; }
.pick-list { list-style: none; margin: 0; padding: 0; }
.pick-list button { display: block; width: 100%; text-align: left; padding: .35rem .5rem; background: var(--bg, #fff); border: 1px solid #d0d0d0; border-top: 0; cursor: pointer; }
.pick-list button:hover, .pick-list button:focus { background: #f1f1f1; }
.note-form { display: flex; gap: .5rem; align-items: flex-start; margin: .6rem 0; }
.note-form textarea { flex: 1; }
.link-btn { background: none; border: 0; color: var(--accent); cursor: pointer; text-decoration: underline; padding: 0 .3rem; }
.rel-mine { font-size: .75em; background: var(--accent); color: #fff; border-radius: 3px; padding: 0 .3rem; }
.mine-msg { color: var(--accent); margin-left: .5rem; }

.private-banner strong { color: var(--accent); }
.profile-actions:empty { display: none; }
#graph { height: 600px; touch-action: none; }
.net-controls { display: flex; gap: 1rem; flex-wrap: wrap; align-items: center; margin: .5rem 0; }
.hub-cols { grid-template-columns: 1fr; }
.badge.side-litigation { background: var(--accent); color: #fff; }
.badge.side-transactional { background: var(--green); color: #fff; }
.card.is-transactional { border-left: 4px solid var(--green); }
.card.is-litigation { border-left: 4px solid var(--accent); }
header.site nav { flex-wrap: wrap; }
.sections { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 1rem; margin: 1.5rem 0; }
.sections a { display: block; padding: 1rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--panel); text-decoration: none; }
.sections strong { display: block; font-size: 1.15rem; }
.chambers { width: 100%; border-collapse: collapse; }
.chambers th, .chambers td { text-align: left; padding: .5rem; border-bottom: 1px solid var(--line); vertical-align: top; }
.mix { list-style: none; margin: 0; padding: 0; font-size: .85rem; }
.mix li { display: grid; grid-template-columns: 8rem 6rem 3rem; gap: .5rem; align-items: center; }
.more, .bare-toggle { margin: 1rem 0; font: inherit; }
`;

const argv = process.argv.slice(2);
const flag = name => argv.includes(`--${name}`);
const opt = (name, dflt) => {
  const hit = argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : dflt;
};

const INCLUDE_NOTES = flag('include-notes');
// The AoR roll contributes several thousand records that are a name, a
// registration year and a code — the right spine for the local database, and
// dead weight in a file someone else has to load. --substantive keeps only the
// records that carry something beyond that.
const SUBSTANTIVE = flag('substantive');
const VERIFIED_ONLY = flag('verified-only');
const OUT = path.resolve(ROOT, opt('out', 'dist/index.html'));
const TITLE = opt('title', 'Advocates');

// --- pull the dataset -------------------------------------------------------

const where = VERIFIED_ONLY
  ? `WHERE visibility = 'public' AND verification_status <> 'unverified'`
  : `WHERE visibility = 'public'`;

const people = all(`SELECT * FROM v_person ${where} ORDER BY full_name COLLATE NOCASE`);
const ids = new Set(people.map(p => p.id));

const byPerson = (table, sql) => {
  const map = new Map();
  for (const row of all(sql)) {
    if (!ids.has(row.person_id)) continue;
    if (!map.has(row.person_id)) map.set(row.person_id, []);
    map.get(row.person_id).push(row);
  }
  return map;
};

const areas = byPerson('practice_areas', `
  SELECT ppa.person_id, pa.slug, pa.name, ppa.emphasis, ppa.years_active,
         COALESCE(parent.slug, pa.slug) AS root_slug, COALESCE(parent.name, pa.name) AS root_name
  FROM person_practice_area ppa JOIN practice_area pa ON pa.id = ppa.practice_area_id
  LEFT JOIN practice_area parent ON parent.id = pa.parent_id
  ORDER BY CASE ppa.emphasis WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END, pa.sort_order`);

const courts = byPerson('courts', `
  SELECT pc.person_id, c.slug, COALESCE(c.short_name, c.name) AS name, c.name AS full_name,
         c.court_type, c.requires_aor, pc.frequency, pc.since_year
  FROM person_court pc JOIN court c ON c.id = pc.court_id
  ORDER BY CASE pc.frequency WHEN 'primary' THEN 0 WHEN 'regular' THEN 1 ELSE 2 END, c.sort_order`);

const languages = byPerson('languages', `
  SELECT pl.person_id, l.code AS slug, l.name, pl.proficiency
  FROM person_language pl JOIN language l ON l.code = pl.language_code ORDER BY l.name`);

const education = byPerson('education', `
  SELECT pe.person_id, i.slug, COALESCE(i.short_name, i.name) AS name, i.name AS full_name,
         pe.degree, pe.field, pe.start_year, pe.end_year
  FROM person_education pe JOIN institution i ON i.id = pe.institution_id
  ORDER BY pe.end_year DESC`);

const affiliations = byPerson('affiliations', `
  SELECT pa.person_id, o.slug, o.name, o.type, pa.role, pa.start_year, pa.end_year, pa.is_current
  FROM person_affiliation pa JOIN organisation o ON o.id = pa.organisation_id
  ORDER BY pa.is_current DESC, pa.start_year DESC`);

const positions = byPerson('positions', `
  SELECT pp.person_id, pp.title, pp.body, pp.start_year, pp.end_year, pp.note
  FROM person_position pp ORDER BY pp.start_year DESC`);

const clerkships = byPerson('clerkships', `
  SELECT pc.person_id, COALESCE(j.full_name, pc.judge_name) AS judge_name, j.slug AS judge_slug,
         c.name AS court_name, pc.start_year, pc.end_year
  FROM person_clerkship pc LEFT JOIN person j ON j.id = pc.judge_person_id
  LEFT JOIN court c ON c.id = pc.court_id`);

const credentials  = byPerson('credentials', `SELECT person_id, name, issuer, year FROM person_credential ORDER BY year DESC`);
const publications = byPerson('publications', `SELECT person_id, title, venue, year, url FROM person_publication ORDER BY year DESC`);
const awards       = byPerson('awards', `SELECT person_id, name, awarded_by, year FROM person_award ORDER BY year DESC`);
const contacts     = byPerson('contacts', `SELECT person_id, kind, label, value FROM person_contact WHERE is_public = 1`);

const notes = INCLUDE_NOTES
  ? byPerson('notes', `SELECT person_id, kind, body, occurred_on, pinned, created_at
                       FROM person_note ORDER BY pinned DESC, created_at DESC`)
  : new Map();

const sources = (() => {
  const map = new Map();
  for (const row of all(`SELECT sl.entity_id AS person_id, s.kind, s.title, s.url, s.retrieved_at, s.note
                         FROM source_link sl JOIN source s ON s.id = sl.source_id
                         WHERE sl.entity_type = 'person'`)) {
    if (!ids.has(row.person_id)) continue;
    if (!map.has(row.person_id)) map.set(row.person_id, []);
    map.get(row.person_id).push(row);
  }
  return map;
})();

// Which side of the profession someone is on, from where we learned of them.
// The activity score is deliberately not read here.
const slugsIn = (...f) => {
  const file = path.join(ROOT, 'data', ...f);
  return new Set(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).people.map(p => p.slug) : []);
};
const fromDeals = slugsIn('firm-partners.json');
const privateList = path.join(ROOT, 'data', 'private', 'nls-transactional.json');
const listedOthers = new Set(fs.existsSync(privateList)
  ? JSON.parse(fs.readFileSync(privateList, 'utf8'))._transactional : []);
const listedLitigators = slugsIn('private', 'nls-litigators.json');
const noted = section => new Set(all(`SELECT DISTINCT person_id AS id FROM person_note WHERE body = ?`,
  [`Listed under "${section}".`]).map(r => r.id));
const notedLit = noted('Litigators'), notedTx = noted('Transactions');
const CORPORATE_AREAS = new Set(['ma-transactions', 'private-equity-vc', 'banking-finance',
  'company-law', 'securities-law', 'competition-law']);
const CORPORATE_ROLE = /general counsel|vice.president|transaction|corporate (lawyer|law)/i;
const firms = new Set(all(`SELECT DISTINCT person_id AS id FROM person_affiliation pa
  JOIN organisation o ON o.id = pa.organisation_id WHERE o.type = 'law_firm'`).map(r => r.id));
// Everyone is on one side at most. Standing at the Bar settles it for litigation;
// failing that, corporate evidence outweighs a court matched by name alone.
const sidesOf = p => {
  if (['judge', 'retired_judge'].includes(p.designation)) return [];
  if (p.is_senior_advocate || p.is_aor || listedLitigators.has(p.slug) || notedLit.has(p.id)) return ['litigation'];
  const mine = areas.get(p.id) || [];
  if (listedOthers.has(p.slug) || fromDeals.has(p.slug) || notedTx.has(p.id) || p.designation === 'in_house_counsel' || firms.has(p.id) ||
      CORPORATE_ROLE.test(p.headline || '') ||
      mine.some(a => a.emphasis === 'primary' && CORPORATE_AREAS.has(a.slug))) return ['transactional'];
  return (courts.get(p.id) || []).length ? ['litigation'] : [];
};

const deals = byPerson('deals', `
  SELECT pm.person_id, m.title, m.year, m.url, m.value_raw AS value
  FROM person_matter pm JOIN matter m ON m.id = pm.matter_id ORDER BY m.year DESC, m.title`);

const related = new Set(all(`SELECT from_person_id AS id FROM relationship
                             UNION SELECT to_person_id FROM relationship`).map(r => r.id));
// A record that is only a roll or register entry: a name and, at most, one court.
const isBare = p => !related.has(p.id) && !p.headline && !p.short_bio && !p.long_bio &&
  !(areas.get(p.id) || []).length && !(education.get(p.id) || []).length &&
  !(affiliations.get(p.id) || []).length && (courts.get(p.id) || []).length <= 1;

// Order only: the activity score decides who comes first, and is never exported.
const rank = new Map(all(`SELECT person_id FROM v_activity_score ORDER BY score DESC, person_id`)
  .map((r, i) => [r.person_id, i + 1]));

// Chambers guide: AoR firms with their cause-list volume. Counts of listings only.
const chambers = [...all(`
  SELECT o.slug, o.name, c.slug AS court, COALESCE(c.short_name, c.name) AS court_name,
         a.listings, a.days, a.window_days AS of_days, a.cases, a.areas_json AS mix, a.first_day, a.last_day
  FROM organisation_activity a JOIN organisation o ON o.id = a.organisation_id JOIN court c ON c.id = a.court_id
  WHERE o.slug LIKE 'aor-firm-%'`).reduce((m, r) => {
    const x = m.get(r.slug) || { slug: r.slug, name: r.name, courts: [] };
    x.courts.push({ slug: r.court, name: r.court_name, listings: r.listings, days: r.days, of_days: r.of_days,
      cases: r.cases, mix: JSON.parse(r.mix), first: r.first_day, last: r.last_day });
    return m.set(r.slug, x);
  }, new Map()).values()];

let people2 = people;
if (SUBSTANTIVE) {
  const hasRel = new Set(all(`SELECT from_person_id AS id FROM relationship
                              UNION SELECT to_person_id FROM relationship`).map(r => r.id));
  people2 = people.filter(p =>
    (areas.get(p.id) || []).length || (education.get(p.id) || []).length ||
    (affiliations.get(p.id) || []).length || (positions.get(p.id) || []).length ||
    hasRel.has(p.id) || p.short_bio || p.long_bio);
}
const droppedThin = people.length - people2.length;

const slugById = new Map(people2.map(p => [p.id, p.slug]));

// Who among the NLS alumni is one step from each person: a shared firm or chamber,
// or a recorded working relationship. The way in, not a recommendation.
const nlsIds = new Set(people2.filter(p => p.status !== 'deceased' &&
  (education.get(p.id) || []).some(e => e.slug === 'nls-bengaluru')).map(p => p.id));
const near = new Map();
const link = (a, b, how) => {
  if (a === b || !nlsIds.has(b) || !ids.has(a)) return;
  const list = near.get(a) || near.set(a, []).get(a);
  if (list.length < 3 && !list.some(x => x.id === b)) list.push({ id: b, how });
};
for (const r of all(`SELECT from_person_id AS a, to_person_id AS b FROM relationship`)) {
  link(r.a, r.b, 'worked with'); link(r.b, r.a, 'worked with');
}
const members = new Map();
for (const r of all(`SELECT person_id, organisation_id FROM person_affiliation WHERE is_current = 1`)) {
  if (!members.has(r.organisation_id)) members.set(r.organisation_id, []);
  members.get(r.organisation_id).push(r.person_id);
}
for (const group of members.values()) {
  if (group.length > 60) continue;
  for (const a of group) for (const b of group) link(a, b, 'same firm');
}

const relationships = all(`
  SELECT r.from_person_id, r.to_person_id, r.type, rt.label, rt.inverse_code, rt.symmetric,
         rt.category, r.start_year, r.end_year, r.strength, r.verified, r.note,
         o.name AS organisation_name, i.name AS institution_name,
         COALESCE(c.short_name, c.name) AS court_name
  FROM relationship r
  JOIN relationship_type rt ON rt.code = r.type
  LEFT JOIN organisation o ON o.id = r.organisation_id
  LEFT JOIN institution  i ON i.id = r.institution_id
  LEFT JOIN court        c ON c.id = r.court_id`)
  .filter(r => slugById.has(r.from_person_id) && slugById.has(r.to_person_id))
  .map(r => ({
    from: slugById.get(r.from_person_id), to: slugById.get(r.to_person_id),
    type: r.type, label: r.label, inverse: r.inverse_code, symmetric: !!r.symmetric,
    category: r.category, start_year: r.start_year, end_year: r.end_year,
    strength: r.strength, verified: !!r.verified, note: r.note,
    context: [r.organisation_name, r.institution_name, r.court_name].filter(Boolean),
  }));

const inverseLabel = new Map(all(`SELECT code, label FROM relationship_type`).map(r => [r.code, r.label]));

const dataset = {
  meta: {
    title: TITLE,
    generated: new Date().toISOString().slice(0, 10),
    includes_notes: INCLUDE_NOTES,
    verified_only: VERIFIED_ONLY,
    counts: {
      people: people2.length,
      organisations: new Set([...affiliations.values()].flat().map(a => a.slug)).size,
      relationships: relationships.length,
    },
  },
  inverseLabels: Object.fromEntries(inverseLabel),
  relTypes: all(`SELECT code, label, inverse_code AS inverse, symmetric, category FROM relationship_type`)
    .map(t => ({ ...t, symmetric: !!t.symmetric })),
  // Your own notes and links (data/private/zz-my-annotations.json), so a fresh
  // browser shows them. The file is gitignored, so the Pages build has none.
  annotations: (() => {
    const f = path.join(ROOT, 'data', 'private', 'zz-my-annotations.json');
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; }
  })(),
  people: people2.map(p => ({
    slug: p.slug, name: p.full_name, honorific: p.honorific,
    designation: p.designation, senior: !!p.is_senior_advocate, aor: !!p.is_aor,
    senior_year: p.senior_designated_year, aor_year: p.aor_year,
    status: p.status, city: p.base_city, state: p.base_state,
    batch: p.batch_year, since: p.first_year_of_practice, years: p.years_experience,
    enrolment: p.enrolment_number, enrolment_year: p.enrolment_year,
    bar_council: p.bar_council_name, fee_band: p.fee_band,
    verification: p.verification_status,
    sides: sidesOf(p), bare: isBare(p), rank: rank.get(p.id) || null,
    near: (near.get(p.id) || []).map(x => ({ slug: slugById.get(x.id), how: x.how })).filter(x => x.slug), deals: deals.get(p.id) || [],
    nls: (education.get(p.id) || []).some(e => e.slug === 'nls-bengaluru'),
    interns: !!p.accepts_interns, intern_note: p.intern_intake_note,
    direct: p.accepts_direct_briefs, pro_bono: !!p.takes_pro_bono,
    legal_aid: !!p.legal_aid_panel, mentors: !!p.available_for_mentoring,
    headline: p.headline, short_bio: p.short_bio, long_bio: p.long_bio,
    areas: areas.get(p.id) || [], courts: courts.get(p.id) || [],
    languages: languages.get(p.id) || [], education: education.get(p.id) || [],
    affiliations: affiliations.get(p.id) || [], positions: positions.get(p.id) || [],
    clerkships: clerkships.get(p.id) || [], credentials: credentials.get(p.id) || [],
    publications: publications.get(p.id) || [], awards: awards.get(p.id) || [],
    contacts: contacts.get(p.id) || [], sources: sources.get(p.id) || [],
    notes: notes.get(p.id) || [],
  })),
  relationships,
  chambers,
};

// --- write ------------------------------------------------------------------

const css = fs.readFileSync(path.join(ROOT, 'public', 'app.css'), 'utf8');
const client = fs.readFileSync(path.join(ROOT, 'src', 'static-app.js'), 'utf8');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${escapeHtml(TITLE)}</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><text y='26' font-size='26'>%E2%9A%96%EF%B8%8F</text></svg>">
<style>
${css}
${EXTRA_CSS}
</style>
</head>
<body>
<div id="app"></div>
<script id="dataset" type="application/json">${
  JSON.stringify(dataset).replace(/</g, '\\u003c')
}</script>
<script>
${client}
</script>
</body>
</html>`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);

const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
console.log(`Wrote ${path.relative(process.cwd(), OUT)}  (${kb} KB, one file, no dependencies)`);
console.log(`  people        ${dataset.meta.counts.people}`);
console.log(`  relationships ${dataset.meta.counts.relationships}`);
console.log(`  private notes ${INCLUDE_NOTES ? 'INCLUDED' : 'excluded'}`);
if (VERIFIED_ONLY) console.log(`  unverified records dropped`);
if (SUBSTANTIVE) console.log(`  bare roll entries dropped   ${droppedThin}`);

if (INCLUDE_NOTES) {
  console.log(`\n  !! This file contains your private notes in plain text.`);
  console.log(`     Anyone you send it to, or any host you upload it to, can read them.`);
}
const unverified = people2.filter(p => p.verification_status === 'unverified').length;
if (unverified && !VERIFIED_ONLY) {
  console.log(`\n  Note: ${unverified} of ${people2.length} records are marked "unverified" —`);
  console.log(`  facts taken from a personal list, not a checked source. They are labelled`);
  console.log(`  as such in the page. Use --verified-only to leave them out.`);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
