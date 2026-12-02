/**
 * audit.ts – Second-pass audit: contradiction checklist via vision model.
 *
 * After the first extraction, this pass sends the full concatenated text to
 * the model and asks it to verify four specific contradiction checks.
 * Results are merged with the first-pass candidate ghosts.
 */

import type { CandidateGhost } from './types.js';
import { AUDIT_SYSTEM_PROMPT, AUDIT_SCHEMA } from './prompt.js';

// ── Audit response schema ─────────────────────────────────────────────────────

interface AuditResponse {
  ghosts: CandidateGhost[];
}

// ── Text similarity for de-duplication ───────────────────────────────────────

function isSimilarText(a: string, b: string): boolean {
  const shorter = a.length < b.length ? a : b;
  const longer = a.length < b.length ? b : a;
  if (longer.length === 0) return true;
  // Simple containment check: if either contains the other, treat as same
  if (longer.toLowerCase().includes(shorter.toLowerCase())) return true;
  // Otherwise: Jaccard on trigrams
  function trigrams(s: string): Set<string> {
    const result = new Set<string>();
    const lower = s.toLowerCase();
    for (let i = 0; i < lower.length - 2; i++) {
      result.add(lower.slice(i, i + 3));
    }
    return result;
  }
  const tA = trigrams(a);
  const tB = trigrams(b);
  if (tA.size === 0 || tB.size === 0) return false;
  let intersection = 0;
  for (const t of tA) {
    if (tB.has(t)) intersection++;
  }
  const union = tA.size + tB.size - intersection;
  return intersection / union > 0.5;
}

/**
 * parseAuditResponse – safely parse the raw model output from the audit pass.
 * Returns an empty array on any parse failure.
 */
function parseAuditResponse(raw: string): CandidateGhost[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || !('ghosts' in parsed)) {
      return [];
    }
    const response = parsed as AuditResponse;
    if (!Array.isArray(response.ghosts)) return [];
    return response.ghosts.filter(
      (g): g is CandidateGhost =>
        typeof g === 'object' &&
        g !== null &&
        'category' in g &&
        'sourceText' in g &&
        typeof g.sourceText === 'string' &&
        g.sourceText.length > 0,
    );
  } catch {
    return [];
  }
}

/**
 * mergeAuditGhosts – add audit-pass ghosts to existing ones, de-duping by
 * category + sourceText similarity.
 */
export function mergeAuditGhosts(
  existing: CandidateGhost[],
  auditGhosts: CandidateGhost[],
): CandidateGhost[] {
  const result = [...existing];
  for (const ghost of auditGhosts) {
    const duplicate = result.find(
      (e) => e.category === ghost.category && isSimilarText(e.sourceText, ghost.sourceText),
    );
    if (!duplicate) {
      result.push(ghost);
    }
  }
  return result;
}

/**
 * runAuditPass – call the vision model for the second audit pass.
 *
 * @param callModel - injected model caller (keeps this module testable without network)
 * @param fullText - all tile texts concatenated
 * @param existing - candidate ghosts from the first pass
 * @returns merged ghost list
 */
export async function runAuditPass(
  callModel: (prompt: string, text: string, schema: unknown) => Promise<string>,
  fullText: string,
  existing: CandidateGhost[],
): Promise<CandidateGhost[]> {
  try {
    const raw = await callModel(AUDIT_SYSTEM_PROMPT, fullText, AUDIT_SCHEMA);
    const auditGhosts = parseAuditResponse(raw);
    return mergeAuditGhosts(existing, auditGhosts);
  } catch {
    // Audit pass failure is non-fatal; return existing ghosts
    return existing;
  }
}
