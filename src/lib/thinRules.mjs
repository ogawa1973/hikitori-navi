/**
 * Shared thin-content detector for municipality x item rules.
 * Used by both [city]/[item].astro (noindex meta) and astro.config.mjs (sitemap filter).
 */
export function buildSummaryDupCounts(rules) {
  const counts = new Map();
  for (const r of rules) {
    const key = `${r.itemSlug}:${(r.officialSummary || '').trim()}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function isThinRule(rule, summaryDupCounts) {
  const hasExceptions = Array.isArray(rule.exceptions) && rule.exceptions.length > 0;
  const hasNote = Boolean(rule.officialNote && rule.officialNote.trim());
  const summary = (rule.officialSummary || '').trim();
  const dupCount = summaryDupCounts.get(`${rule.itemSlug}:${summary}`) || 1;

  if (!hasExceptions && !hasNote) return true;
  if (!hasExceptions && summary.length < 60) return true;
  if (dupCount >= 5) return true;
  return false;
}
