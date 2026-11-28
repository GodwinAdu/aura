/**
 * Twilio Tool
 * 
 * SMS, voice calls, and WhatsApp messaging via Twilio.
 * Requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';

export default defineTool({
  name: 'twilio',
  description: `SMS messaging and voice calls via Twilio — send texts, make calls, send WhatsApp messages. Requires Twilio credentials to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "sendSms", "sendWhatsApp", "makeCall", "listMessages", "getMessage", "listCalls"',
      required: true,
    },
    to: {
      type: 'string',
      description: 'Recipient phone number (E.164 format: +1234567890)',
      required: false,
    },
    message: {
      type: 'string',
      description: 'Message text to send',
      required: false,
    },
    twiml: {
      type: 'string',
      description: 'TwiML for voice calls (what to say/do)',
      required: false,
    },
    voiceMessage: {
      type: 'string',
      description: 'Text to speak on the call (converted to TwiML)',
      required: false,
    },
    messageId: {
      type: 'string',
      description: 'Message SID for getting specific message',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, to, message, twiml, voiceMessage, messageId, maxResults }, ctx) => {
    ctx.log(`📱 Twilio: ${action} ${to || messageId || ''}`);

    // Permission check
    const permission = await checkPermission('twilio', String(action), ctx);
    if (!permission.allowed) return permission;

    // Load credentials
    const accountSid = process.env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_PHONE_NUMBER;

    if (!accountSid || !authToken || !fromNumber) {
      return { 
        error: 'Twilio not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER to .env.local',
        action_needed: 'configure_twilio',
      };
    }

    const authHeader = `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`;
    const baseUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}`;
    const limit = (maxResults as number) || 10;

    switch (action) {
      case 'sendSms': {
        if (!to) return { error: 'to (phone number) is required for sendSms' };
        if (!message) return { error: 'message is required for sendSms' };

        const formData = new URLSearchParams();
        formData.append('To', to as string);
        formData.append('From', fromNumber);
        formData.append('Body', message as string);

        const res = await fetch(`${baseUrl}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData,
        });

        if (!res.ok) {
          const error = await res.json() as any;
          return { error: `Failed to send SMS: ${error.message || res.status}` };
        }

        const result = await res.json() as any;
        ctx.log(`✅ SMS sent to ${to}`);
        return {
          sent: true,
          sid: result.sid,
          to: result.to,
          from: result.from,
          status: result.status,
          message: `✅ SMS sent to ${to}`,
        };
      }

      case 'sendWhatsApp': {
        if (!to) return { error: 'to (phone number) is required for sendWhatsApp' };
        if (!message) return { error: 'message is required for sendWhatsApp' };

        // WhatsApp numbers need whatsapp: prefix
        const whatsappTo = (to as string).startsWith('whatsapp:') ? to as string : `whatsapp:${to}`;
        const whatsappFrom = fromNumber.startsWith('whatsapp:') ? fromNumber : `whatsapp:${fromNumber}`;

        const formData = new URLSearchParams();
        formData.append('To', whatsappTo);
        formData.append('From', whatsappFrom);
        formData.append('Body', message as string);

        const res = await fetch(`${baseUrl}/Messages.json`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData,
        });

        if (!res.ok) {
          const error = await res.json() as any;
          return { error: `Failed to send WhatsApp: ${error.message || res.status}` };
        }

        const result = await res.json() as any;
        ctx.log(`✅ WhatsApp sent to ${to}`);
        return {
          sent: true,
          sid: result.sid,
          to: result.to,
          from: result.from,
          status: result.status,
          message: `✅ WhatsApp message sent to ${to}`,
        };
      }

      case 'makeCall': {
        if (!to) return { error: 'to (phone number) is required for makeCall' };
        if (!twiml && !voiceMessage) return { error: 'twiml or voiceMessage is required for makeCall' };

        // Build TwiML from voice message if provided
        const callTwiml = (twiml as string) || `<Response><Say voice="alice">${voiceMessage}</Say></Response>`;

        const formData = new URLSearchParams();
        formData.append('To', to as string);
        formData.append('From', fromNumber);
        formData.append('Twiml', callTwiml);

        const res = await fetch(`${baseUrl}/Calls.json`, {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData,
        });

        if (!res.ok) {
          const error = await res.json() as any;
          return { error: `Failed to make call: ${error.message || res.status}` };
        }

        const result = await res.json() as any;
        ctx.log(`📞 Call initiated to ${to}`);
        return {
          called: true,
          sid: result.sid,
          to: result.to,
          from: result.from,
          status: result.status,
          message: `📞 Call initiated to ${to}`,
        };
      }

      case 'listMessages': {
        const res = await fetch(`${baseUrl}/Messages.json?PageSize=${limit}`, {
          headers: { Authorization: authHeader },
        });

        if (!res.ok) return { error: `Failed to list messages: ${res.status}` };
        const data = await res.json() as any;

        return {
          messages: (data.messages || []).map((m: any) => ({
            sid: m.sid,
            to: m.to,
            from: m.from,
            body: m.body,
            status: m.status,
            direction: m.direction,
            dateSent: m.date_sent,
          })),
          count: data.messages?.length || 0,
        };
      }

      case 'getMessage': {
        if (!messageId) return { error: 'messageId (SID) is required for getMessage' };

        const res = await fetch(`${baseUrl}/Messages/${messageId}.json`, {
          headers: { Authorization: authHeader },
        });

        if (!res.ok) return { error: `Message not found: ${res.status}` };
        const m = await res.json() as any;

        return {
          sid: m.sid,
          to: m.to,
          from: m.from,
          body: m.body,
          status: m.status,
          direction: m.direction,
          dateSent: m.date_sent,
          errorCode: m.error_code,
          errorMessage: m.error_message,
        };
      }

      case 'listCalls': {
        const res = await fetch(`${baseUrl}/Calls.json?PageSize=${limit}`, {
          headers: { Authorization: authHeader },
        });

        if (!res.ok) return { error: `Failed to list calls: ${res.status}` };
        const data = await res.json() as any;

        return {
          calls: (data.calls || []).map((c: any) => ({
            sid: c.sid,
            to: c.to,
            from: c.from,
            status: c.status,
            direction: c.direction,
            duration: c.duration,
            startTime: c.start_time,
            endTime: c.end_time,
          })),
          count: data.calls?.length || 0,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: sendSms, sendWhatsApp, makeCall, listMessages, getMessage, listCalls` };
    }
  },
});
