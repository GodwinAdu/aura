/**
 * Markers that show reply drafts as cards in the chat. Pure functions, used by the server
 * (when sending a message) and the browser (when showing it).
 */

/** The marker that shows a draft as a card in the chat */
export const draftMarker = (id: string) => `[[draft:${id}]]`;

/** Splits a message into its text and the drafts it shows */
export function parseDraftMarkers(text: string): { text: string; draftIds: string[] } {
  const draftIds: string[] = [];
  const cleaned = text.replace(/\[\[draft:([A-Za-z0-9_-]{6,})\]\]/g, (_, id: string) => {
    draftIds.push(id);
    return '';
  });
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trim(), draftIds };
}

/** Splits a message into its text and the actions waiting for the user's OK that it shows */
export function parseApprovalMarkers(text: string): { text: string; approvalIds: string[] } {
  const approvalIds: string[] = [];
  const cleaned = text.replace(/\[\[approval:([A-Za-z0-9_-]{6,})\]\]/g, (_, id: string) => {
    approvalIds.push(id);
    return '';
  });
  return { text: cleaned.replace(/\n{3,}/g, '\n\n').trim(), approvalIds };
}
