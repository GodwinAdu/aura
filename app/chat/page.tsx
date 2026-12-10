'use client';

import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PushPrompt } from '../push-prompt';
import { DraftCard } from '../draft-card';
import { parseApprovalMarkers, parseDraftMarkers } from '@/lib/draft-markers';
import { ApprovalCard } from '../approval-card';
import { speak, stopSpeaking as stopVoice, useHandsFree, type HandsFreePhase } from './voice';
import { speechText } from '@/lib/speech-text';
import { Composer } from './composer';
import { Markdown } from '../components/markdown';
import { readAgentStream, replyErrorMessage } from '@/lib/agent-stream';
import { 
  AuraLogo, AuraLogoSmall, PlusIcon, SendIcon, BrainIcon, ActivityIcon, SparklesIcon, SettingsIcon, 
  BellIcon, MicIcon, MicOffIcon, VolumeIcon, CopyIcon, RefreshIcon, EditIcon, TrashIcon, 
  ThumbsUpIcon, ThumbsDownIcon, PaperclipIcon, SearchIcon, ShareIcon, PinIcon, 
  DownloadIcon, MoreHorizontalIcon, StopIcon, ForwardIcon, CheckIcon, XIcon,
  ScheduleIcon
} from '../components/icons';
import { 
  Button, Card, Badge, TypingIndicator, Modal, Dropdown, DropdownItem, 
  DropdownDivider, IconButton, Toast, SearchInput, FilePreview, VoiceRecordingIndicator
} from '../components/ui';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt?: string;
  attachments?: FileAttachment[];
  feedback?: 'positive' | 'negative';
  pinned?: boolean;
  edited?: boolean;
}

interface FileAttachment {
  id: string;
  name: string;
  type: string;
  url: string;
  size?: number;
}

interface Thread {
  id: string;
  title: string;
  messageCount: number;
  updatedAt: string;
}

