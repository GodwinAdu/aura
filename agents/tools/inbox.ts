import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getSettings, localParts } from '../../lib/settings';
import { getValidGoogleToken, loadGoogleTokens } from '../../lib/google';
import { getEmailMeta, gmailHeaders, nameOf } from '../../lib/gmail';
import { listMessageIds, mapLimit, unreadCounts } from '../../lib/inbox';
import { getCatchUp, rankItems, SCOPES, startCatchUp, stopCatchUp, type CatchUp, type CatchUpScope } from '../../lib/inbox-catchup';

const BULK_CATEGORIES = ['promotions', 'social', 'updates', 'forums'] as const;

/** Who sends the most unread email in a category, from a sample of the newest */
async function topSenders(accessToken: string, category: string, sample = 60): Promise<Array<{ sender: string; count: number }>> {
  const page = await listMessageIds(accessToken, `in:inbox is:unread category:${category}`, undefined, sample);
  if (!page) return [];
  const metas = await mapLimit(page.ids, 10, id => getEmailMeta(id, accessToken));
  const counts = new Map<string, number>();
  for (const m of metas) {
    if (!m) continue;
    const sender = nameOf(m.from) || m.from;
    counts.set(sender, (counts.get(sender) ?? 0) + 1);
  }
  return [...counts.entries()].sort(([, a], [, b]) => b - a).slice(0, 5).map(([sender, count]) => ({ sender, count }));
}

const progress = (state: CatchUp) => ({
  status: state.status,
  scope: state.scopeLabel,
  read: state.processed,
  of: state.total,
  minutesLeft: state.status === 'running' ? Math.ceil(state.pending.length / 40) : 0,
  found: { needReply: state.counts.reply, needAction: state.counts.action, worthKnowing: state.counts.fyi, noise: state.counts.ignore },
  ...(state.lastError && { lastProblem: state.lastError }),
});

