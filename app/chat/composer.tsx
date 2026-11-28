'use client';

/**
 * The chat message box: a textarea that grows with what you write (up to about 8 lines, then
 * scrolls), sends with Enter (Shift+Enter for a new line; on touch screens Enter adds a line and
 * the button sends), never sends half-typed words from an IME, stays usable while Aura replies,
 * takes pasted or dropped files, and keeps an unsent draft per conversation.
 */

import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { SendIcon, StopIcon } from '../components/icons';

const MAX_HEIGHT = 200;
const draftStorageKey = (key: string) => `aura-draft:${key}`;

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Aura is replying: you can keep typing, and the button stops the reply */
  busy: boolean;
  onStop?: () => void;
  /** Can't type at all (e.g., while recording a voice message) */
  disabled?: boolean;
  /** There's something to send (text or attachments) */
  canSend: boolean;
  onFiles?: (files: File[]) => void;
  /** Keeps the unsent text per conversation (and across reloads) under this key */
  draftKey?: string;
  placeholder?: string;
  /** Buttons shown in the box's bottom row, left of Send (attach, voice...) */
  tools?: React.ReactNode;
}

const readDraft = (key: string) => {
  try { return localStorage.getItem(draftStorageKey(key)) ?? ''; } catch { return ''; }
};
const writeDraft = (key: string, text: string) => {
  try {
    if (text) localStorage.setItem(draftStorageKey(key), text);
    else localStorage.removeItem(draftStorageKey(key));
  } catch { /* storage unavailable: drafts last until reload */ }
};

export const Composer = forwardRef<HTMLTextAreaElement, ComposerProps>(function Composer(
  { value, onChange, onSend, busy, onStop, disabled, canSend, onFiles, draftKey, placeholder = 'Talk to Aura…', tools },
  ref,
) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => textarea.current!, []);
  const [touch, setTouch] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Touch screens: Enter adds a line (the button sends) and nothing grabs focus on load
  useEffect(() => {
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    setTouch(coarse);
    if (!coarse) textarea.current?.focus();
  }, []);

  // Grow with the text up to MAX_HEIGHT, then scroll; shrink back when it's cleared
  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = 'auto';
    const height = Math.min(el.scrollHeight, MAX_HEIGHT);
    el.style.height = `${height}px`;
    el.style.overflowY = el.scrollHeight > MAX_HEIGHT ? 'auto' : 'hidden';
  }, [value]);

  // Drafts: every change is saved under the current conversation. When the conversation changes
  // (or on first load), its own draft is brought back instead, so one chat's text never lands in another
  const draftOwner = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!draftKey) return;
    if (draftOwner.current !== draftKey) {
      const firstLoad = draftOwner.current === undefined;
      draftOwner.current = draftKey;
      const saved = readDraft(draftKey);
      if (saved !== value && (saved || !firstLoad)) onChange(saved);
      return;
    }
    writeDraft(draftKey, value);
    // onChange is the parent's state setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey, value]);

  const send = useCallback(() => {
    if (!canSend || busy || disabled) return;
    onSend();
  }, [canSend, busy, disabled, onSend]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter') return;
    // Enter that confirms a word in an IME (Chinese, Japanese, Korean...) is not "send"
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    // Ctrl/Cmd+Enter always sends; Shift+Enter (and Enter on touch screens) adds a line
    if (e.ctrlKey || e.metaKey || (!e.shiftKey && !e.altKey && !touch)) {
      e.preventDefault();
      send();
    }
  };

  const takeFiles = (files: FileList | null | undefined) => {
    const list = Array.from(files ?? []);
    if (list.length > 0 && onFiles) onFiles(list);
    return list.length > 0;
  };

  const showStop = busy && Boolean(onStop);

  return (
    <div
      className={`relative flex-1 rounded-2xl border bg-[var(--muted)]/30 transition-colors duration-200 focus-within:border-violet-500/50 focus-within:ring-2 focus-within:ring-violet-500/10 focus-within:bg-[var(--background)] ${dragging ? 'border-violet-500 ring-2 ring-violet-500/20' : 'border-[var(--border)]'} ${disabled ? 'opacity-50' : ''}`}
      onDragOver={e => { if (onFiles && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => { setDragging(false); if (takeFiles(e.dataTransfer.files)) e.preventDefault(); }}
    >
      <label htmlFor="chat-message" className="sr-only">Message Aura</label>
      <textarea
        id="chat-message"
        ref={textarea}
        rows={1}
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        // Pasted images and files are attached; pasted text goes in as usual
        onPaste={e => { if (!e.clipboardData.getData('text') && takeFiles(e.clipboardData.files)) e.preventDefault(); }}
        placeholder={placeholder}
        disabled={disabled}
        enterKeyHint={touch ? 'enter' : 'send'}
        className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-base md:text-sm leading-6 outline-none placeholder:text-[var(--muted-foreground)] disabled:cursor-not-allowed scrollbar-thin"
        style={{ maxHeight: MAX_HEIGHT }}
      />
      <div className="flex items-center justify-between gap-2 px-2 pb-2">
        <div className="flex items-center gap-1">{tools}</div>
        <button
        type="button"
        onClick={showStop ? onStop : send}
        disabled={showStop ? false : !canSend || busy || disabled}
        aria-label={showStop ? 'Stop Aura\'s reply' : 'Send message'}
        title={showStop ? 'Stop' : touch ? 'Send' : 'Send (Enter)'}
        className="shrink-0 h-9 w-9 rounded-xl bg-gradient-to-r from-violet-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/25 hover:shadow-violet-500/40 hover:from-violet-500 hover:to-purple-500 disabled:opacity-30 disabled:shadow-none transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
      >
        {showStop ? <StopIcon size={14} /> : <SendIcon size={16} />}
        </button>
      </div>
    </div>
  );
});
