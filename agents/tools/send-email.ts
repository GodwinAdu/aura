import { defineTool } from '@kernova/framework';
import { getSettingsChecked } from '../../lib/settings';
import { triggerSettingOff } from '../../lib/trigger-gates';
import { getValidGoogleToken, loadGoogleTokens } from '../../lib/google';
import { buildRawEmail, sendRawEmail } from '../../lib/gmail';
import { isRealValue } from '../../lib/integrations';

/** Escapes text for the HTML version of the email */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const EMAIL_PATTERN = /^[^\s@<>",]+@[^\s@<>",]+\.[^\s@<>",]+$/;

export default defineTool({
  name: 'send-email',
  description: 'Send an email to the user or to someone on their behalf. Use for: daily/weekly reports, reminders, important notifications, or when the user asks you to email someone. IMPORTANT: Only send emails when you have the user\'s email stored in memory, or when they explicitly provide a recipient email.',
  parameters: {
    to: {
      type: 'string',
      description: 'Recipient email address. Use "user" to send to the user\'s own email (from memory).',
      required: true,
    },
    subject: {
      type: 'string',
      description: 'Email subject line',
      required: true,
    },
    body: {
      type: 'string',
      description: 'Email body content (plain text or simple HTML)',
      required: true,
    },
    isReport: {
      type: 'boolean',
      description: 'Is this an automated report/summary? (affects formatting)',
      required: false,
    },
  },
  execute: async ({ to, subject, body, isReport }, ctx) => {
    const settings = await getSettingsChecked();
    if (!settings) return { sent: false, error: "I couldn't read your settings, so I didn't send this. Try again in a moment." };

    // A trigger the user turned off in Settings doesn't send email
    const off = triggerSettingOff(ctx.trigger, settings);
    if (off) return { sent: false, skipped: true, reason: `${off} is turned off in Settings.` };

    // Sent over SMTP when it's configured with real values, else through the connected Google account
    const smtpReady = isRealValue(ctx.env.SMTP_USER) && isRealValue(ctx.env.SMTP_PASS);
    const googleAccount = smtpReady && settings.userEmail ? null : await loadGoogleTokens().catch(() => null);
    if (!smtpReady && !googleAccount) {
      return {
        sent: false,
        error: "Email isn't set up yet. Connect Google in Settings (Aura then sends from your Gmail), or set SMTP_USER and SMTP_PASS.",
      };
    }

    // The user's address: Settings → General, else the Google account they connected
    const ownAddress = String(settings.userEmail || googleAccount?.email || '').trim().toLowerCase();
    const smtpOwner = smtpReady ? String(ctx.env.SMTP_USER || '').trim().toLowerCase() : '';

    // Get SMTP config from environment
    const smtpHost = ctx.env.SMTP_HOST || 'smtp.gmail.com';
    const smtpPort = parseInt(ctx.env.SMTP_PORT || '587');
    const smtpUser = ctx.env.SMTP_USER;
    const smtpPass = ctx.env.SMTP_PASS;
    const fromName = ctx.env.EMAIL_FROM_NAME || 'Aura AI';
    const fromEmail = ctx.env.SMTP_USER;

    // "user" / "me" means the user's own address (Settings → General)
    let recipientEmail = String(to ?? '').trim();
    if (['user', 'me'].includes(recipientEmail.toLowerCase())) {
      if (!ownAddress) {
        return {
          sent: false,
          error: 'I need your email address to send you emails. Tell me your email (I\'ll save it in Settings) and try again.',
          action_needed: 'Ask the user for their email address',
        };
      }
      recipientEmail = ownAddress;
    }
    if (!EMAIL_PATTERN.test(recipientEmail)) {
      return { sent: false, error: `"${recipientEmail}" isn't a single valid email address.` };
    }

    // Emailing anyone but the user: on its own, Aura never does; when asked, it needs "Send email"
    const toSelf = recipientEmail.toLowerCase() === ownAddress || (smtpOwner !== '' && recipientEmail.toLowerCase() === smtpOwner);
    if (!toSelf) {
      if (ctx.autonomous !== false) {
        return { sent: false, blocked: true, error: 'On my own I only send email to you. I\'ve left this for you to approve.' };
      }
      if (settings.google_sendEmail !== true) {
        return { sent: false, blocked: true, error: 'Sending email is turned off. Turn on "Send email" in Settings to allow it.' };
      }
    }

    ctx.log(`📧 Sending email: "${subject}" → ${recipientEmail}`);

    if (!smtpReady) {
      const accessToken = await getValidGoogleToken(googleAccount!);
      if (!accessToken) {
        return { sent: false, error: 'Google needs to be reconnected in Settings before I can send email.' };
      }
      const result = await sendRawEmail(
        buildRawEmail({ to: recipientEmail, subject: String(subject ?? ''), body: String(body ?? '') }),
        accessToken,
      );
      if ('error' in result) return { sent: false, error: result.error };
      return {
        sent: true,
        to: recipientEmail,
        subject,
        via: 'gmail',
        timestamp: new Date().toISOString(),
        message: `✅ Email sent to ${recipientEmail}: "${subject}"`,
      };
    }

    try {
      // Dynamic import nodemailer (server-only, bypass bundler)
      const moduleName = 'nodemailer';
      const nodemailer = await (Function('m', 'return import(m)')(moduleName)) as any;
      
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });

      // Build HTML body for reports
      const htmlBody = isReport
        ? `<div style="font-family: -apple-system, system-ui, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="text-align: center; margin-bottom: 24px;">
              <h2 style="color: #7c3aed; margin: 0;">✨ Aura Report</h2>
              <p style="color: #666; font-size: 12px; margin-top: 4px;">${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p>
            </div>
            <div style="background: #f9fafb; border-radius: 12px; padding: 20px; white-space: pre-wrap; line-height: 1.6; font-size: 14px;">
              ${escapeHtml(String(body)).replace(/\n/g, '<br>')}
            </div>
            <p style="color: #999; font-size: 11px; text-align: center; margin-top: 24px;">
              Sent by Aura — Your Personal AI • Powered by Kernova
            </p>
          </div>`
        : `<div style="font-family: -apple-system, system-ui, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="white-space: pre-wrap; line-height: 1.6; font-size: 14px;">
              ${escapeHtml(String(body)).replace(/\n/g, '<br>')}
            </div>
            <p style="color: #999; font-size: 11px; margin-top: 24px;">— Aura</p>
          </div>`;

      await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: recipientEmail,
        subject: subject as string,
        text: body as string,
        html: htmlBody,
      });

      return {
        sent: true,
        to: recipientEmail,
        subject,
        timestamp: new Date().toISOString(),
        message: `✅ Email sent to ${recipientEmail}: "${subject}"`,
      };
    } catch (err: any) {
      return {
        sent: false,
        error: `Failed to send email: ${err.message}`,
        hint: err.message.includes('auth') 
          ? 'Check SMTP_USER and SMTP_PASS. For Gmail, use an App Password (not your regular password).'
          : 'Check your SMTP settings.',
      };
    }
  },
});
