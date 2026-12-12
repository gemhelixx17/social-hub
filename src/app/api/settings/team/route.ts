import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/session";
import { store } from "@/lib/db/store";
import { verifyCsrfOrigin } from "@/lib/security/csrf";

const inviteSchema = z.object({
  email: z.string().email("Valid email required"),
  name: z.string().min(2).max(80),
  role: z.enum(["admin", "editor", "viewer"]).default("editor"),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const [members, pendingPosts] = await Promise.all([
    store.listWorkspaceMembers(auth.session.workspace.id),
    store.listPosts(auth.session.workspace.id, { status: "pending_approval" }),
  ]);

  return NextResponse.json({ members, pendingApprovals: pendingPosts });
}

export async function POST(request: NextRequest) {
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

  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid member input" },
      { status: 400 }
    );
  }

  const member = await store.addWorkspaceMemberByEmail({
    workspaceId: auth.session.workspace.id,
    email: parsed.data.email,
    name: parsed.data.name,
    role: parsed.data.role,
  });

  return NextResponse.json({ member }, { status: 201 });
}
