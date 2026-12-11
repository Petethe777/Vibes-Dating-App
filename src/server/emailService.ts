export interface OtpEmailDeliveryResult {
  deliveryMode: 'resend' | 'brevo' | 'preview';
  previewVerificationCode?: string;
  notice: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendOtpEmail(
  toEmail: string,
  code: string,
  institutionLabel: string
): Promise<OtpEmailDeliveryResult> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const fromAddress = process.env.OTP_EMAIL_FROM?.trim() || 'Vibes Verification <onboarding@resend.dev>';

  const safeCode = escapeHtml(code);
  const safeInstitution = escapeHtml(institutionLabel);
  const subject = `${code} is your Vibes student verification code`;
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #09090B; color: #FAFAFA; border-radius: 16px;">
      <h2 style="margin: 0 0 8px; color: #FFFFFF;">Vibes Campus Verification</h2>
      <p style="margin: 0 0 18px; color: #A1A1AA; font-size: 14px;">
        Enter this 6-digit one-time code to verify your student email for <strong>${safeInstitution}</strong>. It expires in 10 minutes.
      </p>
      <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; padding: 14px 18px; background: #18181B; border: 1px solid #27272A; border-radius: 12px; text-align: center; color: #E85D75;">
        ${safeCode}
      </div>
      <p style="margin: 18px 0 0; color: #71717A; font-size: 12px;">
        If you did not request this verification code, you can safely ignore this email.
      </p>
    </div>
  `.trim();

  if (resendKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          subject,
          html,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`Resend HTTP ${response.status}: ${errBody.slice(0, 160)}`);
      }
      return {
        deliveryMode: 'resend',
        notice: `Verification code emailed to ${toEmail} via Resend. Check your campus inbox (and junk folder).`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  if (brevoKey) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const senderEmailMatch = fromAddress.match(/<([^>]+)>/);
    const senderEmail = senderEmailMatch?.[1] || fromAddress;
    const senderName = fromAddress.replace(/<[^>]+>/, '').trim() || 'Vibes Verification';
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: toEmail }],
          subject,
          htmlContent: html,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`Brevo HTTP ${response.status}: ${errBody.slice(0, 160)}`);
      }
      return {
        deliveryMode: 'brevo',
        notice: `Verification code emailed to ${toEmail} via Brevo. Check your inbox (and spam folder).`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // Free unconfigured sandbox/preview fallback: return OTP in preview payload only when no real SMTP/API key is active
  return {
    deliveryMode: 'preview',
    previewVerificationCode: code,
    notice: `Free preview OTP generated for ${toEmail} (set RESEND_API_KEY or BREVO_API_KEY in production to email directly).`,
  };
}
