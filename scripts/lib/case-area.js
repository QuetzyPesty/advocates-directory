// Case number -> a practice-area slug, from the case type alone. Deliberately
// coarse: it says what kind of matter was listed, not what the lawyer is expert in.
const RULES = [
  [/CRL|CRIM|BAIL|CRIME|^MC$/, 'criminal'],
  [/^(ITA|ITRC|STRP|CEA|ITR|GST|TAX|WT|CUS)/, 'tax'],
  [/^(COMAP|COMOS|COMM|CSCOMM)/, 'commercial'],
  [/^(ARB|AA|OMP)/, 'arbitration'],
  [/^(WPC|WP|SMWC|WA|WPHC|PIL)/, 'writ-petitions'],
  [/^(CA|SLPC|TPC|TCC|RPC|MFA|RFA|RSA|CRP|CMP|MSA|FA|OS|CS|FAO|SA)/, 'civil-litigation'],
];

/** "SLP(C) No. 5701/2021" -> civil-litigation; "WA 1520/2026" -> writ-petitions; unknown -> null. */
export function caseArea(caseNo) {
  if (!caseNo) return null;
  const type = String(caseNo).toUpperCase().split(/\bNO\b|\d/)[0].replace(/[^A-Z]/g, '');
  if (!type || type === 'DIARY') return null;
  for (const [re, area] of RULES) if (re.test(type)) return area;
  return null;
}
