import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";
import { sendPasswordResetEmail } from "@/lib/mail/mailer";
import { sha256 } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { getAppBaseUrl } from "@/lib/utils";

const forgotSchema = z.object({
  email: z.string().email("Masukkan alamat email yang valid"),
});

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`auth:forgot:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak permintaan. Coba lagi dalam ${rl.resetAfterSeconds} detik.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Email tidak valid" },
      { status: 400 }
    );
  }

  const genericMessage =
    "Jika email terdaftar, link reset password telah dikirim dan berlaku selama 30 menit.";

  const user = await store.findUserByEmail(parsed.data.email);
  if (!user) {
    return NextResponse.json({ ok: true, message: genericMessage });
  }

  const rawToken = crypto.randomBytes(32).toString("base64url");
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  await store.createPasswordResetToken(user.id, tokenHash, expiresAt);

  const resetUrl = `${getAppBaseUrl()}/reset-password?token=${encodeURIComponent(rawToken)}`;
  const mailResult = await sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetUrl,
  });

  const isDevConsoleFallback =
    process.env.NODE_ENV !== "production" && mailResult.mode === "console";

  return NextResponse.json({
    ok: true,
    message: genericMessage,
    ...(isDevConsoleFallback ? { devResetUrl: resetUrl } : {}),
  });
}
