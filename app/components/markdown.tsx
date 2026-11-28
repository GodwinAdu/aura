'use client';

import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/**
 * Renders Aura's replies as Markdown: headings, lists, tables, code, links.
 * Raw HTML in a reply is not rendered (react-markdown's default), so a reply can't inject markup.
 */

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
  ),
  // Wide tables scroll inside the bubble instead of stretching the page
  table: ({ children }) => (
    <div className="aura-md-table"><table>{children}</table></div>
  ),
};

export function Markdown({ text, streaming = false }: { text: string; streaming?: boolean }) {
  return (
    <div className={`aura-md${streaming ? ' aura-md-streaming' : ''}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
