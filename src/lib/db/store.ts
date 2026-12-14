import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import type {
  ApiKeyRecord,
  ApiKeyUsageLogRecord,
  ChannelMetricRecord,
  ChannelRecord,
  CommentRecord,
  InboundWebhookRecord,
  MediaAssetRecord,
  MessageRecord,
  PasswordResetTokenRecord,
  PlatformOptionsMap,
  PostChannelRecord,
  PostMetricRecord,
  PostRecord,
  PostStatus,
  PostWithRelations,
  PublishLogRecord,
  UserRecord,
  WebhookDeliveryRecord,
  WebhookRecord,
  WorkspaceAiConfig,
  WorkspaceMemberWithUser,
  WorkspaceRecord,
  WorkspaceRole,
} from "./types";

/**
 * Workspace-scoped PostgreSQL repository backed by Prisma ORM.
 */
export const store = {
  // ---------------- USERS & WORKSPACES ----------------
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    const u = await prisma.user.findUnique({ where: { email: normalized } });
    if (!u) return null;
    return {
      ...u,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  },

  async findUserById(id: string): Promise<UserRecord | null> {
    const u = await prisma.user.findUnique({ where: { id } });
    if (!u) return null;
    return {
      ...u,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  },

  async findUserByGoogleId(googleId: string): Promise<UserRecord | null> {
    const u = await prisma.user.findUnique({ where: { googleId } });
    if (!u) return null;
    return {
      ...u,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  },

  async linkGoogleAccount(
    userId: string,
    googleId: string,
    avatarUrl?: string | null
  ): Promise<UserRecord | null> {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        googleId,
        ...(avatarUrl ? { avatarUrl } : {}),
      },
    });
    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  async createPasswordResetToken(
    userId: string,
    tokenHash: string,
    expiresAt: string
  ): Promise<PasswordResetTokenRecord> {
    const now = new Date().toISOString();
    const created = await prisma.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(expiresAt),
      },
    });
    return {
      id: created.id,
      userId: created.userId,
      tokenHash: created.tokenHash,
      expiresAt: created.expiresAt.toISOString(),
      usedAt: created.usedAt ? created.usedAt.toISOString() : null,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async findValidPasswordResetToken(tokenHash: string): Promise<PasswordResetTokenRecord | null> {
    const nowMs = Date.now();
    const found = await prisma.passwordResetToken.findFirst({
      where: {
        tokenHash,
        usedAt: null,
        expiresAt: { gt: new Date(nowMs) },
      },
    });
    if (!found) return null;
    return {
      id: found.id,
      userId: found.userId,
      tokenHash: found.tokenHash,
      expiresAt: found.expiresAt.toISOString(),
      usedAt: found.usedAt ? found.usedAt.toISOString() : null,
      createdAt: found.createdAt.toISOString(),
    };
  },

  async markPasswordResetTokenUsed(tokenId: string, userId: string): Promise<void> {
    const now = new Date().toISOString();
    await prisma.passwordResetToken.updateMany({
      where: {
        OR: [{ id: tokenId }, { userId, usedAt: null }],
      },
      data: { usedAt: new Date(now) },
    });
  },

  async getWorkspaceForUser(userId: string): Promise<WorkspaceRecord | null> {
    const membership = await prisma.workspaceMember.findFirst({
      where: { userId },
      include: { workspace: true },
    });
    if (!membership) return null;
    const w = membership.workspace;
    return {
      ...w,
      aiConfig: (w.aiConfig ?? {}) as WorkspaceAiConfig,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    };
  },

  async getWorkspaceById(workspaceId: string): Promise<WorkspaceRecord | null> {
    const w = await prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!w) return null;
    return {
      ...w,
      aiConfig: (w.aiConfig ?? {}) as WorkspaceAiConfig,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    };
  },

  async createUserWithWorkspace(input: {
    email: string;
    passwordHash: string;
    name: string;
    timezone: string;
    workspaceName?: string;
    googleId?: string | null;
    avatarUrl?: string | null;
  }): Promise<{ user: UserRecord; workspace: WorkspaceRecord }> {
    const now = new Date().toISOString();
    const email = input.email.trim().toLowerCase();

    const created = await prisma.user.create({
      data: {
        email,
        passwordHash: input.passwordHash,
        name: input.name.trim(),
        timezone: input.timezone || "UTC",
        ...(input.googleId ? { googleId: input.googleId } : {}),
        ...(input.avatarUrl ? { avatarUrl: input.avatarUrl } : {}),
        ownedWorkspaces: {
          create: {
            name: input.workspaceName?.trim() || `${input.name.trim()}'s Workspace`,
          },
        },
      },
      include: { ownedWorkspaces: true },
    });
    const workspace = created.ownedWorkspaces[0];
    await prisma.workspaceMember.create({
      data: {
        workspaceId: workspace.id,
        userId: created.id,
        role: "owner",
      },
    });
    return {
      user: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
      workspace: {
        ...workspace,
        aiConfig: (workspace.aiConfig ?? {}) as WorkspaceAiConfig,
        createdAt: workspace.createdAt.toISOString(),
        updatedAt: workspace.updatedAt.toISOString(),
      },
    };
  },

  async updateUser(
    userId: string,
    patch: Partial<Pick<UserRecord, "name" | "timezone" | "passwordHash">>
  ): Promise<UserRecord | null> {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: patch,
    });
    return {
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  async updateWorkspaceName(workspaceId: string, name: string): Promise<WorkspaceRecord | null> {
    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: { name: name.trim() },
    });
    return {
      ...updated,
      aiConfig: (updated.aiConfig ?? {}) as WorkspaceAiConfig,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  async getWorkspaceAiConfig(workspaceId: string): Promise<WorkspaceAiConfig> {
    const ws = await this.getWorkspaceById(workspaceId);
    return ws?.aiConfig ?? {};
  },

  async updateWorkspaceAiConfig(
    workspaceId: string,
    aiConfig: WorkspaceAiConfig
  ): Promise<WorkspaceAiConfig> {
    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: { aiConfig: aiConfig as object },
    });
    return (updated.aiConfig ?? {}) as WorkspaceAiConfig;
  },

  async deleteUserAndWorkspace(userId: string, workspaceId: string): Promise<void> {
    await prisma.user.delete({ where: { id: userId } });
  },

  // ---------------- TEAM MEMBERS ----------------
  async listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberWithUser[]> {
    const rows = await prisma.workspaceMember.findMany({
      where: { workspaceId },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      userId: r.userId,
      role: r.role,
      createdAt: r.createdAt.toISOString(),
      userName: r.user.name,
      userEmail: r.user.email,
    }));
  },

  async addWorkspaceMemberByEmail(input: {
    workspaceId: string;
    email: string;
    name: string;
    role: WorkspaceRole;
  }): Promise<WorkspaceMemberWithUser> {
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();

    let user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email,
          name: input.name.trim() || email.split("@")[0],
          passwordHash: bcrypt.hashSync("TempInvite123!", 10),
          timezone: "UTC",
        },
      });
    }
    const member = await prisma.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId: input.workspaceId, userId: user.id } },
      update: { role: input.role },
      create: { workspaceId: input.workspaceId, userId: user.id, role: input.role },
    });
    return {
      id: member.id,
      workspaceId: member.workspaceId,
      userId: member.userId,
      role: member.role,
      createdAt: member.createdAt.toISOString(),
      userName: user.name,
      userEmail: user.email,
    };
  },

  async updateWorkspaceMemberRole(
    workspaceId: string,
    memberId: string,
    role: WorkspaceRole
  ): Promise<WorkspaceMemberWithUser | null> {
    const existing = await prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!existing) return null;
    const updated = await prisma.workspaceMember.update({
      where: { id: memberId },
      data: { role },
      include: { user: true },
    });
    return {
      id: updated.id,
      workspaceId: updated.workspaceId,
      userId: updated.userId,
      role: updated.role,
      createdAt: updated.createdAt.toISOString(),
      userName: updated.user.name,
      userEmail: updated.user.email,
    };
  },

  async removeWorkspaceMember(workspaceId: string, memberId: string): Promise<boolean> {
    const existing = await prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!existing || existing.role === "owner") return false;
    await prisma.workspaceMember.delete({ where: { id: memberId } });
    return true;
  },

  // ---------------- CHANNELS ----------------
  async listChannels(workspaceId: string): Promise<ChannelRecord[]> {
    const rows = await prisma.channel.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => ({
      ...r,
      metadata: (r.metadata ?? {}) as ChannelRecord["metadata"],
      tokenExpiresAt: r.tokenExpiresAt ? r.tokenExpiresAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  },

  async getChannel(workspaceId: string, channelId: string): Promise<ChannelRecord | null> {
    const r = await prisma.channel.findFirst({
      where: { id: channelId, workspaceId },
    });
    if (!r) return null;
    return {
      ...r,
      metadata: (r.metadata ?? {}) as ChannelRecord["metadata"],
      tokenExpiresAt: r.tokenExpiresAt ? r.tokenExpiresAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  },

  async upsertChannel(
    input: Omit<ChannelRecord, "id" | "createdAt" | "updatedAt">
  ): Promise<ChannelRecord> {
    const now = new Date().toISOString();

    const upserted = await prisma.channel.upsert({
      where: {
        workspaceId_platform_platformUserId: {
          workspaceId: input.workspaceId,
          platform: input.platform,
          platformUserId: input.platformUserId,
        },
      },
      update: {
        username: input.username,
        displayName: input.displayName,
        profilePictureUrl: input.profilePictureUrl,
        accessTokenEncrypted: input.accessTokenEncrypted,
        refreshTokenEncrypted: input.refreshTokenEncrypted,
        tokenExpiresAt: input.tokenExpiresAt ? new Date(input.tokenExpiresAt) : null,
        status: input.status,
        metadata: input.metadata as object,
      },
      create: {
        workspaceId: input.workspaceId,
        platform: input.platform,
        platformUserId: input.platformUserId,
        username: input.username,
        displayName: input.displayName,
        profilePictureUrl: input.profilePictureUrl,
        accessTokenEncrypted: input.accessTokenEncrypted,
        refreshTokenEncrypted: input.refreshTokenEncrypted,
        tokenExpiresAt: input.tokenExpiresAt ? new Date(input.tokenExpiresAt) : null,
        status: input.status,
        metadata: input.metadata as object,
      },
    });
    return {
      ...upserted,
      metadata: (upserted.metadata ?? {}) as ChannelRecord["metadata"],
      tokenExpiresAt: upserted.tokenExpiresAt ? upserted.tokenExpiresAt.toISOString() : null,
      createdAt: upserted.createdAt.toISOString(),
      updatedAt: upserted.updatedAt.toISOString(),
    };
  },

  async updateChannel(
    workspaceId: string,
    channelId: string,
    patch: Partial<
      Pick<
        ChannelRecord,
        | "username"
        | "displayName"
        | "profilePictureUrl"
        | "accessTokenEncrypted"
        | "refreshTokenEncrypted"
        | "tokenExpiresAt"
        | "status"
        | "metadata"
      >
    >
  ): Promise<ChannelRecord | null> {
    const existing = await this.getChannel(workspaceId, channelId);
    if (!existing) return null;
    const updated = await prisma.channel.update({
      where: { id: channelId },
      data: {
        ...patch,
        tokenExpiresAt:
          patch.tokenExpiresAt !== undefined
            ? patch.tokenExpiresAt
              ? new Date(patch.tokenExpiresAt)
              : null
            : undefined,
        metadata: patch.metadata
          ? ({ ...existing.metadata, ...patch.metadata } as object)
          : undefined,
      },
    });
    return {
      ...updated,
      metadata: (updated.metadata ?? {}) as ChannelRecord["metadata"],
      tokenExpiresAt: updated.tokenExpiresAt ? updated.tokenExpiresAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  },

  async deleteChannel(workspaceId: string, channelId: string): Promise<ChannelRecord | null> {
    const existing = await this.getChannel(workspaceId, channelId);
    if (!existing) return null;
    await prisma.channel.delete({ where: { id: channelId } });
    return existing;
  },

  // ---------------- POSTS & PUBLISH LOGS ----------------
  async listPosts(
    workspaceId: string,
    filters?: { status?: PostStatus; channelId?: string; date?: string }
  ): Promise<PostWithRelations[]> {

    const rows = await prisma.post.findMany({
      where: {
        workspaceId,
        status: filters?.status,
        postChannels: filters?.channelId ? { some: { channelId: filters.channelId } } : undefined,
      },
      include: {
        postChannels: {
          include: {
            channel: true,
            publishLogs: { orderBy: { createdAt: "desc" } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped: PostWithRelations[] = rows.map((p) => ({
      id: p.id,
      workspaceId: p.workspaceId,
      caption: p.caption,
      mediaUrls: (p.mediaUrls ?? []) as unknown as PostRecord["mediaUrls"],
      firstComment: p.firstComment,
      contentType: p.contentType as PostRecord["contentType"],
      platformOptions: ((p as unknown as { platformOptions?: PlatformOptionsMap }).platformOptions ??
        {}) as PlatformOptionsMap,
      title: p.title,
      status: p.status as PostStatus,
      approvalNote: p.approvalNote,
      scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      createdBy: p.createdBy,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      postChannels: p.postChannels.map((pc) => ({
        id: pc.id,
        postId: pc.postId,
        channelId: pc.channelId,
        perChannelCaption: pc.perChannelCaption,
        platformPostId: pc.platformPostId,
        platformPostUrl: pc.platformPostUrl,
        status: pc.status,
        errorMessage: pc.errorMessage,
        retryCount: pc.retryCount,
        updatedAt: pc.updatedAt.toISOString(),
        channel: pc.channel
          ? {
              ...pc.channel,
              metadata: (pc.channel.metadata ?? {}) as ChannelRecord["metadata"],
              tokenExpiresAt: pc.channel.tokenExpiresAt
                ? pc.channel.tokenExpiresAt.toISOString()
                : null,
              createdAt: pc.channel.createdAt.toISOString(),
              updatedAt: pc.channel.updatedAt.toISOString(),
            }
          : undefined,
        publishLogs: pc.publishLogs.map((l) => ({
          ...l,
          response: (l.response ?? null) as Record<string, unknown> | null,
          createdAt: l.createdAt.toISOString(),
        })),
      })),
    }));

    if (filters?.date) {
      return mapped.filter((p) => {
        const target = p.scheduledAt || p.publishedAt || p.createdAt;
        return target.slice(0, 10) === filters.date;
      });
    }
    return mapped;
  },

  async getPost(workspaceId: string, postId: string): Promise<PostWithRelations | null> {
    const list = await this.listPosts(workspaceId);
    return list.find((p) => p.id === postId) ?? null;
  },

  async createPost(input: {
    workspaceId: string;
    createdBy: string;
    caption: string;
    mediaUrls: PostRecord["mediaUrls"];
    firstComment?: string | null;
    contentType?: PostRecord["contentType"];
    platformOptions?: PlatformOptionsMap;
    title?: string | null;
    status: PostStatus;
    approvalNote?: string | null;
    scheduledAt?: string | null;
    channels: Array<{ channelId: string; perChannelCaption?: string | null }>;
  }): Promise<PostWithRelations> {
    const now = new Date().toISOString();

    const created = await prisma.post.create({
      data: {
        workspaceId: input.workspaceId,
        createdBy: input.createdBy,
        caption: input.caption,
        mediaUrls: input.mediaUrls as unknown as object[],
        firstComment: input.firstComment ?? null,
        contentType: input.contentType ?? "post",
        platformOptions: (input.platformOptions ?? {}) as object,
        title: input.title ?? null,
        status: input.status as never,
        approvalNote: input.approvalNote ?? null,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
        postChannels: {
          create: input.channels.map((c) => ({
            channelId: c.channelId,
            perChannelCaption: c.perChannelCaption ?? null,
            status: input.status as never,
          })),
        },
      } as never,
    });
    const hydrated = await this.getPost(input.workspaceId, created.id);
    if (!hydrated) throw new Error("Failed to load created post");
    return hydrated;
  },

  async updatePost(
    workspaceId: string,
    postId: string,
    patch: {
      caption?: string;
      mediaUrls?: PostRecord["mediaUrls"];
      firstComment?: string | null;
      contentType?: PostRecord["contentType"];
      platformOptions?: PlatformOptionsMap;
      title?: string | null;
      status?: PostStatus;
      approvalNote?: string | null;
      scheduledAt?: string | null;
      publishedAt?: string | null;
      channels?: Array<{ channelId: string; perChannelCaption?: string | null }>;
    }
  ): Promise<PostWithRelations | null> {
    const now = new Date().toISOString();

    const existing = await this.getPost(workspaceId, postId);
    if (!existing) return null;
    await prisma.post.update({
      where: { id: postId },
      data: {
        caption: patch.caption,
        mediaUrls: patch.mediaUrls ? (patch.mediaUrls as unknown as object[]) : undefined,
        firstComment: patch.firstComment,
        contentType: patch.contentType,
        platformOptions: patch.platformOptions ? (patch.platformOptions as object) : undefined,
        title: patch.title,
        status: patch.status as never,
        approvalNote: patch.approvalNote,
        scheduledAt:
          patch.scheduledAt !== undefined
            ? patch.scheduledAt
              ? new Date(patch.scheduledAt)
              : null
            : undefined,
        publishedAt:
          patch.publishedAt !== undefined
            ? patch.publishedAt
              ? new Date(patch.publishedAt)
              : null
            : undefined,
      } as never,
    });
    if (patch.channels) {
      await prisma.postChannel.deleteMany({ where: { postId } });
      await prisma.postChannel.createMany({
        data: patch.channels.map((c) => ({
          postId,
          channelId: c.channelId,
          perChannelCaption: c.perChannelCaption ?? null,
          status: patch.status ?? existing.status,
        })),
      });
    } else if (patch.status) {
      await prisma.postChannel.updateMany({
        where: { postId },
        data: { status: patch.status },
      });
    }
    return this.getPost(workspaceId, postId);
  },

  async deletePost(workspaceId: string, postId: string): Promise<boolean> {
    const existing = await this.getPost(workspaceId, postId);
    if (!existing) return false;
    await prisma.post.delete({ where: { id: postId } });
    return true;
  },

  async listDuePosts(nowIso = new Date().toISOString()): Promise<PostWithRelations[]> {
    const rows = await prisma.post.findMany({
      where: {
        status: { in: ["scheduled", "queued"] },
        scheduledAt: { lte: new Date(nowIso) },
      },
      include: {
        postChannels: {
          include: { channel: true, publishLogs: true },
        },
      },
    });
    return rows.map((p) => ({
      id: p.id,
      workspaceId: p.workspaceId,
      caption: p.caption,
      mediaUrls: (p.mediaUrls ?? []) as unknown as PostRecord["mediaUrls"],
      firstComment: p.firstComment,
      contentType: p.contentType as PostRecord["contentType"],
      platformOptions: ((p as unknown as { platformOptions?: PlatformOptionsMap }).platformOptions ??
        {}) as PlatformOptionsMap,
      title: p.title,
      status: p.status as PostStatus,
      approvalNote: p.approvalNote,
      scheduledAt: p.scheduledAt ? p.scheduledAt.toISOString() : null,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      createdBy: p.createdBy,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      postChannels: p.postChannels.map((pc) => ({
        id: pc.id,
        postId: pc.postId,
        channelId: pc.channelId,
        perChannelCaption: pc.perChannelCaption,
        platformPostId: pc.platformPostId,
        platformPostUrl: pc.platformPostUrl,
        status: pc.status,
        errorMessage: pc.errorMessage,
        retryCount: pc.retryCount,
        updatedAt: pc.updatedAt.toISOString(),
        channel: pc.channel
          ? {
              ...pc.channel,
              metadata: (pc.channel.metadata ?? {}) as ChannelRecord["metadata"],
              tokenExpiresAt: pc.channel.tokenExpiresAt
                ? pc.channel.tokenExpiresAt.toISOString()
                : null,
              createdAt: pc.channel.createdAt.toISOString(),
              updatedAt: pc.channel.updatedAt.toISOString(),
            }
          : undefined,
      })),
    }));
  },

  async updatePostChannelState(
    postChannelId: string,
    patch: Partial<
      Pick<
        PostChannelRecord,
        "status" | "platformPostId" | "platformPostUrl" | "errorMessage" | "retryCount"
      >
    >
  ): Promise<void> {
    await prisma.postChannel.update({
      where: { id: postChannelId },
      data: patch,
    });
  },

  async addPublishLog(input: {
    postChannelId: string;
    status: string;
    response: Record<string, unknown> | null;
    error: string | null;
  }): Promise<PublishLogRecord> {
    const now = new Date().toISOString();
    const created = await prisma.publishLog.create({
      data: {
        postChannelId: input.postChannelId,
        status: input.status,
        response: (input.response ?? undefined) as object | undefined,
        error: input.error,
      },
    });
    return {
      ...created,
      response: (created.response ?? null) as Record<string, unknown> | null,
      createdAt: created.createdAt.toISOString(),
    };
  },

  // ---------------- API KEYS & USAGE LOGS ----------------
  async listApiKeys(workspaceId: string): Promise<ApiKeyRecord[]> {
    const rows = await prisma.apiKey.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      ...r,
      scopes: (r.scopes ?? []) as ApiKeyRecord["scopes"],
      platformScopes: ((r as unknown as { platformScopes?: ApiKeyRecord["platformScopes"] })
        .platformScopes ?? ["*"]) as ApiKeyRecord["platformScopes"],
      allowedChannelIds: ((r as unknown as { allowedChannelIds?: string[] })
        .allowedChannelIds ?? []) as string[],
      lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    const r = await prisma.apiKey.findUnique({ where: { keyHash } });
    if (!r) return null;
    return {
      ...r,
      scopes: (r.scopes ?? []) as ApiKeyRecord["scopes"],
      platformScopes: ((r as unknown as { platformScopes?: ApiKeyRecord["platformScopes"] })
        .platformScopes ?? ["*"]) as ApiKeyRecord["platformScopes"],
      allowedChannelIds: ((r as unknown as { allowedChannelIds?: string[] })
        .allowedChannelIds ?? []) as string[],
      lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
      expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  },

  async createApiKey(
    input: Omit<ApiKeyRecord, "id" | "createdAt" | "lastUsedAt">
  ): Promise<ApiKeyRecord> {
    const now = new Date().toISOString();
    const created = await prisma.apiKey.create({
      data: {
        workspaceId: input.workspaceId,
        name: input.name,
        keyPrefix: input.keyPrefix,
        keyHash: input.keyHash,
        scopes: input.scopes as unknown as string[],
        platformScopes: input.platformScopes as unknown as string[],
        allowedChannelIds: input.allowedChannelIds as unknown as string[],
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        isActive: input.isActive,
      } as never,
    });
    return {
      ...created,
      scopes: (created.scopes ?? []) as ApiKeyRecord["scopes"],
      platformScopes: ((created as unknown as { platformScopes?: ApiKeyRecord["platformScopes"] })
        .platformScopes ?? input.platformScopes) as ApiKeyRecord["platformScopes"],
      allowedChannelIds: ((created as unknown as { allowedChannelIds?: string[] })
        .allowedChannelIds ?? input.allowedChannelIds) as string[],
      lastUsedAt: created.lastUsedAt ? created.lastUsedAt.toISOString() : null,
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async updateApiKey(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        ApiKeyRecord,
        | "name"
        | "keyPrefix"
        | "keyHash"
        | "scopes"
        | "platformScopes"
        | "allowedChannelIds"
        | "isActive"
        | "lastUsedAt"
        | "expiresAt"
      >
    >
  ): Promise<ApiKeyRecord | null> {
    const existing = await prisma.apiKey.findFirst({ where: { id, workspaceId } });
    if (!existing) return null;
    const updated = await prisma.apiKey.update({
      where: { id },
      data: {
        ...patch,
        scopes: patch.scopes ? (patch.scopes as unknown as string[]) : undefined,
        platformScopes: patch.platformScopes
          ? (patch.platformScopes as unknown as string[])
          : undefined,
        allowedChannelIds: patch.allowedChannelIds
          ? (patch.allowedChannelIds as unknown as string[])
          : undefined,
        lastUsedAt: patch.lastUsedAt ? new Date(patch.lastUsedAt) : undefined,
        expiresAt:
          patch.expiresAt !== undefined
            ? patch.expiresAt
              ? new Date(patch.expiresAt)
              : null
            : undefined,
      } as never,
    });
    return {
      ...updated,
      scopes: (updated.scopes ?? []) as ApiKeyRecord["scopes"],
      platformScopes: ((updated as unknown as { platformScopes?: ApiKeyRecord["platformScopes"] })
        .platformScopes ?? ["*"]) as ApiKeyRecord["platformScopes"],
      allowedChannelIds: ((updated as unknown as { allowedChannelIds?: string[] })
        .allowedChannelIds ?? []) as string[],
      lastUsedAt: updated.lastUsedAt ? updated.lastUsedAt.toISOString() : null,
      expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  },

  async recordApiKeyUsage(input: Omit<ApiKeyUsageLogRecord, "id" | "createdAt">): Promise<void> {
    const now = new Date().toISOString();
    await prisma.$transaction([
      prisma.apiKey.update({
        where: { id: input.apiKeyId },
        data: { lastUsedAt: new Date(now) },
      }),
      prisma.apiKeyUsageLog.create({
        data: {
          apiKeyId: input.apiKeyId,
          endpoint: input.endpoint,
          method: input.method,
          statusCode: input.statusCode,
          ip: input.ip,
        },
      }),
    ]);
  },

  async listApiKeyUsageLogs(workspaceId: string, limit = 50): Promise<ApiKeyUsageLogRecord[]> {
    const rows = await prisma.apiKeyUsageLog.findMany({
      where: { apiKey: { workspaceId } },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  // ---------------- WEBHOOKS & DELIVERIES ----------------
  async listWebhooks(
    workspaceId: string
  ): Promise<Array<WebhookRecord & { deliveries: WebhookDeliveryRecord[] }>> {
    const rows = await prisma.webhook.findMany({
      where: { workspaceId },
      include: {
        deliveries: { orderBy: { createdAt: "desc" }, take: 30 },
      },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((w) => ({
      ...w,
      events: (w.events ?? []) as WebhookRecord["events"],
      platformsFilter: ((w as unknown as { platformsFilter?: WebhookRecord["platformsFilter"] })
        .platformsFilter ?? []) as WebhookRecord["platformsFilter"],
      contentTypesFilter: ((
        w as unknown as { contentTypesFilter?: WebhookRecord["contentTypesFilter"] }
      ).contentTypesFilter ?? []) as WebhookRecord["contentTypesFilter"],
      channelIdsFilter: ((w as unknown as { channelIdsFilter?: string[] }).channelIdsFilter ??
        []) as string[],
      customHeaders: (w.customHeaders ?? {}) as Record<string, string>,
      createdAt: w.createdAt.toISOString(),
      deliveries: w.deliveries.map((d) => ({
        ...d,
        payload: (d.payload ?? {}) as Record<string, unknown>,
        createdAt: d.createdAt.toISOString(),
      })),
    }));
  },

  async getWebhook(workspaceId: string, webhookId: string): Promise<WebhookRecord | null> {
    const w = await prisma.webhook.findFirst({ where: { id: webhookId, workspaceId } });
    if (!w) return null;
    return {
      ...w,
      events: (w.events ?? []) as WebhookRecord["events"],
      platformsFilter: ((w as unknown as { platformsFilter?: WebhookRecord["platformsFilter"] })
        .platformsFilter ?? []) as WebhookRecord["platformsFilter"],
      contentTypesFilter: ((
        w as unknown as { contentTypesFilter?: WebhookRecord["contentTypesFilter"] }
      ).contentTypesFilter ?? []) as WebhookRecord["contentTypesFilter"],
      channelIdsFilter: ((w as unknown as { channelIdsFilter?: string[] }).channelIdsFilter ??
        []) as string[],
      customHeaders: (w.customHeaders ?? {}) as Record<string, string>,
      createdAt: w.createdAt.toISOString(),
    };
  },

  async createWebhook(input: Omit<WebhookRecord, "id" | "createdAt">): Promise<WebhookRecord> {
    const now = new Date().toISOString();
    const created = await prisma.webhook.create({
      data: {
        workspaceId: input.workspaceId,
        url: input.url,
        description: input.description,
        events: input.events as unknown as string[],
        platformsFilter: input.platformsFilter as unknown as string[],
        contentTypesFilter: input.contentTypesFilter as unknown as string[],
        channelIdsFilter: input.channelIdsFilter as unknown as string[],
        customHeaders: input.customHeaders as object,
        secret: input.secret,
        isActive: input.isActive,
      } as never,
    });
    return {
      ...created,
      events: (created.events ?? []) as WebhookRecord["events"],
      platformsFilter: input.platformsFilter,
      contentTypesFilter: input.contentTypesFilter,
      channelIdsFilter: input.channelIdsFilter,
      customHeaders: (created.customHeaders ?? {}) as Record<string, string>,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async updateWebhook(
    workspaceId: string,
    webhookId: string,
    patch: Partial<
      Pick<
        WebhookRecord,
        | "url"
        | "description"
        | "events"
        | "platformsFilter"
        | "contentTypesFilter"
        | "channelIdsFilter"
        | "customHeaders"
        | "isActive"
        | "secret"
      >
    >
  ): Promise<WebhookRecord | null> {
    const existing = await this.getWebhook(workspaceId, webhookId);
    if (!existing) return null;
    const updated = await prisma.webhook.update({
      where: { id: webhookId },
      data: {
        url: patch.url,
        description: patch.description,
        isActive: patch.isActive,
        secret: patch.secret,
        events: patch.events ? (patch.events as unknown as string[]) : undefined,
        platformsFilter: patch.platformsFilter
          ? (patch.platformsFilter as unknown as string[])
          : undefined,
        contentTypesFilter: patch.contentTypesFilter
          ? (patch.contentTypesFilter as unknown as string[])
          : undefined,
        channelIdsFilter: patch.channelIdsFilter
          ? (patch.channelIdsFilter as unknown as string[])
          : undefined,
        customHeaders: patch.customHeaders ? (patch.customHeaders as object) : undefined,
      } as never,
    });
    return {
      ...updated,
      events: (updated.events ?? []) as WebhookRecord["events"],
      platformsFilter: patch.platformsFilter ?? existing.platformsFilter,
      contentTypesFilter: patch.contentTypesFilter ?? existing.contentTypesFilter,
      channelIdsFilter: patch.channelIdsFilter ?? existing.channelIdsFilter,
      customHeaders: (updated.customHeaders ?? {}) as Record<string, string>,
      createdAt: updated.createdAt.toISOString(),
    };
  },

  async deleteWebhook(workspaceId: string, webhookId: string): Promise<boolean> {
    const existing = await this.getWebhook(workspaceId, webhookId);
    if (!existing) return false;
    await prisma.webhook.delete({ where: { id: webhookId } });
    return true;
  },

  async addWebhookDelivery(
    input: Omit<WebhookDeliveryRecord, "id" | "createdAt">
  ): Promise<WebhookDeliveryRecord> {
    const now = new Date().toISOString();
    const created = await prisma.webhookDelivery.create({
      data: {
        webhookId: input.webhookId,
        event: input.event,
        payload: input.payload as object,
        statusCode: input.statusCode,
        response: input.response,
        durationMs: input.durationMs,
        retryCount: input.retryCount,
      },
    });
    return {
      ...created,
      payload: (created.payload ?? {}) as Record<string, unknown>,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async getWebhookDelivery(
    workspaceId: string,
    webhookId: string,
    deliveryId: string
  ): Promise<WebhookDeliveryRecord | null> {
    const d = await prisma.webhookDelivery.findFirst({
      where: { id: deliveryId, webhookId, webhook: { workspaceId } },
    });
    if (!d) return null;
    return {
      ...d,
      payload: (d.payload ?? {}) as Record<string, unknown>,
      createdAt: d.createdAt.toISOString(),
    };
  },

  async clearWebhookDeliveries(workspaceId: string, webhookId: string): Promise<boolean> {
    const existing = await this.getWebhook(workspaceId, webhookId);
    if (!existing) return false;
    await prisma.webhookDelivery.deleteMany({ where: { webhookId } });
    return true;
  },

  // ---------------- INBOUND WEBHOOKS ----------------
  async listInboundWebhooks(workspaceId: string): Promise<InboundWebhookRecord[]> {
    const rows = await prisma.inboundWebhook.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      ...r,
      defaultChannelIds: (r.defaultChannelIds ?? []) as string[],
      defaultMode: r.defaultMode as InboundWebhookRecord["defaultMode"],
      defaultContentType: ((r as unknown as { defaultContentType?: InboundWebhookRecord["defaultContentType"] })
        .defaultContentType ?? "post") as InboundWebhookRecord["defaultContentType"],
      presetPlatformOptions: ((r as unknown as { presetOptions?: PlatformOptionsMap })
        .presetOptions ?? {}) as PlatformOptionsMap,
      lastTriggeredAt: r.lastTriggeredAt ? r.lastTriggeredAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async findInboundWebhookByToken(token: string): Promise<InboundWebhookRecord | null> {
    const r = await prisma.inboundWebhook.findUnique({ where: { token } });
    if (!r) return null;
    return {
      ...r,
      defaultChannelIds: (r.defaultChannelIds ?? []) as string[],
      defaultMode: r.defaultMode as InboundWebhookRecord["defaultMode"],
      defaultContentType: ((r as unknown as { defaultContentType?: InboundWebhookRecord["defaultContentType"] })
        .defaultContentType ?? "post") as InboundWebhookRecord["defaultContentType"],
      presetPlatformOptions: ((r as unknown as { presetOptions?: PlatformOptionsMap })
        .presetOptions ?? {}) as PlatformOptionsMap,
      lastTriggeredAt: r.lastTriggeredAt ? r.lastTriggeredAt.toISOString() : null,
      createdAt: r.createdAt.toISOString(),
    };
  },

  async createInboundWebhook(
    input: Omit<InboundWebhookRecord, "id" | "triggerCount" | "lastTriggeredAt" | "createdAt">
  ): Promise<InboundWebhookRecord> {
    const now = new Date().toISOString();
    const created = await prisma.inboundWebhook.create({
      data: {
        workspaceId: input.workspaceId,
        name: input.name,
        token: input.token,
        defaultChannelIds: input.defaultChannelIds as unknown as string[],
        defaultMode: input.defaultMode,
        defaultContentType: input.defaultContentType,
        presetOptions: input.presetPlatformOptions as object,
        isActive: input.isActive,
      } as never,
    });
    return {
      ...created,
      defaultChannelIds: (created.defaultChannelIds ?? []) as string[],
      defaultMode: created.defaultMode as InboundWebhookRecord["defaultMode"],
      defaultContentType: input.defaultContentType,
      presetPlatformOptions: input.presetPlatformOptions,
      lastTriggeredAt: null,
      createdAt: created.createdAt.toISOString(),
    };
  },

  async updateInboundWebhook(
    workspaceId: string,
    id: string,
    patch: Partial<
      Pick<
        InboundWebhookRecord,
        "name" | "defaultChannelIds" | "defaultMode" | "defaultContentType" | "presetPlatformOptions" | "isActive"
      >
    >
  ): Promise<InboundWebhookRecord | null> {
    const existing = await prisma.inboundWebhook.findFirst({ where: { id, workspaceId } });
    if (!existing) return null;
    const updated = await prisma.inboundWebhook.update({
      where: { id },
      data: {
        name: patch.name,
        defaultChannelIds: patch.defaultChannelIds
          ? (patch.defaultChannelIds as unknown as string[])
          : undefined,
        defaultMode: patch.defaultMode,
        defaultContentType: patch.defaultContentType,
        presetOptions: patch.presetPlatformOptions
          ? (patch.presetPlatformOptions as object)
          : undefined,
        isActive: patch.isActive,
      } as never,
    });
    return {
      ...updated,
      defaultChannelIds: (updated.defaultChannelIds ?? []) as string[],
      defaultMode: updated.defaultMode as InboundWebhookRecord["defaultMode"],
      defaultContentType:
        patch.defaultContentType ??
        (((updated as unknown as { defaultContentType?: InboundWebhookRecord["defaultContentType"] })
          .defaultContentType ?? "post") as InboundWebhookRecord["defaultContentType"]),
      presetPlatformOptions:
        patch.presetPlatformOptions ??
        (((updated as unknown as { presetOptions?: PlatformOptionsMap }).presetOptions ??
          {}) as PlatformOptionsMap),
      lastTriggeredAt: updated.lastTriggeredAt ? updated.lastTriggeredAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    };
  },

  async deleteInboundWebhook(workspaceId: string, id: string): Promise<boolean> {
    const existing = await prisma.inboundWebhook.findFirst({ where: { id, workspaceId } });
    if (!existing) return false;
    await prisma.inboundWebhook.delete({ where: { id } });
    return true;
  },

  async recordInboundTrigger(id: string): Promise<void> {
    const now = new Date().toISOString();
    await prisma.inboundWebhook.update({
      where: { id },
      data: { triggerCount: { increment: 1 }, lastTriggeredAt: new Date(now) },
    });
  },

  // ---------------- INBOX (COMMENTS & MESSAGES) ----------------
  async listComments(workspaceId: string, channelId?: string): Promise<CommentRecord[]> {
    const rows = await prisma.comment.findMany({
      where: { workspaceId, channelId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createComment(input: Omit<CommentRecord, "id" | "createdAt">): Promise<CommentRecord> {
    const now = new Date().toISOString();
    const created = await prisma.comment.create({
      data: {
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        platformPostId: input.platformPostId,
        platformCommentId: input.platformCommentId,
        parentId: input.parentId ?? null,
        author: input.author,
        text: input.text,
      },
    });
    return { ...created, createdAt: created.createdAt.toISOString() };
  },

  async listMessages(workspaceId: string, channelId?: string): Promise<MessageRecord[]> {
    const rows = await prisma.message.findMany({
      where: { workspaceId, channelId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({
      ...r,
      direction: r.direction as MessageRecord["direction"],
      createdAt: r.createdAt.toISOString(),
    }));
  },

  async createMessage(input: Omit<MessageRecord, "id" | "createdAt">): Promise<MessageRecord> {
    const now = new Date().toISOString();
    const created = await prisma.message.create({ data: input });
    return {
      ...created,
      direction: created.direction as MessageRecord["direction"],
      createdAt: created.createdAt.toISOString(),
    };
  },

  async markMessageRead(workspaceId: string, messageId: string): Promise<void> {
    await prisma.message.updateMany({
      where: { id: messageId, workspaceId },
      data: { isRead: true },
    });
  },

  // ---------------- ANALYTICS METRICS ----------------
  async listChannelMetrics(workspaceId: string, channelId?: string): Promise<ChannelMetricRecord[]> {
    const rows = await prisma.channelMetric.findMany({
      where: { channel: { workspaceId, id: channelId } },
      orderBy: { collectedAt: "asc" },
    });
    return rows.map((r) => ({ ...r, collectedAt: r.collectedAt.toISOString() }));
  },

  async listPostMetrics(workspaceId: string): Promise<PostMetricRecord[]> {
    const rows = await prisma.postMetric.findMany({
      where: { postChannel: { post: { workspaceId } } },
      orderBy: { collectedAt: "desc" },
    });
    return rows.map((r) => ({ ...r, collectedAt: r.collectedAt.toISOString() }));
  },

  async syncWorkspaceMetrics(workspaceId: string): Promise<{ syncedChannels: number; syncedPosts: number }> {
    const now = new Date().toISOString();
    const todayPrefix = now.slice(0, 10);

    const channels = await prisma.channel.findMany({ where: { workspaceId } });
    for (const ch of channels) {
      const reach = Math.round(2500 + Math.random() * 9000);
      const impressions = Math.round(reach * 1.45);
      await prisma.channelMetric.create({
        data: {
          channelId: ch.id,
          followers: 5000,
          reach,
          impressions,
          engagement: Math.round(reach * 0.058),
          clicks: Math.round(reach * 0.024),
          views: Math.round(impressions * 0.65),
        },
      });
    }
    return { syncedChannels: channels.length, syncedPosts: 0 };
  },

  // ---------------- MEDIA ASSETS ----------------
  async addMediaAsset(input: Omit<MediaAssetRecord, "id" | "createdAt">): Promise<MediaAssetRecord> {
    const now = new Date().toISOString();
    const created = await prisma.mediaAsset.create({ data: input });
    return { ...created, createdAt: created.createdAt.toISOString() };
  },

  async listMediaAssets(workspaceId: string): Promise<MediaAssetRecord[]> {
    const rows = await prisma.mediaAsset.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async getMediaAsset(workspaceId: string, assetId: string): Promise<MediaAssetRecord | null> {
    const r = await prisma.mediaAsset.findFirst({ where: { id: assetId, workspaceId } });
    if (!r) return null;
    return { ...r, createdAt: r.createdAt.toISOString() };
  },

  async updateMediaAsset(
    workspaceId: string,
    assetId: string,
    patch: Partial<Pick<MediaAssetRecord, "folder" | "filename">>
  ): Promise<MediaAssetRecord | null> {
    const existing = await this.getMediaAsset(workspaceId, assetId);
    if (!existing) return null;
    const updated = await prisma.mediaAsset.update({ where: { id: assetId }, data: patch });
    return { ...updated, createdAt: updated.createdAt.toISOString() };
  },

  async deleteMediaAsset(workspaceId: string, assetId: string): Promise<boolean> {
    const existing = await this.getMediaAsset(workspaceId, assetId);
    if (!existing) return false;
    await prisma.mediaAsset.delete({ where: { id: assetId } });
    return true;
  },
};