export default function ChatPage() {
  const [currentThread, setCurrentThread] = useState('main-chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  // What Aura is doing right now ("Checking your inbox…"), while a tool runs
  const [agentStatus, setAgentStatus] = useState('');
  // Voice-first (Settings → Accessibility, or "turn on voice mode" to Aura): replies read aloud
  const { data: voiceSettings } = useQuery({
    queryKey: ['voice-settings'],
    queryFn: async () => {
      const res = await fetch('/api/settings');
      const s = res.ok ? await res.json() : {};
      return { voiceFirst: s.voiceFirst === true, voiceSpeed: Number(s.voiceSpeed) || 1 };
    },
    refetchInterval: 30_000,
  });
  const voiceFirst = voiceSettings?.voiceFirst ?? false;
  const voiceSpeed = voiceSettings?.voiceSpeed ?? 1;
  /** What screen readers announce (new replies, what Aura is doing) */
  const [announcement, setAnnouncement] = useState('');
  const [loaded, setLoaded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  useEffect(() => { busyRef.current = isLoading; }, [isLoading]);

  // ─── Enhanced State ────────────────────────────────────
  const [attachments, setAttachments] = useState<FileAttachment[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [editingMessage, setEditingMessage] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info'; visible: boolean }>({ message: '', type: 'info', visible: false });
  const [contextMenuOpen, setContextMenuOpen] = useState<string | null>(null);
  const [showThreadRename, setShowThreadRename] = useState(false);
  const [threadRenameValue, setThreadRenameValue] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [showMemoryPreview, setShowMemoryPreview] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // ─── Toast Helper ────────────────────────────────────
  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type, visible: true });
    setTimeout(() => setToast(prev => ({ ...prev, visible: false })), 3000);
  }, []);

  // ─── Voice Recording ─────────────────────────────────
  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' });
      const chunks: Blob[] = [];

      mediaRecorder.ondataavailable = (e) => chunks.push(e.data);
      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(chunks, { type: 'audio/webm' });
        stream.getTracks().forEach(track => track.stop());
        
        // Send to transcription API
        showToast('Transcribing...', 'info');
        
        try {
          const formData = new FormData();
          formData.append('audio', audioBlob, 'recording.webm');
          
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            body: formData,
          });
          
          if (res.ok) {
            const { text } = await res.json();
            if (text) {
              setInput(prev => prev ? `${prev} ${text}` : text);
              showToast('Transcription complete', 'success');
              inputRef.current?.focus();
            } else {
              showToast('No speech detected', 'info');
            }
          } else {
            const error = await res.json().catch(() => ({}));
            showToast(error.error || 'Transcription failed', 'error');
          }
        } catch {
          showToast('Failed to transcribe audio', 'error');
        }
      };

      mediaRecorder.start();
      mediaRecorderRef.current = mediaRecorder;
      setIsRecording(true);
      setRecordingDuration(0);
      
      recordingIntervalRef.current = setInterval(() => {
        setRecordingDuration(d => d + 1);
      }, 1000);
    } catch (err) {
      showToast('Could not access microphone', 'error');
    }
  }, [showToast]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
      }
    }
  }, [isRecording]);

  // ─── Text-to-Speech ──────────────────────────────────
  // Aura's natural voice (/api/speak), or the browser's own when that isn't set up
  const voiceSpeedRef = useRef(1);
  useEffect(() => { voiceSpeedRef.current = voiceSpeed; }, [voiceSpeed]);
  const speakMessage = useCallback((text: string) => {
    setIsSpeaking(true);
    speak(text, voiceSpeedRef.current).finally(() => setIsSpeaking(false));
  }, []);

  const stopSpeaking = useCallback(() => {
    stopVoice();
    setIsSpeaking(false);
  }, []);

  // ─── File Attachments ────────────────────────────────
  /** Attaches files: from the picker, or pasted or dropped into the message box */
  const addFiles = useCallback((files: File[]) => {
    const newAttachments: FileAttachment[] = files.map(file => ({
      id: `file_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      name: file.name || 'pasted-image.png',
      type: file.type,
      url: URL.createObjectURL(file),
      size: file.size,
    }));
    setAttachments(prev => [...prev, ...newAttachments]);
  }, []);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    addFiles(Array.from(e.target.files));
    e.target.value = '';
  }, [addFiles]);

  const removeAttachment = useCallback((id: string) => {
    setAttachments(prev => {
      const toRemove = prev.find(a => a.id === id);
      if (toRemove?.url.startsWith('blob:')) {
        URL.revokeObjectURL(toRemove.url);
      }
      return prev.filter(a => a.id !== id);
    });
  }, []);

  // ─── Message Actions ─────────────────────────────────
  const copyMessage = useCallback(async (content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      showToast('Copied to clipboard', 'success');
    } catch {
      showToast('Failed to copy', 'error');
    }
    setContextMenuOpen(null);
  }, [showToast]);

  const deleteMessage = useCallback((id: string) => {
    setMessages(prev => prev.filter(m => m.id !== id));
    showToast('Message deleted', 'info');
    setContextMenuOpen(null);
  }, [showToast]);

  const startEditMessage = useCallback((message: Message) => {
    if (message.role !== 'user') return;
    setEditingMessage(message.id);
    setEditContent(message.content);
    setContextMenuOpen(null);
  }, []);

  const saveEditMessage = useCallback(() => {
    if (!editingMessage || !editContent.trim()) return;
    setMessages(prev => prev.map(m => 
      m.id === editingMessage 
        ? { ...m, content: editContent, edited: true }
        : m
    ));
    setEditingMessage(null);
    setEditContent('');
    showToast('Message edited', 'success');
  }, [editingMessage, editContent, showToast]);

  const setMessageFeedback = useCallback(async (id: string, feedback: 'positive' | 'negative') => {
    const message = messages.find(m => m.id === id);
    const newFeedback = message?.feedback === feedback ? undefined : feedback;
    
    // Update local state immediately
    setMessages(prev => prev.map(m => 
      m.id === id ? { ...m, feedback: newFeedback } : m
    ));
    setContextMenuOpen(null);
    
    // Save to backend if setting feedback (not clearing)
    if (newFeedback && message) {
      try {
        await fetch('/api/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messageId: id,
            messageContent: message.content,
            feedback: newFeedback,
            threadId: currentThread,
          }),
        });
        showToast(feedback === 'positive' ? 'Thanks for the feedback!' : 'Feedback noted', 'success');
      } catch {
        // Feedback is still saved locally even if API fails
      }
    }
  }, [messages, currentThread, showToast]);

  const togglePinMessage = useCallback(async (id: string) => {
    const message = messages.find(m => m.id === id);
    if (!message) return;
    
    const isPinned = message.pinned;
    
    // Update local state immediately
    setMessages(prev => prev.map(m => 
      m.id === id ? { ...m, pinned: !m.pinned } : m
    ));
    setContextMenuOpen(null);
    
    try {
      if (isPinned) {
        // Unpin
        await fetch(`/api/pins?messageId=${encodeURIComponent(id)}`, { method: 'DELETE' });
        showToast('Message unpinned', 'info');
      } else {
        // Pin
        const res = await fetch('/api/pins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messageId: id,
            content: message.content,
            role: message.role,
            threadId: currentThread,
          }),
        });
        if (res.ok) {
          showToast('Message pinned', 'success');
        }
      }
    } catch {
      // Revert on error
      setMessages(prev => prev.map(m => 
        m.id === id ? { ...m, pinned: isPinned } : m
      ));
      showToast('Failed to update pin', 'error');
    }
  }, [messages, currentThread, showToast]);

  const shareMessage = useCallback(async (content: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ text: content, title: 'Message from Aura' });
      } catch { /* cancelled */ }
    } else {
      await copyMessage(content);
    }
    setContextMenuOpen(null);
  }, [copyMessage]);

  // ─── Regenerate Response ─────────────────────────────
  const regenerateResponse = useCallback(async (afterMessageId: string) => {
    const msgIndex = messages.findIndex(m => m.id === afterMessageId);
    if (msgIndex === -1) return;

    // Find the user message before this assistant message
    let userMsgIndex = msgIndex;
    while (userMsgIndex >= 0 && messages[userMsgIndex].role !== 'user') {
      userMsgIndex--;
    }
    if (userMsgIndex < 0) return;

    const userInput = messages[userMsgIndex].content;
    
    // Remove messages from the assistant response onwards
    setMessages(prev => prev.slice(0, msgIndex));
    setIsLoading(true);
    setStreamingContent('');

    try {
      const res = await fetch('/api/agents/assistant/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
        body: JSON.stringify({ input: userInput, threadId: currentThread }),
      });

      if (res.ok && res.headers.get('content-type')?.includes('text/event-stream')) {
        let fullContent = '';
        let streamError: string | undefined;
        if (res.body) {
          ({ text: fullContent, error: streamError } = await readAgentStream(res.body, setStreamingContent, setAgentStatus));
        }

        // A failed reply shows why, instead of leaving the chat with no answer
        const replyText = fullContent || (streamError ? replyErrorMessage(streamError) : '');
        if (replyText) {
          setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: replyText, createdAt: new Date().toISOString() }]);
        }
        setStreamingContent('');
      }
    } catch {
      showToast('Failed to regenerate response', 'error');
    } finally {
      setIsLoading(false);
      setStreamingContent('');
      setAgentStatus('');
    }
    setContextMenuOpen(null);
  }, [messages, currentThread, showToast]);

  // ─── Search ──────────────────────────────────────────
  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const query = searchQuery.toLowerCase();
    return messages.filter(m => m.content.toLowerCase().includes(query));
  }, [messages, searchQuery]);

  const displayMessages = showSearch ? filteredMessages : messages;

  // ─── Export Chat ─────────────────────────────────────
  const exportChat = useCallback(() => {
    const content = messages.map(m => {
      const role = m.role === 'user' ? 'You' : 'Aura';
      const time = m.createdAt ? new Date(m.createdAt).toLocaleString() : '';
      return `[${time}] ${role}: ${m.content}`;
    }).join('\n\n');

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aura-chat-${new Date().toISOString().split('T')[0]}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Chat exported', 'success');
  }, [messages, showToast]);

  // Messages Aura sends on its own (briefings, new email, heads-ups) appear without reloading
  useEffect(() => {
    if (currentThread !== 'main-chat') return;
    const timer = setInterval(async () => {
      if (busyRef.current || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/threads/main-chat/messages?limit=50');
        if (!res.ok) return;
        const data = await res.json();
        const server: Message[] = (data.messages || []).map((m: any) => ({ id: m.id, role: m.role, content: m.content, createdAt: m.createdAt }));
        if (busyRef.current || server.length === 0) return;
        setMessages(prev => (prev.at(-1)?.content === server.at(-1)?.content ? prev : server));
      } catch { /* try again next time */ }
    }, 15000);
    return () => clearInterval(timer);
  }, [currentThread]);

  // Load threads list
  const { data: threadsData, refetch: refetchThreads } = useQuery({
    queryKey: ['threads'],
    queryFn: async () => {
      const res = await fetch('/api/threads');
      return res.ok ? res.json() : { threads: [] };
    },
    refetchInterval: 30000,
  });

  // Poll for notifications
  const { data: notifData, refetch: refetchNotifs } = useQuery({
    queryKey: ['notifications'],
    queryFn: async () => {
      const res = await fetch('/api/notifications');
      return res.ok ? res.json() : { notifications: [], unreadCount: 0 };
    },
    refetchInterval: 15000,
  });

  const notifications = notifData?.notifications || [];
  const unreadCount = notifData?.unreadCount || 0;

  // Fetch memory preview
  const { data: memoryData } = useQuery({
    queryKey: ['memory-preview'],
    queryFn: async () => {
      const res = await fetch('/api/memories?limit=5');
      return res.ok ? res.json() : { entries: [] };
    },
    refetchInterval: 60000,
  });

  const recentMemories = memoryData?.entries?.slice(0, 5) || [];

  // ─── Thread Rename ───────────────────────────────────
  const renameThread = useCallback(async () => {
    if (!threadRenameValue.trim()) return;
    try {
      const res = await fetch(`/api/threads/${currentThread}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: threadRenameValue.trim() }),
      });
      if (res.ok) {
        showToast('Thread renamed', 'success');
        refetchThreads();
      } else {
        showToast('Failed to rename thread', 'error');
      }
    } catch {
      showToast('Failed to rename thread', 'error');
    }
    setShowThreadRename(false);
  }, [currentThread, threadRenameValue, showToast, refetchThreads]);

  // Schedule message handler
  const scheduleMessage = useCallback(async () => {
    if (!input.trim() || !scheduledDate || !scheduledTime) return;
    
    const scheduled = new Date(`${scheduledDate}T${scheduledTime}`);
    if (scheduled <= new Date()) {
      showToast('Please select a future time', 'error');
      return;
    }
    
    try {
      const res = await fetch('/api/scheduled', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: input.trim(),
          threadId: currentThread,
          scheduledFor: scheduled.toISOString(),
        }),
      });
      
      if (res.ok) {
        showToast(`Message scheduled for ${scheduled.toLocaleString()}`, 'success');
        setInput('');
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Failed to schedule', 'error');
      }
    } catch {
      showToast('Failed to schedule message', 'error');
    }
    
    setShowScheduleModal(false);
    setScheduledDate('');
    setScheduledTime('');
  }, [input, scheduledDate, scheduledTime, currentThread, showToast]);

  const dismissNotifications = async () => {
    await fetch('/api/notifications', { method: 'DELETE' });
    refetchNotifs();
  };

  // Load messages for current thread
  useEffect(() => {
    setLoaded(false);
    
    // Load messages and pins in parallel
    Promise.all([
      fetch(`/api/threads/${currentThread}/messages?limit=50`).then(r => r.ok ? r.json() : { messages: [] }),
      fetch(`/api/pins?threadId=${encodeURIComponent(currentThread)}`).then(r => r.ok ? r.json() : { pins: [] }),
    ])
      .then(async ([messagesData, pinsData]) => {
        const pinnedIds = new Set((pinsData.pins || []).map((p: any) => p.messageId));
        const msgs = (messagesData.messages || []).map((m: any) => ({ 
          id: m.id, 
          role: m.role, 
          content: m.content, 
          createdAt: m.createdAt,
          pinned: pinnedIds.has(m.id),
        }));
        setMessages(msgs);

        // AUTO-GREETING: If brand new (no messages anywhere), trigger onboarding
        if (msgs.length === 0 && currentThread === 'main-chat') {
          const threadsRes = await fetch('/api/threads').then(r => r.ok ? r.json() : { threads: [] }).catch(() => ({ threads: [] }));
          if (!threadsRes.threads || threadsRes.threads.length === 0) {
            setIsLoading(true);
            try {
              const res = await fetch('/api/agents/assistant', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ input: 'hi', threadId: currentThread }),
              });
              if (res.ok) {
                const d = await res.json();
                setMessages([{ id: `a_${Date.now()}`, role: 'assistant', content: d.content, createdAt: new Date().toISOString() }]);
              }
            } catch {}
            setIsLoading(false);
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, [currentThread]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, streamingContent]);

  /** Sends what's in the message box, or `spoken` (hands-free); resolves with Aura's reply */
  const sendMessage = useCallback(async (spoken?: string): Promise<string> => {
    const typed = typeof spoken !== 'string';
    const text = typed ? input.trim() : spoken.trim();
    const files = typed ? attachments : [];
    if ((!text && files.length === 0) || busyRef.current) return '';

    // Include attachment descriptions in the message for the AI
    let messageContent = text;
    if (files.length > 0) {
      const attachmentDescriptions = files.map(a => `[Attached: ${a.name} (${a.type})]`).join(' ');
      messageContent = messageContent 
        ? `${messageContent}\n\n${attachmentDescriptions}`
        : attachmentDescriptions;
    }
    
    const userMsg: Message = { 
      id: `u_${Date.now()}`, 
      role: 'user', 
      content: text, // Keep original for display
      createdAt: new Date().toISOString(),
      attachments: files.length > 0 ? [...files] : undefined,
    };
    setMessages(prev => [...prev, userMsg]);
    if (typed) {
      setInput('');
      setAttachments([]);
    }
    busyRef.current = true;
    setIsLoading(true);
    let reply = '';
    setStreamingContent('');

    try {
      abortControllerRef.current = new AbortController();
      const res = await fetch('/api/agents/assistant/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'text/event-stream' },
        // Spoken turns (hands-free) get replies written for the ear
        body: JSON.stringify({ input: messageContent, threadId: currentThread, voice: !typed }),
        signal: abortControllerRef.current.signal,
      });

      if (res.ok && res.headers.get('content-type')?.includes('text/event-stream')) {
        let fullContent = '';
        let streamError: string | undefined;
        if (res.body) {
          ({ text: fullContent, error: streamError } = await readAgentStream(res.body, setStreamingContent, setAgentStatus));
        }

        // A failed reply shows why, instead of leaving the chat with no answer
        const replyText = fullContent || (streamError ? replyErrorMessage(streamError) : '');
        reply = replyText;
        if (replyText) {
          setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: replyText, createdAt: new Date().toISOString() }]);
        }
        setStreamingContent('');
        refetchThreads();
      } else {
        const data = res.ok ? await res.json() : null;
        if (data?.content) {
          reply = data.content;
          setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: data.content, createdAt: new Date().toISOString() }]);
        } else {
          const fallback = await fetch('/api/agents/assistant', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ input: userMsg.content, threadId: currentThread }),
          });
          if (fallback.ok) {
            const fb = await fallback.json();
            reply = fb.content || '';
            setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: fb.content || '', createdAt: new Date().toISOString() }]);
          }
        }
        refetchThreads();
      }
    } catch (err) {
      // Don't show error if user aborted
      if (err instanceof Error && err.name === 'AbortError') {
        return '';
      }
      setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: "I can't reach my server right now. Is Aura running (`kernova dev`)?", createdAt: new Date().toISOString() }]);
    } finally {
      setIsLoading(false);
      setStreamingContent('');
      setAgentStatus('');
      abortControllerRef.current = null;
      if (typed) inputRef.current?.focus();
    }
    return reply;
  }, [input, attachments, currentThread, refetchThreads]);

  // Hands-free: listen, send what was said, read the reply aloud, listen again
  const handsFree = useHandsFree(sendMessage, useCallback((message: string) => showToast(message, 'error'), [showToast]), voiceSpeed);
  const handsFreeOn = handsFree.phase !== 'off';

  // New replies from Aura: read aloud in voice-first mode, announced to screen readers otherwise.
  // Hands-free reads its own replies; messages already there when the chat opened aren't repeated
  const seenIds = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!loaded) return;
    if (seenIds.current === null) {
      seenIds.current = new Set(messages.map(m => m.id));
      return;
    }
    const fresh = messages.filter(m => !seenIds.current!.has(m.id));
    fresh.forEach(m => seenIds.current!.add(m.id));
    // Only replies that just arrived (not an older conversation being opened)
    const reply = fresh.filter(m => m.role === 'assistant' && (!m.createdAt || Date.now() - Date.parse(m.createdAt) < 120_000)).at(-1);
    if (!reply || handsFreeOn) return;
    if (voiceFirst) speakMessage(reply.content);
    else setAnnouncement(`Aura: ${speechText(reply.content).slice(0, 600)}`);
  }, [messages, loaded, voiceFirst, handsFreeOn, speakMessage]);

  // What Aura is doing, for screen readers ("Checking your inbox…")
  useEffect(() => {
    if (agentStatus) setAnnouncement(agentStatus);
  }, [agentStatus]);

  // Keyboard: Alt+T talks (or stops talking), Escape stops Aura speaking
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        if (handsFreeOn) handsFree.stop();
        else void handsFree.start();
      } else if (e.key === 'Escape' && (isSpeaking || handsFree.phase === 'speaking')) {
        stopVoice();
        setIsSpeaking(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handsFree, handsFreeOn, isSpeaking]);

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    // Save what we have so far
    if (streamingContent) {
      setMessages(prev => [...prev, { id: `a_${Date.now()}`, role: 'assistant', content: streamingContent + '... (stopped)', createdAt: new Date().toISOString() }]);
    }
    setIsLoading(false);
    setStreamingContent('');
    showToast('Generation stopped', 'info');
  }, [streamingContent, showToast]);

  const newChat = () => {
    const id = `chat_${Date.now()}`;
    setCurrentThread(id);
    setMessages([]);
    fetch('/api/threads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'New Chat' }) }).then(() => refetchThreads());
  };

  const threads: Thread[] = threadsData?.threads || [];

  return (
    <div className="flex h-[100dvh] bg-[var(--background)] text-[var(--foreground)] pb-14 md:pb-0">
      {/* Sidebar — conversation history */}
      <aside className="hidden md:flex w-72 flex-col border-r border-[var(--border)] bg-[var(--sidebar)]">
        {/* Sidebar Header */}
        <div className="p-4 border-b border-[var(--border)]">
          <div className="flex items-center gap-3 mb-4">
            <div className="relative">
              <AuraLogo size={36} />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[var(--sidebar)]" />
            </div>
            <div>
              <h1 className="font-bold text-base">Aura</h1>
              <p className="text-[11px] text-[var(--muted-foreground)]">Your Personal AI</p>
            </div>
          </div>
          <Button onClick={newChat} variant="secondary" size="md" className="w-full" icon={<PlusIcon size={14} />}>
            New conversation
          </Button>
        </div>

        {/* Search in sidebar */}
        <div className="px-3 pt-3">
          <SearchInput 
            placeholder="Search conversations..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onClear={() => setSearchQuery('')}
          />
        </div>

        {/* Thread list */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin">
          {threads.map((thread) => (
            // Two sibling buttons (a button can't contain another): open the chat, and rename it
            <div
              key={thread.id}
              className={`
                relative group rounded-xl text-sm transition-all duration-200
                ${currentThread === thread.id
                  ? 'bg-gradient-to-r from-violet-500/15 to-purple-500/10 text-[var(--foreground)] border border-violet-500/20'
                  : 'text-[var(--muted-foreground)] hover:bg-[var(--muted)]/50 hover:text-[var(--foreground)]'
                }
              `}
            >
              <button
                onClick={() => setCurrentThread(thread.id)}
                className="w-full text-left px-3 py-2.5 pr-9 rounded-xl"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs opacity-60">💬</span>
                  <span className="truncate flex-1">{thread.title || 'Chat'}</span>
                </div>
                {thread.updatedAt && (
                  <p className="text-[10px] text-[var(--muted-foreground)] mt-0.5 pl-5">{timeAgo(thread.updatedAt)}</p>
                )}
              </button>
              <button
                // Renaming applies to the open chat, so open this one first
                onClick={() => { setCurrentThread(thread.id); setThreadRenameValue(thread.title || ''); setShowThreadRename(true); }}
                className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded hover:bg-[var(--muted)] transition-all"
                aria-label={`Rename ${thread.title || 'chat'}`}
              >
                <EditIcon size={12} />
              </button>
            </div>
          ))}
          {threads.length === 0 && (
            <div className="text-center py-8">
              <p className="text-xs text-[var(--muted-foreground)]">No conversations yet</p>
              <p className="text-[10px] text-[var(--muted-foreground)] mt-1">Start chatting with Aura!</p>
            </div>
          )}
        </div>

        {/* Sidebar footer */}
        <div className="p-2 border-t border-[var(--border)] space-y-0.5">
          <button 
            onClick={exportChat}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50 transition-all duration-200"
          >
            <DownloadIcon size={16} />
            Export chat
          </button>
          <NavLink href="/memory" icon={<BrainIcon size={16} />} label="Memory" />
          <NavLink href="/people" icon={<span aria-hidden className="text-sm leading-none">💛</span>} label="People" />
          <NavLink href="/insights" icon={<SparklesIcon size={16} />} label="Insights" />
          <NavLink href="/activity" icon={<ActivityIcon size={16} />} label="Activity" />
          <NavLink href="/settings" icon={<SettingsIcon size={16} />} label="Settings" />
        </div>
      </aside>

      {/* Chat Area */}
      <main className="flex-1 flex flex-col min-w-0 relative">
        {/* Header */}
        <header className="shrink-0 glass border-b border-[var(--border)]/50 px-4 md:px-6 py-3 sticky top-0 z-10">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="md:hidden">
                <AuraLogoSmall size={32} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-semibold">Aura</h1>
                  {isLoading && (
                    <Badge variant="success" className="animate-pulse-soft">
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        Thinking
                      </span>
                    </Badge>
                  )}
                  {isSpeaking && (
                    <Badge variant="info" className="animate-pulse-soft">
                      <span className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                        Speaking
                      </span>
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-[var(--muted-foreground)]">
                  Autonomous Personal AI
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <IconButton 
                icon={<BrainIcon size={16} />} 
                label="What Aura knows"
                onClick={() => setShowMemoryPreview(true)}
              />
              <IconButton 
                icon={<SearchIcon size={16} />} 
                label="Search messages"
                onClick={() => setShowSearch(!showSearch)}
              />
              {unreadCount > 0 && (
                <button 
                  onClick={dismissNotifications}
                  className="relative p-2 rounded-xl hover:bg-[var(--muted)]/50 transition-colors"
                >
                  <BellIcon size={18} />
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-violet-500 text-white text-[9px] font-bold flex items-center justify-center badge-bounce">
                    {unreadCount}
                  </span>
                </button>
              )}
              {isSpeaking && (
                <IconButton 
                  icon={<StopIcon size={14} />} 
                  label="Stop speaking"
                  onClick={stopSpeaking}
                  className="text-red-500"
                />
              )}
              <Button onClick={newChat} variant="ghost" size="sm" icon={<PlusIcon size={14} />}>
                <span className="hidden sm:inline">New</span>
              </Button>
            </div>
          </div>

          {/* Search Bar */}
          {showSearch && (
            <div className="mt-3 animate-slide-down">
              <SearchInput
                placeholder="Search in conversation..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => { setSearchQuery(''); setShowSearch(false); }}
                autoFocus
              />
              {searchQuery && (
                <p className="text-[10px] text-[var(--muted-foreground)] mt-1.5">
                  Found {filteredMessages.length} message{filteredMessages.length !== 1 ? 's' : ''}
                </p>
              )}
            </div>
          )}
        </header>

        {/* For screen readers: new replies and what Aura is doing */}
        <div aria-live="polite" aria-atomic="true" className="sr-only">{announcement}</div>

        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto scrollbar-thin" role="region" aria-label="Conversation with Aura">
          <div className="mx-auto max-w-3xl px-4 py-6 space-y-4">
            {/* Pinned Messages */}
            {messages.some(m => m.pinned) && (
              <Card variant="gradient" className="p-3 mb-4">
                <p className="text-[10px] font-semibold text-violet-400 mb-2 flex items-center gap-1.5">
                  <PinIcon size={12} /> Pinned Messages
                </p>
                <div className="space-y-2">
                  {messages.filter(m => m.pinned).map(m => (
                    <div key={m.id} className="text-xs text-[var(--muted-foreground)] truncate p-2 bg-[var(--muted)]/30 rounded-lg">
                      {m.content.slice(0, 100)}...
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Notification Banner */}
            {notifications.length > 0 && (
              <Card variant="gradient" className="p-4 animate-slide-down">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <BellIcon size={14} className="text-violet-400" />
                    <p className="text-xs font-semibold text-violet-400">
                      {unreadCount} notification{unreadCount > 1 ? 's' : ''} from Aura
                    </p>
                  </div>
                  <button 
                    onClick={dismissNotifications} 
                    className="text-[10px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-colors"
                  >
                    Dismiss all
                  </button>
                </div>
                <div className="space-y-2">
                  {notifications.slice(0, 3).map((n: any) => (
                    <div key={n.id} className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[var(--muted)]/30">
                      <span className="text-sm mt-0.5">
                        {n.priority === 'urgent' ? '🚨' : n.priority === 'high' ? '⚠️' : '📋'}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium">{n.title}</p>
                        <p className="text-[10px] text-[var(--muted-foreground)] truncate">{n.body}</p>
                      </div>
                      <span className="text-[9px] text-[var(--muted-foreground)] shrink-0">{timeAgo(n.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {/* Welcome State */}
            {loaded && messages.length === 0 && (
              <div className="flex flex-col items-center justify-center min-h-[50vh] text-center animate-fade-in">
                <div className="relative mb-6">
                  <div className="absolute inset-0 blur-3xl opacity-30 bg-gradient-to-br from-violet-500 to-purple-500 rounded-full scale-150" />
                  <div className="relative animate-float">
                    <AuraLogo size={72} />
                  </div>
                </div>
                <h2 className="text-2xl font-bold mb-2">
                  Hey, I&apos;m <span className="gradient-text">Aura</span> ✨
                </h2>
                <p className="text-sm text-[var(--muted-foreground)] max-w-md mb-8 leading-relaxed">
                  Your autonomous personal AI. I remember everything, act on your behalf, 
                  and learn your preferences over time.
                </p>
                <div className="grid gap-3 sm:grid-cols-2 w-full max-w-lg">
                  {[
                    { text: 'My name is...', icon: '👋' },
                    { text: 'What\'s the weather?', icon: '🌤️' },
                    { text: 'Help me plan my week', icon: '📅' },
                    { text: 'Remind me tomorrow at 9am', icon: '⏰' },
                  ].map((q) => (
                    <button 
                      key={q.text} 
                      onClick={() => { setInput(q.text); inputRef.current?.focus(); }}
                      className="
                        flex items-center gap-3 rounded-xl border border-[var(--border)] 
                        px-4 py-3 text-sm text-left
                        bg-[var(--muted)]/30 hover:bg-[var(--muted)]/50
                        hover:border-violet-500/30 hover:shadow-md
                        transition-all duration-200
                        interactive touch-feedback
                      "
                    >
                      <span className="text-lg">{q.icon}</span>
                      <span>{q.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Messages */}
            {displayMessages.map((msg, idx) => (
              <div key={msg.id}>
                {shouldShowDateSeparator(displayMessages, idx) && msg.createdAt && (
                  <DateSeparator date={msg.createdAt} />
                )}
                <MessageBubble 
                  message={msg} 
                  isLatest={idx === displayMessages.length - 1}
                  isEditing={editingMessage === msg.id}
                  editContent={editContent}
                  onEditChange={setEditContent}
                  onEditSave={saveEditMessage}
                  onEditCancel={() => setEditingMessage(null)}
                  onCopy={() => copyMessage(msg.content)}
                  onDelete={() => deleteMessage(msg.id)}
                  onEdit={() => startEditMessage(msg)}
                  onRegenerate={() => regenerateResponse(msg.id)}
                  onFeedback={(f) => setMessageFeedback(msg.id, f)}
                  onPin={() => togglePinMessage(msg.id)}
                  onShare={() => shareMessage(msg.content)}
                  onSpeak={() => speakMessage(msg.content)}
                  contextMenuOpen={contextMenuOpen === msg.id}
                  onContextMenuToggle={() => setContextMenuOpen(contextMenuOpen === msg.id ? null : msg.id)}
                  searchQuery={searchQuery}
                />
              </div>
            ))}

            {/* Streaming Response */}
            {isLoading && streamingContent && (
              <div className="flex gap-3 message-enter">
                <div className="shrink-0 mt-1">
                  <AuraLogoSmall size={28} />
                </div>
                <div className="flex-1">
                  <div className="rounded-2xl rounded-tl-md bg-[var(--muted)]/50 px-4 py-3 text-[14px] leading-relaxed">
                    <Markdown text={streamingContent} streaming />
                    {agentStatus && (
                      <div className="mt-2 flex items-center gap-2 text-[12px] text-[var(--muted-foreground)]">
                        <TypingIndicator /> <span>{agentStatus}</span>
                      </div>
                    )}
                  </div>
                  <button 
                    onClick={stopGeneration}
                    className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--muted-foreground)] hover:text-red-500 transition-colors"
                  >
                    <StopIcon size={12} /> Stop generating
                  </button>
                </div>
              </div>
            )}

            {/* Loading State */}
            {isLoading && !streamingContent && (
              <div className="flex gap-3 message-enter">
                <div className="shrink-0 mt-1">
                  <AuraLogoSmall size={28} />
                </div>
                <div className="rounded-2xl rounded-tl-md bg-[var(--muted)]/50 px-4 py-3">
                  <ThinkingIndicator status={agentStatus} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Input Area */}
        <div className="shrink-0 border-t border-[var(--border)]/50 p-3 md:p-4 glass">
          <div className="mx-auto max-w-3xl">
            {/* Attachments Preview */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-3">
                {attachments.map(file => (
                  <FilePreview 
                    key={file.id} 
                    file={file} 
                    onRemove={() => removeAttachment(file.id)} 
                  />
                ))}
              </div>
            )}

            {/* Voice-first: one big button to talk, interrupt, or stop */}
            {voiceFirst && (
              <TalkButton
                phase={handsFree.phase}
                speaking={isSpeaking}
                onTalk={() => { void handsFree.start(); }}
                onInterrupt={() => { stopVoice(); setIsSpeaking(false); }}
                onEnd={handsFree.stop}
              />
            )}

            {/* Hands-free conversation */}
            {!voiceFirst && handsFreeOn && <HandsFreeBar phase={handsFree.phase as Exclude<HandsFreePhase, 'off'>} onStop={handsFree.stop} />}

            {/* Voice Recording Indicator */}
            {isRecording && (
              <div className="flex items-center justify-between mb-3">
                <VoiceRecordingIndicator duration={recordingDuration} />
                <Button onClick={stopRecording} variant="danger" size="sm">
                  Stop Recording
                </Button>
              </div>
            )}

            {/* Hidden file picker for the attach button */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.doc,.docx,.txt"
              onChange={handleFileSelect}
              className="hidden"
            />
            {/* Message box: full width, with attach, voice, and schedule in its bottom row */}
            <Composer
              ref={inputRef}
              value={input}
              onChange={setInput}
              onSend={() => { void sendMessage(); }}
              busy={isLoading}
              onStop={stopGeneration}
              disabled={isRecording}
              canSend={Boolean(input.trim()) || attachments.length > 0}
              onFiles={addFiles}
              draftKey={currentThread}
              tools={
                <>
                  <IconButton
                    icon={<PaperclipIcon size={18} />}
                    label="Attach file"
                    onClick={() => fileInputRef.current?.click()}
                    variant="muted"
                  />
                  <IconButton
                    icon={isRecording ? <MicOffIcon size={18} /> : <MicIcon size={18} />}
                    label={isRecording ? "Stop recording" : "Voice input"}
                    onClick={isRecording ? stopRecording : startRecording}
                    variant="muted"
                    className={isRecording ? 'text-red-500 voice-pulse' : ''}
                  />
                  <IconButton
                    icon={<VolumeIcon size={18} />}
                    label={handsFree.phase === 'off' ? 'Talk hands-free' : 'Stop hands-free'}
                    onClick={handsFree.phase === 'off' ? () => { void handsFree.start(); } : handsFree.stop}
                    variant="muted"
                    disabled={isRecording}
                    className={handsFree.phase !== 'off' ? 'text-violet-500 voice-pulse' : ''}
                  />
                  <IconButton
                    icon={<ScheduleIcon size={18} />}
                    label="Schedule message"
                    onClick={() => setShowScheduleModal(true)}
                    variant="muted"
                    disabled={!input.trim()}
                  />
                </>
              }
            />
            <p className="text-[10px] text-[var(--muted-foreground)] text-center mt-2">
              <span className="hidden md:inline">Enter to send · Shift+Enter for a new line · </span>
              Aura can make mistakes. Verify important info.
            </p>
          </div>
        </div>

        <PushPrompt />

        {/* Toast */}
        <Toast message={toast.message} type={toast.type} visible={toast.visible} />

        {/* Thread Rename Modal */}
        <Modal open={showThreadRename} onClose={() => setShowThreadRename(false)} title="Rename conversation">
          <input
            type="text"
            value={threadRenameValue}
            onChange={(e) => setThreadRenameValue(e.target.value)}
            placeholder="Conversation name"
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 px-4 py-3 text-sm outline-none focus:border-violet-500/50"
            autoFocus
          />
          <div className="flex gap-2 mt-4">
            <Button variant="secondary" onClick={() => setShowThreadRename(false)} className="flex-1">Cancel</Button>
            <Button onClick={renameThread} className="flex-1">Save</Button>
          </div>
        </Modal>

        {/* Schedule Message Modal */}
        <Modal open={showScheduleModal} onClose={() => setShowScheduleModal(false)} title="Schedule message">
          <div className="space-y-4">
            <div>
              <label className="text-xs font-medium text-[var(--muted-foreground)] mb-1.5 block">Message</label>
              <p className="text-sm p-3 rounded-xl bg-[var(--muted)]/30 border border-[var(--border)]">
                {input || 'Type a message first'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-[var(--muted-foreground)] mb-1.5 block">Date</label>
                <input
                  type="date"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  min={new Date().toISOString().split('T')[0]}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 px-4 py-2.5 text-sm outline-none focus:border-violet-500/50"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[var(--muted-foreground)] mb-1.5 block">Time</label>
                <input
                  type="time"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--muted)]/30 px-4 py-2.5 text-sm outline-none focus:border-violet-500/50"
                />
              </div>
            </div>
          </div>
          <div className="flex gap-2 mt-4">
            <Button variant="secondary" onClick={() => setShowScheduleModal(false)} className="flex-1">Cancel</Button>
            <Button 
              onClick={scheduleMessage} 
              disabled={!input.trim() || !scheduledDate || !scheduledTime}
              className="flex-1"
              icon={<ScheduleIcon size={14} />}
            >
              Schedule
            </Button>
          </div>
        </Modal>

        {/* Memory Preview Panel (Slide-in from right) */}
        {showMemoryPreview && (
          <>
            <div 
              className="fixed inset-0 bg-black/20 z-40 animate-fade-in"
              onClick={() => setShowMemoryPreview(false)}
            />
            <div className="fixed right-0 top-0 bottom-0 w-80 bg-[var(--background)] border-l border-[var(--border)] z-50 animate-slide-left overflow-hidden flex flex-col">
              <div className="p-4 border-b border-[var(--border)] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BrainIcon size={18} className="text-violet-400" />
                  <h2 className="font-semibold">What Aura Knows</h2>
                </div>
                <button 
                  onClick={() => setShowMemoryPreview(false)}
                  className="p-1.5 rounded-lg hover:bg-[var(--muted)] transition-colors"
                >
                  <XIcon size={16} />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 scrollbar-thin">
                {recentMemories.length === 0 ? (
                  <div className="text-center py-8">
                    <p className="text-3xl mb-3">🧠</p>
                    <p className="text-sm text-[var(--muted-foreground)]">No memories yet</p>
                    <p className="text-xs text-[var(--muted-foreground)] mt-1">Tell Aura about yourself in chat!</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {recentMemories.map((memory: any) => (
                      <div 
                        key={memory.id}
                        className="p-3 rounded-xl bg-[var(--muted)]/30 border border-[var(--border)]/50"
                      >
                        <p className="text-sm leading-relaxed line-clamp-3">
                          {memory.content.replace(/^\[RULE\]\s*/, '')}
                        </p>
                        {memory.category && (
                          <Badge variant="info" className="mt-2">{memory.category}</Badge>
                        )}
                      </div>
                    ))}
                    <Link 
                      href="/memory"
                      className="block text-center text-sm text-violet-500 hover:text-violet-400 py-2 transition-colors"
                    >
                      View all memories →
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

// ─── Sub Components ────────────────────────────────────

interface MessageBubbleProps {
  message: Message;
  isLatest: boolean;
  isEditing: boolean;
  editContent: string;
  onEditChange: (value: string) => void;
  onEditSave: () => void;
  onEditCancel: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onRegenerate: () => void;
  onFeedback: (feedback: 'positive' | 'negative') => void;
  onPin: () => void;
  onShare: () => void;
  onSpeak: () => void;
  contextMenuOpen: boolean;
  onContextMenuToggle: () => void;
  searchQuery?: string;
}

function MessageBubble({ 
  message, isLatest, isEditing, editContent, onEditChange, onEditSave, onEditCancel,
  onCopy, onDelete, onEdit, onRegenerate, onFeedback, onPin, onShare, onSpeak,
  contextMenuOpen, onContextMenuToggle, searchQuery
}: MessageBubbleProps) {
  const { text: withoutDrafts, draftIds } = message.role === 'assistant'
    ? parseDraftMarkers(message.content)
    : { text: message.content, draftIds: [] as string[] };
  const { text, approvalIds } = message.role === 'assistant'
    ? parseApprovalMarkers(withoutDrafts)
    : { text: withoutDrafts, approvalIds: [] as string[] };

  const timeDisplay = message.createdAt ? formatMessageTime(message.createdAt) : null;

  // Highlight search matches
  const highlightText = (content: string) => {
    if (!searchQuery?.trim()) return content;
    const regex = new RegExp(`(${searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = content.split(regex);
    return parts.map((part, i) => 
      regex.test(part) ? <mark key={i} className="bg-yellow-500/30 text-inherit rounded px-0.5">{part}</mark> : part
    );
  };

  if (message.role === 'user') {
    return (
      <div className={`flex justify-end group ${isLatest ? 'message-enter' : ''}`}>
        <div className="max-w-[85%] md:max-w-[70%]">
          {isEditing ? (
            <div className="space-y-2">
              <input
                type="text"
                value={editContent}
                onChange={(e) => onEditChange(e.target.value)}
                className="w-full rounded-xl border border-violet-500/50 bg-[var(--muted)] px-4 py-3 text-sm outline-none"
                autoFocus
                onKeyDown={(e) => { if (e.key === 'Enter') onEditSave(); if (e.key === 'Escape') onEditCancel(); }}
              />
              <div className="flex gap-2 justify-end">
                <button onClick={onEditCancel} className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)]">Cancel</button>
                <button onClick={onEditSave} className="text-xs text-violet-500 font-medium">Save</button>
              </div>
            </div>
          ) : (
            <>
              {/* Attachments */}
              {message.attachments && message.attachments.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2 justify-end">
                  {message.attachments.map(att => (
                    <FilePreview key={att.id} file={att} />
                  ))}
                </div>
              )}
              <div className="relative">
                <div className="
                  rounded-2xl rounded-tr-md px-4 py-3
                  bg-gradient-to-r from-violet-600 to-purple-600
                  text-white text-[14px] leading-relaxed
                  shadow-lg shadow-violet-500/20
                ">
                  <p className="whitespace-pre-wrap break-words">{highlightText(text)}</p>
                </div>
                
                {/* Actions */}
                <div className="absolute -left-8 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Dropdown
                    trigger={
                      <button className="p-1.5 rounded-lg hover:bg-[var(--muted)] transition-colors">
                        <MoreHorizontalIcon size={14} />
                      </button>
                    }
                    open={contextMenuOpen}
                    onOpenChange={onContextMenuToggle}
                    align="left"
                  >
                    <DropdownItem icon={<EditIcon size={14} />} onClick={onEdit}>Edit</DropdownItem>
                    <DropdownItem icon={<CopyIcon size={14} />} onClick={onCopy}>Copy</DropdownItem>
                    <DropdownItem icon={<PinIcon size={14} />} onClick={onPin}>{message.pinned ? 'Unpin' : 'Pin'}</DropdownItem>
                    <DropdownDivider />
                    <DropdownItem icon={<TrashIcon size={14} />} variant="danger" onClick={onDelete}>Delete</DropdownItem>
                  </Dropdown>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 mt-1 mr-1">
                {message.edited && <span className="text-[9px] text-[var(--muted-foreground)]">(edited)</span>}
                {message.pinned && <PinIcon size={10} className="text-violet-400" />}
                {timeDisplay && <span className="text-[10px] text-[var(--muted-foreground)]">{timeDisplay}</span>}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`flex gap-3 group ${isLatest ? 'message-enter' : ''}`}>
      <div className="shrink-0 mt-1">
        <AuraLogoSmall size={28} />
      </div>
      <div className="flex-1 min-w-0 max-w-[85%] md:max-w-[70%]">
        {text && (
          <div className="relative">
            <div className="rounded-2xl rounded-tl-md bg-[var(--muted)]/50 px-4 py-3 text-[14px] leading-relaxed">
              {searchQuery?.trim()
                ? <p className="whitespace-pre-wrap break-words">{highlightText(text)}</p>
                : <Markdown text={text} />}
            </div>
          </div>
        )}
        {draftIds.map(id => <DraftCard key={id} id={id} />)}
        {approvalIds.map(id => <ApprovalCard key={id} id={id} />)}
        
        {/* Message Actions */}
        <div className="flex items-center gap-1 mt-1.5 ml-1">
          {/* Feedback */}
          <button 
            onClick={() => onFeedback('positive')}
            aria-label="Good reply"
            className={`p-1.5 rounded-lg transition-colors ${message.feedback === 'positive' ? 'text-emerald-500 bg-emerald-500/10' : 'text-[var(--muted-foreground)] hover:text-emerald-500 hover:bg-[var(--muted)]'}`}
          >
            <ThumbsUpIcon size={12} />
          </button>
          <button 
            onClick={() => onFeedback('negative')}
            aria-label="Bad reply"
            className={`p-1.5 rounded-lg transition-colors ${message.feedback === 'negative' ? 'text-red-500 bg-red-500/10' : 'text-[var(--muted-foreground)] hover:text-red-500 hover:bg-[var(--muted)]'}`}
          >
            <ThumbsDownIcon size={12} />
          </button>
          
          <div className="w-px h-3 bg-[var(--border)] mx-1" />
          
          {/* Quick actions - always visible on assistant messages */}
          <button onClick={onCopy} aria-label="Copy reply" className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors">
            <CopyIcon size={12} />
          </button>
          <button onClick={onRegenerate} aria-label="Try again" className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors">
            <RefreshIcon size={12} />
          </button>
          <button onClick={onSpeak} aria-label="Read aloud" className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors">
            <ForwardIcon size={12} />
          </button>
          
          {/* More menu */}
          <Dropdown
            trigger={
              <button className="p-1.5 rounded-lg text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--muted)] transition-colors">
                <MoreHorizontalIcon size={12} />
              </button>
            }
            open={contextMenuOpen}
            onOpenChange={onContextMenuToggle}
            align="left"
          >
            <DropdownItem icon={<PinIcon size={14} />} onClick={onPin}>{message.pinned ? 'Unpin' : 'Pin'}</DropdownItem>
            <DropdownItem icon={<ShareIcon size={14} />} onClick={onShare}>Share</DropdownItem>
            <DropdownDivider />
            <DropdownItem icon={<TrashIcon size={14} />} variant="danger" onClick={onDelete}>Delete</DropdownItem>
          </Dropdown>
          
          <div className="flex-1" />
          
          {message.pinned && <PinIcon size={10} className="text-violet-400 mr-1" />}
          {timeDisplay && <span className="text-[10px] text-[var(--muted-foreground)]">{timeDisplay}</span>}
        </div>
      </div>
    </div>
  );
}

/** Shown while Aura works on a reply: what it's doing and for how long, so a long think doesn't look stuck */
function ThinkingIndicator({ status }: { status?: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  const label = status || `${seconds < 4 ? 'Thinking' : seconds < 12 ? 'Reasoning it through' : 'Working on it'}…`;
  return (
    <div className="flex items-center gap-2.5 text-[13px] text-[var(--muted-foreground)]">
      <TypingIndicator />
      <span>{label}</span>
      {seconds >= 2 && <span className="tabular-nums text-[11px] opacity-70">{seconds}s</span>}
    </div>
  );
}

const HANDS_FREE_LABEL: Record<Exclude<HandsFreePhase, 'off'>, string> = {
  listening: "Listening… just talk, and pause when you're done",
  thinking: 'Thinking…',
  speaking: 'Speaking…',
};

function HandsFreeBar({ phase, onStop }: { phase: Exclude<HandsFreePhase, 'off'>; onStop: () => void }) {
  return (
    <div role="status" className="flex items-center justify-between gap-3 mb-3 px-3 py-2 rounded-xl border border-violet-500/30 bg-violet-500/10">
      <span className="flex items-center gap-2 text-xs">
        <span className={`w-2 h-2 rounded-full bg-violet-500 ${phase === 'thinking' ? 'animate-pulse' : 'voice-pulse'}`} />
        {HANDS_FREE_LABEL[phase]}
      </span>
      <Button onClick={onStop} variant="secondary" size="sm">End</Button>
    </div>
  );
}

/**
 * Voice-first mode's main control: big, always in the same place, and its name says what pressing it
 * does now (talk, interrupt, or stop listening).
 */
function TalkButton({ phase, speaking, onTalk, onInterrupt, onEnd }: {
  phase: HandsFreePhase;
  speaking: boolean;
  onTalk: () => void;
  onInterrupt: () => void;
  onEnd: () => void;
}) {
  const talking = phase !== 'off';
  const [label, hint, action] =
    phase === 'speaking' || (!talking && speaking) ? ['Aura is speaking. Press to interrupt', 'Press to interrupt', onInterrupt]
    : phase === 'listening' ? ['Listening. Press to stop talking to Aura', "Listening… pause when you're done", onEnd]
    : phase === 'thinking' ? ['Aura is thinking. Press to stop talking to Aura', 'Thinking…', onEnd]
    : ['Talk to Aura', 'Press to talk · Alt+T', onTalk];
  return (
    <button
      onClick={action}
      aria-label={label}
      aria-keyshortcuts="Alt+T"
      className={`w-full mb-3 rounded-2xl py-5 px-4 flex items-center justify-center gap-3 text-lg font-semibold transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-violet-400/60
        ${talking || speaking ? 'bg-violet-600 text-white' : 'bg-gradient-to-r from-violet-600 to-purple-600 text-white shadow-lg shadow-violet-500/25'}`}
    >
      <span aria-hidden className={`w-3 h-3 rounded-full bg-white ${phase === 'listening' ? 'voice-pulse' : phase === 'thinking' ? 'animate-pulse' : ''}`} />
      <span aria-hidden>{hint}</span>
    </button>
  );
}

function NavLink({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link 
      href={href} 
      className="
        flex items-center gap-2.5 px-3 py-2.5 rounded-xl
        text-sm text-[var(--muted-foreground)]
        hover:text-[var(--foreground)] hover:bg-[var(--muted)]/50
        transition-all duration-200
      "
    >
      {icon}
      {label}
    </Link>
  );
}

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'now';
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  return `${Math.floor(hr / 24)}d`;
}

// ─── Date/Time Helpers ────────────────────────────────────

function formatMessageTime(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleTimeString('en-US', { 
    hour: 'numeric', 
    minute: '2-digit',
    hour12: true 
  });
}

function formatDateSeparator(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const messageDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  if (messageDate.getTime() === today.getTime()) {
    return 'Today';
  }
  if (messageDate.getTime() === yesterday.getTime()) {
    return 'Yesterday';
  }
  
  const weekAgo = new Date(today);
  weekAgo.setDate(weekAgo.getDate() - 7);
  if (messageDate > weekAgo) {
    return date.toLocaleDateString('en-US', { weekday: 'long' });
  }
  
  return date.toLocaleDateString('en-US', { 
    month: 'short', 
    day: 'numeric',
    year: messageDate.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
  });
}

function getDateKey(dateStr: string): string {
  const date = new Date(dateStr);
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function shouldShowDateSeparator(messages: Message[], currentIndex: number): boolean {
  const currentMsg = messages[currentIndex];
  if (!currentMsg.createdAt) return false;
  
  if (currentIndex === 0) return true;
  
  const prevMsg = messages[currentIndex - 1];
  if (!prevMsg.createdAt) return true;
  
  return getDateKey(currentMsg.createdAt) !== getDateKey(prevMsg.createdAt);
}

function DateSeparator({ date }: { date: string }) {
  return (
    <div className="flex items-center justify-center my-4">
      <div className="flex items-center gap-3 px-4 py-1.5 rounded-full bg-[var(--muted)]/50 border border-[var(--border)]/50">
        <span className="text-[11px] font-medium text-[var(--muted-foreground)]">
          {formatDateSeparator(date)}
        </span>
      </div>
    </div>
  );
}
