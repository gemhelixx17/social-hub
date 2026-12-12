import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";
import { issueSessionTokens, sanitizeUser, setAuthCookies } from "@/lib/auth/session";
import { checkRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const signupSchema = z.object({
  email: z.string().email("Valid email is required"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  name: z.string().min(2, "Name must be at least 2 characters").max(80),
  timezone: z.string().min(1).max(64).optional().default("UTC"),
  workspaceName: z.string().min(2).max(80).optional(),
});

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`auth:signup:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many signup attempts. Try again in ${rl.resetAfterSeconds}s.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  const existing = await store.findUserByEmail(parsed.data.email);
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists" },
      { status: 409 }
    );
  }

  const passwordHash = await bcrypt.hash(parsed.data.password, 12);
  const { user, workspace } = await store.createUserWithWorkspace({
    email: parsed.data.email,
    passwordHash,
    name: parsed.data.name,
    timezone: parsed.data.timezone,
    workspaceName: parsed.data.workspaceName,
  });

  const tokens = await issueSessionTokens(user, workspace);
  const response = NextResponse.json(
    { user: sanitizeUser(user), workspace },
    { status: 201 }
  );
  setAuthCookies(response, tokens);
  return response;
}
