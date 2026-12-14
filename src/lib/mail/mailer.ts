export interface MailSendResult {
  delivered: boolean;
  mode: "resend" | "console";
  error?: string;
}

export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  resetUrl: string;
}): Promise<MailSendResult> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.MAIL_FROM?.trim() || "Sosmed Hub <onboarding@resend.dev>";

  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [input.to],
          subject: "Reset Password Akun Sosmed Hub",
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #111827;">
              <h2 style="margin: 0 0 12px;">Reset Password Sosmed Hub</h2>
              <p style="margin: 0 0 16px; line-height: 1.5;">Halo ${escapeHtml(input.name)},</p>
              <p style="margin: 0 0 20px; line-height: 1.5;">
                Kami menerima permintaan reset password untuk akun Anda. Klik tombol di bawah ini untuk membuat password baru (berlaku selama 30 menit):
              </p>
              <p style="margin: 0 0 24px;">
                <a href="${escapeHtml(input.resetUrl)}" style="display: inline-block; background: #2563eb; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 600;">
                  Reset Password
                </a>
              </p>
              <p style="margin: 0 0 8px; font-size: 13px; color: #6b7280;">
                Atau salin link berikut ke browser Anda:
              </p>
              <p style="margin: 0 0 20px; font-size: 12px; word-break: break-all; color: #374151;">
                ${escapeHtml(input.resetUrl)}
              </p>
              <p style="margin: 0; font-size: 12px; color: #9ca3af;">
                Jika Anda tidak meminta reset password, abaikan email ini.
              </p>
            </div>
          `,
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error("[Mailer] Resend API failed:", res.status, errText);
        return { delivered: false, mode: "resend", error: `Resend HTTP ${res.status}` };
      }
      return { delivered: true, mode: "resend" };
    } catch (err) {
      console.error("[Mailer] Failed to send email via Resend:", err);
      return {
        delivered: false,
        mode: "resend",
        error: err instanceof Error ? err.message : "Mail network error",
      };
    }
  }

  console.info(
    `[Mailer:Dev] Password reset link for ${input.to} (expires in 30m): ${input.resetUrl}`
  );
  return { delivered: false, mode: "console" };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
