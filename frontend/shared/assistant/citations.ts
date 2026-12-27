/**
 * Adapted from LibreChat packages/api/src/files/citations.ts (7e4744a7e44ca47492ee78a00e381cfd920ab1e7).
 * Copyright (c) 2026 LibreChat. MIT copyright and permission notice in license.ts.
 * Changes: preserve AuditLens row identities, stable ranking, explicit bounds and no duplicate rows.
 */
export type Citation = {
  id: string;
  fileId: string;
  relevance: number;
  title: string;
  fact: string;
};

export function selectCitations(
  sources: readonly Citation[] | undefined,
  total = 3,
  perFile = 2,
  minimum = 0.45,
) {
  const groups = new Map<string, Citation[]>();
  const seen = new Set<string>();
  const rank = (a: Citation, b: Citation) => b.relevance - a.relevance;
  for (const source of [...(sources ?? [])].sort(rank)) {
    if (!Number.isFinite(source.relevance) || source.relevance < minimum)
      continue;
    if (seen.has(source.id)) continue;
    seen.add(source.id);
    const group = groups.get(source.fileId) ?? [];
    if (group.length < perFile) group.push(source);
    groups.set(source.fileId, group);
  }
  return Array.from(groups.values()).flat().sort(rank).slice(0, total);
}
