/**
 * Aura's agent loop: think, use tools, look at the results, repeat, then answer, streaming every
 * word as it's written. Chat and autonomous runs (check-ins, briefings, background tasks) share it.
 *
 * It runs inside Kernova: agents/assistant.agent.ts and agents/autopilot.agent.ts give it their
 * context, and each step is a Kernova model call. What stays Aura's own is what makes it Aura: a
 * small set of tools picked for each message, more loaded on request, and who the user is.
 */

import type { ModelMessage, ToolSpec } from '@kernova/framework';
import type { Engine, Turn } from './model';
import { AUTONOMOUS_NOTE, LOAD_SKILL, PERSONA, VOICE_NOTE, loadSkill, loadSkillSpec, skillCatalog } from './persona';
import { getSettings } from '../settings';
import { buildProfile } from './profile';
import {
  LOAD_TOOLS, TOOL_GROUPS, loadToolsSpec, runTool, specsFor, statusFor, toolsForAutonomous, toolsForChat,
} from './tools';
import { auraReasoning, modelProvider } from '../model';

export interface RunOptions {
  mode: 'chat' | 'autonomous';
  /** The user's message (chat), or what to do (autonomous) */
  input: string;
  /** Kernova's model and built-in tools (an agent's context) */
  engine: Engine;
  /** Earlier turns of the conversation, oldest first */
  history?: Turn[];
  /** For autonomous runs: the trigger or task name (permissions and switched-off features use it) */
  trigger?: string;
  /** For autonomous runs: tools beyond the usual set */
  extraTools?: string[];
  onText?: (piece: string) => void;
  /** A short line for the user while tools run ("Checking your calendar…") */
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
  maxSteps?: number;
  /** The reply will be heard (hands-free, a voice note); voice-first mode in Settings also turns this on */
  voice?: boolean;
}

export interface ToolUse {
  name: string;
  args: Record<string, unknown>;
  /** The result, shortened */
  output: string;
}

export interface RunResult {
  text: string;
  tools: ToolUse[];
  steps: number;
}

/** Longest tool result the model reads (big inbox listings are cut) */
const MAX_TOOL_OUTPUT = 12_000;

function stringify(value: unknown): string {
  let text: string;
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value);
  } catch {
    text = String(value);
  }
  text = text ?? '';
  return text.length > MAX_TOOL_OUTPUT ? `${text.slice(0, MAX_TOOL_OUTPUT)}… (cut: ${text.length} characters in all)` : text;
}

/** Every tool a run could ever offer, for the "not connected" note */
const EVERYTHING = [...new Set(Object.values(TOOL_GROUPS).flatMap(g => g.tools))];

export async function runAgent(options: RunOptions): Promise<RunResult> {
  const autonomous = options.mode === 'autonomous';
  const history = options.history ?? [];
  // Words from the message and the last exchange decide which tools and memories come in
  const topic = [options.input, ...history.slice(-2).map(t => t.content.slice(0, 500))].join('\n');

  const loaded = new Set<string>();
  // Free tiers count tokens per minute, so free models start with fewer tools and load the rest
  const lean = modelProvider() !== 'openai';
  const baseTools = autonomous
    ? toolsForAutonomous(options.extraTools, lean ? { job: options.input } : undefined)
    : toolsForChat(topic, [], lean);
  let toolNames = baseTools;

  const [profile, settings] = await Promise.all([buildProfile(topic, EVERYTHING), getSettings()]);
  const heard = options.voice === true || settings.voiceFirst === true;
  const system = [
    PERSONA,
    // Names and descriptions only; the model loads a skill's instructions with load-skill
    skillCatalog(),
    autonomous && AUTONOMOUS_NOTE,
    heard && VOICE_NOTE,
    profile.text,
  ].filter(Boolean).join('\n\n');

  const reasoning = auraReasoning(autonomous ? 'background' : 'chat');
  const messages: ModelMessage[] = [
    { role: 'system', content: system },
    ...history,
    { role: 'user', content: options.input },
  ];
  const step = (tools?: ToolSpec[]) => options.engine.model({ messages, tools, ...(reasoning && { reasoning }), onText: emit });
  const maxSteps = options.maxSteps ?? (autonomous ? 15 : 12);
  const used: ToolUse[] = [];
  let text = '';
  // Text written before a tool call and text after it are separate paragraphs
  let needsBreak = false;
  const emit = (piece: string) => {
    if (!piece) return;
    let out = piece;
    if (needsBreak && text) {
      out = `\n\n${piece.replace(/^\s+/, '')}`;
      needsBreak = false;
    } else if (!text) {
      out = piece.replace(/^\s+/, '');
      if (!out) return;
    }
    text += out;
    options.onText?.(out);
  };

  let steps = 0;
  for (; steps < maxSteps; steps++) {
    const specs: ToolSpec[] = specsFor(toolNames);
    if ((!autonomous || lean) && loaded.size < Object.keys(TOOL_GROUPS).length) specs.push(loadToolsSpec(loaded));
    specs.push(loadSkillSpec);

    if (options.signal?.aborted) throw new Error('Stopped');
    const result = await step(specs);
    const calls = result.toolCalls ?? [];
    if (calls.length === 0) break;
    if (text) needsBreak = true;

    messages.push({ role: 'assistant', content: result.content, toolCalls: calls, ...(result.providerData && { providerData: result.providerData }) });
    const answer = (call: (typeof calls)[number], output: string) => messages.push({ role: 'tool', toolCallId: call.id, content: output });
    for (const call of calls) {
      if (options.signal?.aborted) throw new Error('Stopped');
      const args = call.arguments ?? {};
      if (call.name === LOAD_TOOLS) {
        const wanted = (Array.isArray(args.groups) ? args.groups : [args.groups]).map(String).filter(g => TOOL_GROUPS[g]);
        wanted.forEach(g => loaded.add(g));
        toolNames = [...new Set([...toolNames, ...(autonomous ? toolsForAutonomous(wanted.flatMap(g => TOOL_GROUPS[g].tools), lean ? { job: '' } : undefined) : toolsForChat(topic, loaded, lean))])];
        options.onStatus?.(statusFor(call.name, args));
        answer(call, wanted.length ? `Loaded: ${wanted.join(', ')}. Their tools are available now.` : 'No such group.');
        continue;
      }
      if (call.name === LOAD_SKILL) {
        answer(call, loadSkill(args.name));
        continue;
      }
      if (!toolNames.includes(call.name)) {
        answer(call, JSON.stringify({ error: `${call.name} isn't available in this conversation. Use load-tools if you need it.` }));
        continue;
      }
      options.onStatus?.(statusFor(call.name, args));
      const output = stringify(await runTool(call.name, args, { autonomous, trigger: options.trigger, useTool: options.engine.useTool }));
      used.push({ name: call.name, args, output: output.slice(0, 1500) });
      answer(call, output);
    }
  }

  // Out of steps while still using tools: ask for an answer with what it has
  if (steps >= maxSteps) {
    if (text) needsBreak = true;
    const result = await step().catch(() => null);
    if (!result?.content && !text) emit("I did part of this but ran out of steps. Tell me to keep going and I'll pick up where I left off.");
  }

  return { text, tools: used, steps };
}
