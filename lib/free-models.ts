/**
 * The free models Aura may use in the background: only those this app has its own key for. The
 * `free` chain also ends in public keyless models while developing, where strangers may read what's
 * sent, so work that reads email and chats names its models instead. Used by kernova.config.ts.
 */

import { FREE_MODELS, FREE_PROVIDERS } from '@kernova/core';
import { FREE_KEYS, hasKey, type Env, type ModelChoice } from './model';

/** Best first, one provider after another, so one that's out of free use doesn't hold up the rest */
export function keyedFreeModels(env: Env = process.env): ModelChoice[] {
  const byProvider = new Map<string, ModelChoice[]>();
  for (const m of [...FREE_MODELS].sort((a, b) => a.qualityRank - b.qualityRank)) {
    const info = FREE_PROVIDERS[m.provider];
    if (m.tier === 'keyless' || !m.tools || !info.env.some(name => FREE_KEYS.includes(name))) continue;
    if (!info.env.every(name => hasKey(env, name))) continue;
    byProvider.set(m.provider, [...(byProvider.get(m.provider) ?? []), { provider: m.provider, model: m.model }]);
  }
  const lists = [...byProvider.values()];
  return Array.from({ length: Math.max(0, ...lists.map(l => l.length)) }, (_, i) => lists.flatMap(l => l[i] ?? [])).flat();
}
