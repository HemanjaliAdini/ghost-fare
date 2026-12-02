/**
 * seance.ts – the Séance logic now lives in @ghost-fare/engine so the MCP
 * server can share it. This file keeps the web app's import path unchanged.
 */
export { buildSeance, shortName, describeItem, isCheckoutDay, headlineFor } from '@ghost-fare/engine';
export type { QuoteIn, Mark, TimelineEntry, TimelineDay, Summary, Seance } from '@ghost-fare/engine';
