import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const deep = request.nextUrl.searchParams.get("deep") === "1";

  if (deep) {
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          status: "unhealthy",
          database: "error",
          error: err instanceof Error ? err.message : "Database ping failed",
          timestamp: new Date().toISOString(),
        },
        { status: 503 }
      );
    }
  }

  return NextResponse.json({
    ok: true,
    status: "healthy",
    ...(deep ? { database: "ok" } : {}),
    timestamp: new Date().toISOString(),
  });
}
