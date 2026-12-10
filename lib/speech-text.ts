/**
 * A chat message as text to read aloud: no card markers, Markdown symbols, links, code or emoji.
 * Pure, used by the browser (built-in voice) and the server (/api/speak).
 */

export const MAX_SPOKEN = 4000;

export function speechText(markdown: string): string {
  return markdown
    .replace(/\[\[(draft|approval):[A-Za-z0-9_-]+\]\]/g, '')
    .replace(/```[\s\S]*?```/g, ' (code left out) ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/(\*\*|\*|~~)(?=\S)([^\n]*?\S)\1/g, '$2')
    .replace(/\|/g, ' ')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, MAX_SPOKEN);
}
