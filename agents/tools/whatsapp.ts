import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'whatsapp',
  description: `WhatsApp Business Cloud API — send messages, templates, media. Read messages (webhook-based), manage contacts and profile. Requires WHATSAPP_TOKEN and WHATSAPP_PHONE_ID to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "sendMessage", "sendTemplate", "getMessages", "getContacts", "getProfile", "sendMedia", "markRead"',
      required: true,
    },
    to: {
      type: 'string',
      description: 'Recipient phone number in international format (e.g., "1234567890" without + or spaces)',
      required: false,
    },
    message: {
      type: 'string',
      description: 'Message text to send',
      required: false,
    },
    templateName: {
      type: 'string',
      description: 'Template name for sendTemplate (e.g., "hello_world")',
      required: false,
    },
    templateParams: {
      type: 'string',
      description: 'JSON string of template parameters array (e.g., \'["John", "Order #123"]\')',
      required: false,
    },
    mediaUrl: {
      type: 'string',
      description: 'Public URL of media to send (image, document, audio, video)',
      required: false,
    },
    mediaType: {
      type: 'string',
      description: 'Media type: "image", "document", "audio", "video", "sticker"',
      required: false,
    },
    messageId: {
      type: 'string',
      description: 'Message ID for markRead action',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, to, message, templateName, templateParams, mediaUrl, mediaType, messageId, maxResults }, ctx) => {
    ctx.log(`📱 WhatsApp: ${action} ${to || messageId || ''}`);

    // ─── Permission Check ─────────────────────────────────────────────
    try {
      const settingsRes = await fetch('http://localhost:3000/api/settings', { signal: AbortSignal.timeout(2000) });
      if (settingsRes.ok) {
        const settings = await settingsRes.json() as any;

        const readActions = ['getMessages', 'getContacts', 'getProfile'];
        const sendActions = ['sendMessage', 'sendTemplate', 'sendMedia', 'markRead'];

        if (readActions.includes(action as string) && settings.whatsapp_read === false) {
          return { error: 'Reading WhatsApp is disabled in settings.', blocked: true };
        }
        if (sendActions.includes(action as string) && settings.whatsapp_send === false) {
          return { error: 'Sending WhatsApp messages is disabled in settings.', blocked: true };
        }
      }
    } catch { /* Settings unavailable — allow by default */ }

    // ─── Auth Check ───────────────────────────────────────────────────
    const token = process.env.WHATSAPP_TOKEN;
    const phoneId = process.env.WHATSAPP_PHONE_ID;
    if (!token || !phoneId) {
      return { error: 'WhatsApp not configured. Add WHATSAPP_TOKEN and WHATSAPP_PHONE_ID to .env.local file.', action_needed: 'configure_whatsapp' };
    }

    const baseUrl = `https://graph.facebook.com/v18.0/${phoneId}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    // ─── Actions ──────────────────────────────────────────────────────

    switch (action) {
      case 'sendMessage': {
        if (!to) return { error: 'to (phone number) is required for sendMessage' };
        if (!message) return { error: 'message is required for sendMessage' };

        const res = await fetch(`${baseUrl}/messages`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to,
            type: 'text',
            text: { preview_url: true, body: message },
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({})) as any;
          return { error: `Failed to send message: ${res.status} ${err.error?.message || ''}` };
        }
        const data = await res.json() as any;
        return {
          sent: true,
          messageId: data.messages?.[0]?.id,
          to,
          message: `✅ WhatsApp message sent to ${to}`,
        };
      }

      case 'sendTemplate': {
        if (!to) return { error: 'to (phone number) is required for sendTemplate' };
        if (!templateName) return { error: 'templateName is required for sendTemplate' };

        const payload: any = {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'en_US' },
          },
        };

        // Add template parameters if provided
        if (templateParams) {
          try {
            const params = JSON.parse(templateParams as string);
            if (Array.isArray(params) && params.length > 0) {
              payload.template.components = [{
                type: 'body',
                parameters: params.map((p: string) => ({ type: 'text', text: p })),
              }];
            }
          } catch { return { error: 'Invalid templateParams JSON. Must be a JSON array of strings.' }; }
        }

        const res = await fetch(`${baseUrl}/messages`, {
          method: 'POST', headers, body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({})) as any;
          return { error: `Failed to send template: ${res.status} ${err.error?.message || ''}` };
        }
        const data = await res.json() as any;
        return {
          sent: true,
          messageId: data.messages?.[0]?.id,
          to,
          template: templateName,
          message: `✅ Template "${templateName}" sent to ${to}`,
        };
      }

      case 'getMessages': {
        // WhatsApp Cloud API uses webhooks for incoming messages.
        // This action reads from local storage where webhook messages are stored.
        try {
          const { storageGet } = await import('@/lib/storage');
          const stored = await storageGet<any[]>('whatsapp_messages');
          const limit = (maxResults as number) || 10;

          if (!stored || stored.length === 0) {
            return {
              messages: [],
              count: 0,
              message: 'No messages stored. WhatsApp uses webhooks for incoming messages — messages are stored as they arrive. If you haven\'t received any yet, the inbox will be empty.',
              note: 'Set up a webhook endpoint at /api/webhooks/whatsapp to receive incoming messages.',
            };
          }

          const recent = stored.slice(-limit).reverse();
          return {
            messages: recent,
            count: recent.length,
            totalStored: stored.length,
            message: `Retrieved ${recent.length} recent WhatsApp messages.`,
          };
        } catch {
          return {
            messages: [],
            count: 0,
            message: 'Could not read stored messages. WhatsApp Cloud API delivers messages via webhooks. Ensure webhook endpoint is configured.',
            note: 'Incoming WhatsApp messages require a webhook. The getMessages action reads locally stored webhook data.',
          };
        }
      }

      case 'getContacts': {
        // WhatsApp doesn't have a "list contacts" API — contacts are built from conversations
        try {
          const { storageGet } = await import('@/lib/storage');
          const contacts = await storageGet<any[]>('whatsapp_contacts');

          if (!contacts || contacts.length === 0) {
            return {
              contacts: [],
              count: 0,
              message: 'No contacts stored yet. Contacts are saved as you interact with people on WhatsApp.',
            };
          }

          return {
            contacts,
            count: contacts.length,
            message: `Found ${contacts.length} WhatsApp contacts.`,
          };
        } catch {
          return { contacts: [], count: 0, message: 'Could not read contacts.' };
        }
      }

      case 'getProfile': {
        const res = await fetch(`${baseUrl}/whatsapp_business_profile?fields=about,address,description,email,profile_picture_url,websites,vertical`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return { error: `Failed to get profile: ${res.status}` };
        const data = await res.json() as any;
        const profile = data.data?.[0] || {};
        return {
          about: profile.about,
          address: profile.address,
          description: profile.description,
          email: profile.email,
          profilePicture: profile.profile_picture_url,
          websites: profile.websites,
          vertical: profile.vertical,
          message: 'WhatsApp Business profile retrieved.',
        };
      }

      case 'sendMedia': {
        if (!to) return { error: 'to (phone number) is required for sendMedia' };
        if (!mediaUrl) return { error: 'mediaUrl is required for sendMedia' };
        if (!mediaType) return { error: 'mediaType is required: "image", "document", "audio", "video", "sticker"' };

        const validTypes = ['image', 'document', 'audio', 'video', 'sticker'];
        if (!validTypes.includes(mediaType as string)) {
          return { error: `Invalid mediaType "${mediaType}". Must be one of: ${validTypes.join(', ')}` };
        }

        const mediaPayload: any = { link: mediaUrl };
        // Documents can have a filename
        if (mediaType === 'document') {
          const filename = (mediaUrl as string).split('/').pop() || 'document';
          mediaPayload.filename = filename;
        }

        const res = await fetch(`${baseUrl}/messages`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to,
            type: mediaType,
            [mediaType as string]: mediaPayload,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({})) as any;
          return { error: `Failed to send media: ${res.status} ${err.error?.message || ''}` };
        }
        const data = await res.json() as any;
        return {
          sent: true,
          messageId: data.messages?.[0]?.id,
          to,
          mediaType,
          message: `✅ ${mediaType} sent to ${to}`,
        };
      }

      case 'markRead': {
        if (!messageId) return { error: 'messageId is required for markRead action' };

        const res = await fetch(`${baseUrl}/messages`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            status: 'read',
            message_id: messageId,
          }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({})) as any;
          return { error: `Failed to mark as read: ${res.status} ${err.error?.message || ''}` };
        }
        return { success: true, messageId, message: '✅ Message marked as read.' };
      }

      default:
        return { error: `Unknown action: "${action}". Available: sendMessage, sendTemplate, getMessages, getContacts, getProfile, sendMedia, markRead` };
    }
  },
});
