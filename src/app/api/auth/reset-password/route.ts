import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";
import { sha256 } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";

const resetSchema = z.object({
  token: z.string().min(16, "Token reset tidak valid"),
  password: z.string().min(8, "Password baru minimal 8 karakter").max(128),
});

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`auth:reset:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Terlalu banyak percobaan. Coba lagi dalam ${rl.resetAfterSeconds} detik.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Input tidak valid" },
      { status: 400 }
    );
  }

  const tokenHash = sha256(parsed.data.token.trim());
  const record = await store.findValidPasswordResetToken(tokenHash);
  if (!record) {
    return NextResponse.json(
      { error: "Link reset password tidak valid atau sudah kedaluwarsa. Silakan minta link baru." },
      { status: 400 }
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const updated = await store.updateUser(record.userId, { passwordHash });
  if (!updated) {
    return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
  }

  await store.markPasswordResetTokenUsed(record.id, record.userId);

  return NextResponse.json({
    ok: true,
    message: "Password berhasil diperbarui. Silakan login dengan password baru Anda.",
  });
}
