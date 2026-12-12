import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const updateRoleSchema = z.object({
  role: z.enum(["admin", "editor", "viewer"]),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = updateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role" }, { status: 400 });
  }

  const updated = await store.updateWorkspaceMemberRole(
    auth.session.workspace.id,
    id,
    parsed.data.role
  );
  if (!updated) {
    return NextResponse.json({ error: "Member not found" }, { status: 404 });
  }
  return NextResponse.json({ member: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const { id } = await context.params;
  const ok = await store.removeWorkspaceMember(auth.session.workspace.id, id);
  if (!ok) {
    return NextResponse.json(
      { error: "Cannot remove workspace owner or member not found" },
      { status: 400 }
    );
  }
  return NextResponse.json({ ok: true });
}
