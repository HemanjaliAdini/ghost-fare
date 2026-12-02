/**
 * model.ts – the session logic now lives in @ghost-fare/engine so the MCP
 * server can share it. This file keeps the web app's import path unchanged.
 */
export {
  CATEGORY_LABEL,
  componentLabel,
  componentFor,
  buildGhosts,
  buildComponents,
  newSession,
  answerGhost,
  answerComponent,
  computeTotal,
  parseRupees,
  openGhosts,
  buildAskMessage,
} from '@ghost-fare/engine';
export type { CandidateGhostIn, Extraction, UiGhost, Session, Answer } from '@ghost-fare/engine';
