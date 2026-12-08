import nodemailer from 'nodemailer';

export interface EmailSendResult {
  sent: boolean;
  transport: 'SMTP' | 'DEV_FALLBACK';
  messageId?: string;
}

export async function sendPasswordResetEmail(params: {
  to: string;
  resetToken: string;
  appUrl?: string;
}): Promise<EmailSendResult> {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const from = (process.env.SMTP_FROM || 'no-reply@scmnexus.local').trim();

  if (!host) {
    return { sent: false, transport: 'DEV_FALLBACK' };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: user && pass ? { user, pass } : undefined,
  });

  const baseUrl = (params.appUrl || process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const resetLink = `${baseUrl}/forgot-password?token=${encodeURIComponent(params.resetToken)}`;

  const info = await transporter.sendMail({
    from,
    to: params.to,
    subject: 'SCM Nexus Password Reset Request',
    text: `A password reset was requested for your SCM Nexus account.\n\nReset token: ${params.resetToken}\nReset URL: ${resetLink}\n\nThis token expires in 20 minutes.`,
  });

  return {
    sent: true,
    transport: 'SMTP',
    messageId: info.messageId,
  };
}
