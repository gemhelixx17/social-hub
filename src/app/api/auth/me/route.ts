import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;
  return NextResponse.json(auth.session);
}
