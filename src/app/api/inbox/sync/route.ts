import { NextRequest, NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { store } from "@/lib/db/store";
import { getPlatformAdapter } from "@/lib/platforms";
import { decryptSecret } from "@/lib/security/crypto";
import { verifyCsrfOrigin } from "@/lib/security/csrf";
import { dispatchWorkspaceWebhook } from "@/lib/webhooks/dispatcher";

export async function POST(request: NextRequest) {
  if (!verifyCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  const auth = await requireApiAuth(request);
  if ("errorResponse" in auth) return auth.errorResponse;

  const workspaceId = auth.session.workspace.id;
  const publishedPostChannels = await prisma.postChannel.findMany({
    where: {
      post: { workspaceId },
      status: "published",
      platformPostId: { not: null },
      channel: { status: "connected" },
    },
    include: { channel: true },
    orderBy: { updatedAt: "desc" },
    take: 30,
  });

  let imported = 0;
  const warnings: string[] = [];

  for (const pc of publishedPostChannels) {
    if (!pc.platformPostId) continue;
    const ch = pc.channel;
    const adapter = getPlatformAdapter(ch.platform);
    try {
      const accessToken = decryptSecret(ch.accessTokenEncrypted);
      const refreshToken = ch.refreshTokenEncrypted
        ? decryptSecret(ch.refreshTokenEncrypted)
        : null;
      const remoteComments = await adapter.listComments(
        {
          ...ch,
          metadata: (ch.metadata ?? {}) as Record<string, unknown>,
          tokenExpiresAt: ch.tokenExpiresAt ? ch.tokenExpiresAt.toISOString() : null,
          createdAt: ch.createdAt.toISOString(),
          updatedAt: ch.updatedAt.toISOString(),
          accessToken,
          refreshToken,
        },
        pc.platformPostId
      );

      for (const rc of remoteComments) {
        const exists = await prisma.comment.findFirst({
          where: {
            workspaceId,
            channelId: ch.id,
            platformCommentId: rc.platformCommentId,
          },
          select: { id: true },
        });
        if (exists) continue;

        const saved = await store.createComment({
          workspaceId,
          channelId: ch.id,
          platformPostId: rc.platformPostId,
          platformCommentId: rc.platformCommentId,
          parentId: null,
          author: rc.author,
          text: rc.text,
        });
        imported++;

        await dispatchWorkspaceWebhook({
          workspaceId,
          event: "comment.received",
          data: {
            channel_id: ch.id,
            platform: ch.platform,
            comment_id: saved.id,
            platform_post_id: rc.platformPostId,
            author: saved.author,
            text: saved.text,
          },
        });
      }
    } catch (err) {
      warnings.push(
        `${ch.displayName}: ${err instanceof Error ? err.message : "gagal sinkronisasi komentar"}`
      );
    }
  }

  return NextResponse.json({ ok: true, imported, warnings });
}
