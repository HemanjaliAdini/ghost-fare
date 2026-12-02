/**
 * quote.ts – buildTotal and applyConfirmedSoloRate (R1, R2, R3, R4).
 *
 * This is the main engine function that processes a QuoteInput into a
 * TotalResult plus any ghosts raised.
 */

import type {
  QuoteInput,
  QuoteComponent,
  TotalResult,
  Ghost,
  ComponentKey,
} from './types.js';
import { resolveComponents, isAmount, isIncluded, componentPaise } from './component.js';
import { makeGhost } from './ghost.js';

// ── TCS label tolerance ───────────────────────────────────────────────────────

/** ₹1 = 100 paise – tolerance for the tax-treatment check (R4). */
const TAX_TOLERANCE_PAISE = 100;

// ── buildTotal ────────────────────────────────────────────────────────────────

/**
 * buildTotal – the main pricing engine function.
 *
 * Steps:
 * 1. resolveComponents (R3: de-dup + contradiction detection)
 * 2. Occupancy check: pricedFor > actualCount → land becomes unknown (R2.1, R2.2)
 * 3. Tax-treatment check (R4): headline × pricedFor ≠ preTaxLandTotal → ghost
 * 4. Sum components:
 *    - `amount` → add paise
 *    - `included` → add 0
 *    - `unknown` → component is pending
 * 5. Any required unknown → return pending (R1.2)
 * 6. Otherwise → return complete with totalPaise + tcs (R4.1)
 */
export function buildTotal(input: QuoteInput): {
  total: TotalResult;
  ghosts: Ghost[];
  resolvedComponents: QuoteComponent[];
} {
  // Step 1: de-duplicate and detect contradictions
  const { components, ghosts } = resolveComponents(input.components);

  // Step 2: occupancy check (R2.1, R2.2)
  if (input.occupancy.pricedFor > input.occupancy.actualCount) {
    const landIdx = components.findIndex((c) => c.key === 'land');
    if (landIdx >= 0) {
      // Mark land unknown; DO NOT divide to derive a solo price (R2.2)
      const originalLand = components[landIdx];
      if (originalLand !== undefined && originalLand.state.kind !== 'unknown') {
        components[landIdx] = {
          key: 'land',
          label: originalLand.label,
          state: { kind: 'unknown' },
        };

        const ghost = makeGhost({
          category: 'occupancy',
          sourceText: `Price is for ${input.occupancy.pricedFor} traveller(s); you are ${input.occupancy.actualCount}.`,
          reason: `The land rate is priced for ${input.occupancy.pricedFor} people. The solo rate may differ and cannot be derived by dividing the shared price.`,
          question: `Could you confirm the land package price for a solo traveller?`,
          componentKey: 'land',
        });
        ghosts.push(ghost);
      }
    }
  }

  // Step 3: tax-treatment check (R4.2)
  const { headlinePerPerson, preTaxLandTotal, occupancy } = input;
  if (
    headlinePerPerson != null &&
    preTaxLandTotal != null &&
    Math.abs(headlinePerPerson * occupancy.pricedFor - preTaxLandTotal) > TAX_TOLERANCE_PAISE
  ) {
    const ghost = makeGhost({
      category: 'tax-treatment',
      sourceText: `Headline price ×${occupancy.pricedFor} does not match pre-tax land total.`,
      reason: `The headline per-person price multiplied by the priced occupancy (${occupancy.pricedFor}) differs from the stated pre-tax land total by more than ₹1. The included taxes are unclear.`,
      question: `Could you clarify which taxes are included in the headline price?`,
      componentKey: null,
    });
    ghosts.push(ghost);
  }

  // Step 4 + 5: sum components and collect unknowns
  const unknownKeys: ComponentKey[] = [];
  let totalPaise = 0;
  let tcs: number | null = null;

  for (const comp of components) {
    const paise = componentPaise(comp.state);
    if (paise === null) {
      unknownKeys.push(comp.key);
    } else {
      totalPaise += paise;
      if (comp.key === 'tcs' && isAmount(comp.state)) {
        tcs = comp.state.paise;
      } else if (comp.key === 'tcs' && isIncluded(comp.state)) {
        tcs = 0;
      }
    }
  }

  // Step 5: any unknown → pending (R1.2)
  if (unknownKeys.length > 0) {
    return {
      total: { status: 'pending', unknownKeys },
      ghosts,
      resolvedComponents: components,
    };
  }

  // Step 6: complete
  return {
    total: { status: 'complete', totalPaise, tcs },
    ghosts,
    resolvedComponents: components,
  };
}

// ── applyConfirmedSoloRate ────────────────────────────────────────────────────

/**
 * applyConfirmedSoloRate – replaces the land component with a confirmed
 * solo rate. Never adds a new component (R2.3).
 *
 * If there is no land component, the input is returned unchanged.
 */
export function applyConfirmedSoloRate(
  input: QuoteInput,
  soloRatePaise: number,
): QuoteInput {
  const landExists = input.components.some((c) => c.key === 'land');

  if (!landExists) {
    return input;
  }

  const updatedComponents = input.components.map((c) => {
    if (c.key === 'land') {
      return {
        key: c.key,
        label: c.label,
        state: { kind: 'amount' as const, paise: soloRatePaise },
      };
    }
    return c;
  });

  // Update occupancy so pricedFor matches actualCount (ghost should now resolve)
  const updatedOccupancy = {
    pricedFor: input.occupancy.actualCount,
    actualCount: input.occupancy.actualCount,
  };

  return {
    ...input,
    components: updatedComponents,
    occupancy: updatedOccupancy,
  };
}
