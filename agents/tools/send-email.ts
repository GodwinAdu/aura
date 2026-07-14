import { defineTool } from '@kernova/framework';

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
    ctx.log(`📧 Sending email: "${subject}" → ${to}`);

    // Get SMTP config from environment
    const smtpHost = ctx.env.SMTP_HOST || 'smtp.gmail.com';
    const smtpPort = parseInt(ctx.env.SMTP_PORT || '587');
    const smtpUser = ctx.env.SMTP_USER;
    const smtpPass = ctx.env.SMTP_PASS;
    const fromName = ctx.env.EMAIL_FROM_NAME || 'Aura AI';
    const fromEmail = ctx.env.SMTP_USER;

    if (!smtpUser || !smtpPass) {
      return {
        sent: false,
        error: 'Email not configured. Set SMTP_USER and SMTP_PASS in environment variables.',
        hint: 'For Gmail: use your email as SMTP_USER and an App Password as SMTP_PASS',
      };
    }

    // If "to" is "user", we need their email from context
    let recipientEmail = to as string;
    if (recipientEmail === 'user' || recipientEmail === 'me') {
      return {
        sent: false,
        error: 'I need the user\'s email address to send them emails. Ask them for their email and save it.',
        action_needed: 'Ask user for their email address',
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
              ${(body as string).replace(/\n/g, '<br>')}
            </div>
            <p style="color: #999; font-size: 11px; text-align: center; margin-top: 24px;">
              Sent by Aura — Your Personal AI • Powered by Kernova
            </p>
          </div>`
        : `<div style="font-family: -apple-system, system-ui, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="white-space: pre-wrap; line-height: 1.6; font-size: 14px;">
              ${(body as string).replace(/\n/g, '<br>')}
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