export default defineTool({
  name: 'inbox',
  description: 'The user\'s whole inbox, beyond the newest email: an overview of how much is unread (Primary, Updates, Promotions, Social) and who sends it; a background catch-up that reads their unread Primary email and finds what needs a reply or action (it messages them when done); its progress and results; and marking bulk mail (promotions, social, a sender) as read. Use when they ask to go through, catch up on, sort, or clean up their email or unread messages.',
  parameters: {
    action: { type: 'string', description: 'overview, catchUp (start reading the backlog), status, results, stop, or markRead', required: true, enum: ['overview', 'catchUp', 'status', 'results', 'stop', 'markRead'] },
    scope: { type: 'string', description: 'For catchUp: how far back: week, month, 3months (default), year, or all', required: false, enum: ['week', 'month', '3months', 'year', 'all'] },
    verdict: { type: 'string', description: 'For results: reply, action, fyi, or all (default: reply and action)', required: false, enum: ['reply', 'action', 'fyi', 'all'] },
    offset: { type: 'number', description: 'For results: skip this many (to page through)', required: false },
    category: { type: 'string', description: 'For markRead: promotions, social, updates, or forums', required: false, enum: ['promotions', 'social', 'updates', 'forums'] },
    sender: { type: 'string', description: 'For markRead: an email address or name; marks that sender\'s unread email as read', required: false },
    confirm: { type: 'boolean', description: 'For markRead: true only after the user agreed to the count you showed them', required: false },
  },
  execute: async ({ action, scope, verdict, offset, category, sender, confirm }, ctx) => {
    // Reading needs "Read inbox"; marking read needs "Archive & organize"
    const permission = await checkPermission('gmail', action === 'markRead' ? 'batchRead' : 'search', ctx);
    if (!permission.allowed) return permission;

    if (action === 'status' || action === 'results' || action === 'stop') {
      const state = action === 'stop' ? await stopCatchUp() : await getCatchUp();
      if (!state) return { message: 'No inbox catch-up has been started. Use action "catchUp".' };
      if (action !== 'results') return progress(state);
      const zone = String((await getSettings()).timezone || 'UTC');
      const wanted = verdict === 'all' ? null : verdict ? [verdict] : ['reply', 'action'];
      const items = rankItems(state.items.filter(i => !wanted || wanted.includes(i.verdict)));
      const start = Math.max(0, Number(offset) || 0);
      return {
        ...progress(state),
        showing: `${Math.min(start + 1, items.length)}-${Math.min(start + 20, items.length)} of ${items.length}`,
        emails: items.slice(start, start + 20).map(i => ({
          messageId: i.id,
          from: i.from,
          subject: i.subject,
          date: Number.isNaN(Date.parse(i.date)) ? i.date : localParts(zone, new Date(i.date)).date,
          verdict: i.verdict,
          summary: i.summary,
          ...(i.deadline && { deadline: i.deadline }),
        })),
      };
    }

    const tokens = await loadGoogleTokens();
    if (!tokens) return { error: 'Google not connected. Ask the user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) return { error: 'Google needs to be reconnected in Settings.' };

    switch (action) {
      case 'overview': {
        const counts = await unreadCounts(accessToken);
        if (!counts) return { error: 'Gmail could not be read right now.' };
        const senders = Object.fromEntries(await Promise.all(
          (['promotions', 'updates', 'social'] as const).filter(c => counts[c] > 0).map(async c => [c, await topSenders(accessToken, c)] as const),
        ));
        const state = await getCatchUp();
        return {
          unread: counts,
          topSendersOfBulkMail: senders,
          ...(state && { catchUp: progress(state) }),
          tip: 'Primary is where personal email lands; offer a catch-up for it. Promotions, Updates, and Social are mostly automated: offer to mark them read (markRead) if the user wants a clean inbox.',
        };
      }

      case 'catchUp': {
        const current = await getCatchUp();
        if (current?.status === 'running') return { alreadyRunning: true, ...progress(current) };
        const wanted = String(scope ?? '');
        const chosen = (wanted in SCOPES ? wanted : '3months') as CatchUpScope;
        const started = await startCatchUp(chosen, accessToken);
        if ('error' in started) return started;
        ctx.log(`📥 Inbox catch-up: ${started.total} unread emails from ${started.scopeLabel}`);
        return started.total === 0
          ? { started: false, message: `No unread email in Primary from ${started.scopeLabel}.` }
          : {
            started: true,
            emails: started.total,
            scope: started.scopeLabel,
            minutes: Math.ceil(started.total / 40),
            message: `Reading ${started.total} unread emails from ${started.scopeLabel} in the background (about ${Math.ceil(started.total / 40)} min, while Aura is running). I'll message you with what needs you. Nothing will be marked read.`,
          };
      }

      case 'markRead': {
        if (!category && !sender) return { error: `Which mail? Give a category (${BULK_CATEGORIES.join(', ')}) or a sender.` };
        const query = category
          ? `in:inbox is:unread category:${category}`
          : `in:inbox is:unread from:(${String(sender).replace(/[()"]/g, '')})`;
        const ids: string[] = [];
        let pageToken: string | undefined;
        do {
          const page = await listMessageIds(accessToken, query, pageToken, 500);
          if (!page) return { error: 'Gmail could not be searched right now.' };
          ids.push(...page.ids);
          pageToken = page.nextPageToken;
        } while (pageToken && ids.length < 20_000);
        const what = category ? `${category} email` : `email from ${sender}`;
        if (ids.length === 0) return { markedRead: 0, message: `No unread ${what}.` };
        if (confirm !== true) {
          return { needsConfirmation: true, count: ids.length, message: `This would mark ${ids.length.toLocaleString('en-US')} unread ${what} as read (they stay in the inbox). Ask the user to confirm, then call again with confirm: true.` };
        }
        for (let i = 0; i < ids.length; i += 1000) {
          const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/batchModify', {
            method: 'POST',
            headers: gmailHeaders(accessToken),
            body: JSON.stringify({ ids: ids.slice(i, i + 1000), removeLabelIds: ['UNREAD'] }),
          });
          if (!res.ok) return { markedRead: i, error: `Gmail stopped after ${i} emails (${res.status}).` };
        }
        ctx.log(`✅ Marked ${ids.length} ${what} as read`);
        return { markedRead: ids.length, message: `Marked ${ids.length.toLocaleString('en-US')} unread ${what} as read.` };
      }

      default:
        return { error: 'Unknown action. Use overview, catchUp, status, results, stop, or markRead.' };
    }
  },
});
