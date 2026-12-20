/**
 * Aura's agent loop: think, use tools, look at the results, repeat, then answer, streaming every
 * word as it's written. Chat and autonomous runs (check-ins, briefings, background tasks) share it.
 *
 * Replaces Kernova's chat path for Aura, where history was pasted into the message as text, every
 * request carried the whole 470-line prompt and ~55 tools, the date was the server's, and answers
 * that used tools arrived all at once at the end.
 */

import { createSessions, type Effort, type ModelSession, type Turn } from './model';
import { AUTONOMOUS_NOTE, LOAD_SKILL, PERSONA, VOICE_NOTE, loadSkill, loadSkillSpec, skillCatalog } from './persona';
import { getSettings } from '../settings';
import { buildProfile } from './profile';
import {
  LOAD_TOOLS, TOOL_GROUPS, loadToolsSpec, runTool, specsFor, statusFor, toolsForAutonomous, toolsForChat,
  type ToolSpec,
} from './tools';
import { auraReasoning } from '../model';

export interface RunOptions {
  mode: 'chat' | 'autonomous';
  /** The user's message (chat), or what to do (autonomous) */
  input: string;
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
  provider: string;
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
  const baseTools = autonomous ? toolsForAutonomous(options.extraTools) : toolsForChat(topic);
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
  const sessions = createSessions({
    system,
    turns: [...history, { role: 'user', content: options.input }],
    effort: reasoning?.effort as Effort | undefined,
  });
  if (sessions.length === 0) throw new Error('No AI model is set up: add OPENAI_API_KEY (or FREELLMAPI_API_KEY) to .env.local');

  let sessionIndex = 0;
  let session: ModelSession = sessions[0];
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
    if (!autonomous && loaded.size < Object.keys(TOOL_GROUPS).length) specs.push(loadToolsSpec(loaded));
    specs.push(loadSkillSpec);

    let result;
    try {
      result = await session.step(specs, emit, options.signal);
    } catch (err) {
      // Nothing said yet: try the next model (OpenAI down or out of quota → free models)
      if (steps === 0 && !text && sessionIndex + 1 < sessions.length && !options.signal?.aborted) {
        console.error(`[aura] ${session.provider} failed, trying ${sessions[sessionIndex + 1].provider}:`, (err as Error).message);
        session = sessions[++sessionIndex];
        steps--;
        continue;
      }
      throw err;
    }
    if (result.calls.length === 0) break;
    if (text) needsBreak = true;

    const outputs: Array<{ call: typeof result.calls[number]; output: string }> = [];
    for (const call of result.calls) {
      if (options.signal?.aborted) throw new Error('Stopped');
      if (call.name === LOAD_TOOLS) {
        const wanted = (Array.isArray(call.args.groups) ? call.args.groups : [call.args.groups]).map(String).filter(g => TOOL_GROUPS[g]);
        wanted.forEach(g => loaded.add(g));
        toolNames = [...new Set([...toolNames, ...(autonomous ? toolsForAutonomous(wanted.flatMap(g => TOOL_GROUPS[g].tools)) : toolsForChat(topic, loaded))])];
        options.onStatus?.(statusFor(call.name, call.args));
        outputs.push({ call, output: wanted.length ? `Loaded: ${wanted.join(', ')}. Their tools are available now.` : 'No such group.' });
        continue;
      }
      if (call.name === LOAD_SKILL) {
        outputs.push({ call, output: loadSkill(call.args.name) });
        continue;
      }
      if (call.argumentsError) {
        outputs.push({ call, output: JSON.stringify({ error: call.argumentsError }) });
        continue;
      }
      if (!toolNames.includes(call.name)) {
        outputs.push({ call, output: JSON.stringify({ error: `${call.name} isn't available in this conversation. Use load-tools if you need it.` }) });
        continue;
      }
      options.onStatus?.(statusFor(call.name, call.args));
      const output = stringify(await runTool(call.name, call.args, { autonomous, trigger: options.trigger }));
      used.push({ name: call.name, args: call.args, output: output.slice(0, 1500) });
      outputs.push({ call, output });
    }
    session.addToolResults(outputs);
  }

  // Out of steps while still using tools: ask for an answer with what it has
  if (steps >= maxSteps) {
    const result = await session.step([], emit, options.signal).catch(() => null);
    if (!result?.text && !text) emit("I did part of this but ran out of steps. Tell me to keep going and I'll pick up where I left off.");
  }

  return { text, tools: used, steps, provider: session.provider };
}
