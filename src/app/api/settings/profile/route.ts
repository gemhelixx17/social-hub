import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth, sanitizeUser } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const updateProfileSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  timezone: z.string().min(1).max(64).optional(),
  workspaceName: z.string().min(2).max(80).optional(),
});

export async function PATCH(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 }
    );
  }

  let updatedUser = auth.session.user;
  if (parsed.data.name || parsed.data.timezone) {
    const user = await store.updateUser(auth.session.user.id, {
      name: parsed.data.name,
      timezone: parsed.data.timezone,
    });
    if (user) updatedUser = sanitizeUser(user);
  }

  let updatedWorkspace = auth.session.workspace;
  if (parsed.data.workspaceName) {
    const ws = await store.updateWorkspaceName(
      auth.session.workspace.id,
      parsed.data.workspaceName
    );
    if (ws) updatedWorkspace = ws;
  }

  return NextResponse.json({ user: updatedUser, workspace: updatedWorkspace });
}
