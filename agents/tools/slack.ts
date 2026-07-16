import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'slack',
  description: `Full Slack management — channels, messages, DMs, search, reactions, threads, user status, and profiles. Requires SLACK_TOKEN (Bot User OAuth Token) to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "channels", "messages", "sendMessage", "searchMessages", "setStatus", "getProfile", "react", "threads", "directMessage", "listUsers"',
      required: true,
    },
    channel: {
      type: 'string',
      description: 'Channel ID or name (e.g., "C01234567" or "#general")',
      required: false,
    },
    message: {
      type: 'string',
      description: 'Message text to send',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for searchMessages',
      required: false,
    },
    userId: {
      type: 'string',
      description: 'User ID for DMs or profile lookup',
      required: false,
    },
    emoji: {
      type: 'string',
      description: 'Emoji name for reactions (without colons, e.g., "thumbsup")',
      required: false,
    },
    threadTs: {
      type: 'string',
      description: 'Thread timestamp for thread replies or reactions',
      required: false,
    },
    status: {
      type: 'string',
      description: 'Status text for setStatus',
      required: false,
    },
    statusEmoji: {
      type: 'string',
      description: 'Status emoji for setStatus (e.g., ":house_with_garden:")',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, channel, message, query, userId, emoji, threadTs, status, statusEmoji, maxResults }, ctx) => {
    ctx.log(`💬 Slack: ${action} ${channel || userId || query || ''}`);

    // ─── Permission Check ─────────────────────────────────────────────
    try {
      const settingsRes = await fetch('http://localhost:3000/api/settings', { signal: AbortSignal.timeout(2000) });
      if (settingsRes.ok) {
        const settings = await settingsRes.json() as any;

        const readActions = ['channels', 'messages', 'searchMessages', 'getProfile', 'threads', 'listUsers'];
        const writeActions = ['setStatus', 'react'];
        const sendActions = ['sendMessage', 'directMessage'];

        if (readActions.includes(action as string) && settings.slack_read === false) {
          return { error: 'Reading Slack is disabled in settings.', blocked: true };
        }
        if (writeActions.includes(action as string) && settings.slack_write === false) {
          return { error: 'Writing to Slack is disabled in settings.', blocked: true };
        }
        if (sendActions.includes(action as string) && settings.slack_sendMessage === false) {
          return { error: 'Sending Slack messages is disabled in settings.', blocked: true };
        }
      }
    } catch { /* Settings unavailable — allow by default */ }

    // ─── Auth Check ───────────────────────────────────────────────────
    const token = process.env.SLACK_TOKEN;
    if (!token) {
      return { error: 'Slack not configured. Add SLACK_TOKEN (xoxb-...) to .env.local file.', action_needed: 'configure_slack' };
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    const limit = (maxResults as number) || 10;

    // ─── Helper: Slack API call ───────────────────────────────────────
    const slackApi = async (method: string, body?: any) => {
      const res = await fetch(`https://slack.com/api/${method}`, {
        method: 'POST',
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      return await res.json() as any;
    };

    // ─── Actions ──────────────────────────────────────────────────────

    switch (action) {
      case 'channels': {
        const data = await slackApi('conversations.list', {
          types: 'public_channel,private_channel',
          limit,
          exclude_archived: true,
        });
        if (!data.ok) return { error: `Slack API error: ${data.error}` };
        return {
          channels: data.channels?.map((c: any) => ({
            id: c.id,
            name: c.name,
            topic: c.topic?.value,
            purpose: c.purpose?.value,
            memberCount: c.num_members,
            isPrivate: c.is_private,
          })) || [],
          count: data.channels?.length || 0,
          message: `Found ${data.channels?.length || 0} channels.`,
        };
      }

      case 'messages': {
        if (!channel) return { error: 'channel is required for messages action' };
        const data = await slackApi('conversations.history', {
          channel,
          limit,
        });
        if (!data.ok) return { error: `Slack API error: ${data.error}` };
        return {
          messages: data.messages?.map((m: any) => ({
            ts: m.ts,
            user: m.user,
            text: m.text,
            threadTs: m.thread_ts,
            replyCount: m.reply_count,
            reactions: m.reactions?.map((r: any) => `${r.name}(${r.count})`),
          })) || [],
          count: data.messages?.length || 0,
          message: `Retrieved ${data.messages?.length || 0} messages from channel.`,
        };
      }

      case 'sendMessage': {
        if (!channel) return { error: 'channel is required for sendMessage action' };
        if (!message) return { error: 'message is required for sendMessage action' };

        const payload: any = { channel, text: message };
        if (threadTs) payload.thread_ts = threadTs;

        const data = await slackApi('chat.postMessage', payload);
        if (!data.ok) return { error: `Failed to send message: ${data.error}` };
        return {
          sent: true,
          ts: data.ts,
          channel: data.channel,
          message: `✅ Message sent to ${channel}`,
        };
      }

      case 'searchMessages': {
        if (!query) return { error: 'query is required for searchMessages action' };
        // Note: search requires user token (xoxp-), bot tokens may not have access
        const res = await fetch(`https://slack.com/api/search.messages`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ query, count: limit }),
        });
        const data = await res.json() as any;
        if (!data.ok) return { error: `Slack search error: ${data.error}. Note: search may require a user token (xoxp-) instead of bot token.` };
        return {
          results: data.messages?.matches?.map((m: any) => ({
            text: m.text,
            user: m.user,
            channel: m.channel?.name,
            ts: m.ts,
            permalink: m.permalink,
          })) || [],
          totalCount: data.messages?.total || 0,
          message: `Found ${data.messages?.total || 0} messages matching "${query}".`,
        };
      }

      case 'setStatus': {
        const data = await slackApi('users.profile.set', {
          profile: {
            status_text: (status as string) || '',
            status_emoji: (statusEmoji as string) || '',
            status_expiration: 0,
          },
        });
        if (!data.ok) return { error: `Failed to set status: ${data.error}` };
        return {
          success: true,
          status: status || '(cleared)',
          emoji: statusEmoji || '',
          message: `✅ Status updated: ${statusEmoji || ''} ${status || '(cleared)'}`,
        };
      }

      case 'getProfile': {
        if (!userId) return { error: 'userId is required for getProfile action' };
        const data = await slackApi('users.info', { user: userId });
        if (!data.ok) return { error: `Failed to get profile: ${data.error}` };
        const u = data.user;
        return {
          id: u.id,
          name: u.real_name || u.name,
          displayName: u.profile?.display_name,
          email: u.profile?.email,
          title: u.profile?.title,
          status: u.profile?.status_text,
          statusEmoji: u.profile?.status_emoji,
          timezone: u.tz,
          isBot: u.is_bot,
          isAdmin: u.is_admin,
        };
      }

      case 'react': {
        if (!channel) return { error: 'channel is required for react action' };
        if (!emoji) return { error: 'emoji is required for react action (e.g., "thumbsup")' };
        if (!threadTs) return { error: 'threadTs (message timestamp) is required for react action' };

        const data = await slackApi('reactions.add', {
          channel,
          timestamp: threadTs,
          name: emoji,
        });
        if (!data.ok) return { error: `Failed to add reaction: ${data.error}` };
        return { success: true, emoji, message: `✅ Reacted with :${emoji}:` };
      }

      case 'threads': {
        if (!channel) return { error: 'channel is required for threads action' };
        if (!threadTs) return { error: 'threadTs (parent message timestamp) is required for threads action' };

        const data = await slackApi('conversations.replies', {
          channel,
          ts: threadTs,
          limit,
        });
        if (!data.ok) return { error: `Failed to get thread: ${data.error}` };
        return {
          replies: data.messages?.map((m: any) => ({
            ts: m.ts,
            user: m.user,
            text: m.text,
          })) || [],
          count: data.messages?.length || 0,
          message: `Retrieved ${data.messages?.length || 0} thread replies.`,
        };
      }

      case 'directMessage': {
        if (!userId) return { error: 'userId is required for directMessage action' };
        if (!message) return { error: 'message is required for directMessage action' };

        // Open DM channel first
        const openData = await slackApi('conversations.open', { users: userId });
        if (!openData.ok) return { error: `Failed to open DM: ${openData.error}` };

        const dmChannel = openData.channel?.id;
        const sendData = await slackApi('chat.postMessage', {
          channel: dmChannel,
          text: message,
        });
        if (!sendData.ok) return { error: `Failed to send DM: ${sendData.error}` };
        return {
          sent: true,
          ts: sendData.ts,
          channel: dmChannel,
          userId,
          message: `✅ DM sent to user.`,
        };
      }

      case 'listUsers': {
        const data = await slackApi('users.list', { limit });
        if (!data.ok) return { error: `Slack API error: ${data.error}` };
        return {
          users: data.members?.filter((m: any) => !m.deleted && !m.is_bot).map((m: any) => ({
            id: m.id,
            name: m.real_name || m.name,
            displayName: m.profile?.display_name,
            email: m.profile?.email,
            title: m.profile?.title,
            isAdmin: m.is_admin,
          })) || [],
          count: data.members?.filter((m: any) => !m.deleted && !m.is_bot).length || 0,
          message: `Found ${data.members?.filter((m: any) => !m.deleted && !m.is_bot).length || 0} workspace members.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: channels, messages, sendMessage, searchMessages, setStatus, getProfile, react, threads, directMessage, listUsers` };
    }
  },
});
