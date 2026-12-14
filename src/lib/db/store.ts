import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";
import { generateId, isMockMode } from "@/lib/utils";
import { prisma } from "./prisma";
import { buildDefaultSeedDatabase } from "./seed-data";
import type {
  ApiKeyRecord,
  ApiKeyUsageLogRecord,
  ChannelMetricRecord,
  ChannelRecord,
  CommentRecord,
  InboundWebhookRecord,
  MediaAssetRecord,
  MessageRecord,
  MockDatabase,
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

const DATA_DIR = path.join(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "mock-db.json");

function normalizeMockDb(rawDb: Partial<MockDatabase>): MockDatabase {
  const defaults = buildDefaultSeedDatabase();
  return {
    users: rawDb.users ?? defaults.users,
    workspaces: rawDb.workspaces ?? defaults.workspaces,
    workspaceMembers: rawDb.workspaceMembers ?? defaults.workspaceMembers,
    channels: rawDb.channels ?? defaults.channels,
    posts: (rawDb.posts ?? defaults.posts).map((p) => ({
      ...p,
      platformOptions: p.platformOptions ?? {},
      approvalNote: p.approvalNote ?? null,
    })),
    postChannels: rawDb.postChannels ?? defaults.postChannels,
    publishLogs: rawDb.publishLogs ?? defaults.publishLogs,
    apiKeys: (rawDb.apiKeys ?? defaults.apiKeys).map((k) => ({
      ...k,
      platformScopes: k.platformScopes ?? ["*"],
      allowedChannelIds: k.allowedChannelIds ?? [],
    })),
    apiKeyUsageLogs: rawDb.apiKeyUsageLogs ?? defaults.apiKeyUsageLogs,
    webhooks: (rawDb.webhooks ?? defaults.webhooks).map((w) => ({
      ...w,
      description: w.description ?? null,
      platformsFilter: w.platformsFilter ?? [],
      contentTypesFilter: w.contentTypesFilter ?? [],
      channelIdsFilter: w.channelIdsFilter ?? [],
      customHeaders: w.customHeaders ?? {},
    })),
    webhookDeliveries: (rawDb.webhookDeliveries ?? defaults.webhookDeliveries).map((d) => ({
      ...d,
      durationMs: d.durationMs ?? null,
    })),
    inboundWebhooks: (rawDb.inboundWebhooks ?? defaults.inboundWebhooks).map((iw) => ({
      ...iw,
      defaultContentType: iw.defaultContentType ?? "post",
      presetPlatformOptions: iw.presetPlatformOptions ?? {},
    })),
    comments: rawDb.comments ?? defaults.comments,
    messages: rawDb.messages ?? defaults.messages,
    postMetrics: rawDb.postMetrics ?? defaults.postMetrics,
    channelMetrics: rawDb.channelMetrics ?? defaults.channelMetrics,
    mediaAssets: rawDb.mediaAssets ?? defaults.mediaAssets,
    passwordResetTokens: rawDb.passwordResetTokens ?? [],
  };
}

function ensureMockDb(): MockDatabase {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const seed = buildDefaultSeedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  const raw = fs.readFileSync(DB_FILE, "utf8");
  try {
    return normalizeMockDb(JSON.parse(raw) as Partial<MockDatabase>);
  } catch {
    const seed = buildDefaultSeedDatabase();
    fs.writeFileSync(DB_FILE, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
}

function saveMockDb(db: MockDatabase): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
}

export function resetMockDbWithSeed(): MockDatabase {
  const seed = buildDefaultSeedDatabase();
  saveMockDb(seed);
  return seed;
}

function hydratePost(db: MockDatabase, post: PostRecord): PostWithRelations {
  const postChannels = db.postChannels
    .filter((pc) => pc.postId === post.id)
    .map((pc) => ({
      ...pc,
      channel: db.channels.find((c) => c.id === pc.channelId),
      publishLogs: db.publishLogs
        .filter((l) => l.postChannelId === pc.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    }));
  return { ...post, postChannels };
}

/**
 * Dual-mode workspace-scoped repository.
 * Defaults to persistent JSON mock storage when MOCK_MODE !== "false",
 * and delegates to PostgreSQL + Prisma when MOCK_MODE === "false".
 */
export const store = {
  // ---------------- USERS & WORKSPACES ----------------
  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
    }
    const u = await prisma.user.findUnique({ where: { email: normalized } });
    if (!u) return null;
    return {
      ...u,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  },

  async findUserById(id: string): Promise<UserRecord | null> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.users.find((u) => u.id === id) ?? null;
    }
    const u = await prisma.user.findUnique({ where: { id } });
    if (!u) return null;
    return {
      ...u,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  },

  async findUserByGoogleId(googleId: string): Promise<UserRecord | null> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.users.find((u) => u.googleId === googleId) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return null;
      db.users[idx] = {
        ...db.users[idx],
        googleId,
        ...(avatarUrl ? { avatarUrl } : {}),
        updatedAt: new Date().toISOString(),
      };
      saveMockDb(db);
      return db.users[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const list = db.passwordResetTokens ?? [];
      const record: PasswordResetTokenRecord = {
        id: generateId("prt"),
        userId,
        tokenHash,
        expiresAt,
        usedAt: null,
        createdAt: now,
      };
      list.push(record);
      db.passwordResetTokens = list;
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const found = (db.passwordResetTokens ?? []).find(
        (t) =>
          t.tokenHash === tokenHash &&
          !t.usedAt &&
          new Date(t.expiresAt).getTime() > nowMs
      );
      return found ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      db.passwordResetTokens = (db.passwordResetTokens ?? []).map((t) =>
        t.id === tokenId || (t.userId === userId && !t.usedAt) ? { ...t, usedAt: now } : t
      );
      saveMockDb(db);
      return;
    }
    await prisma.passwordResetToken.updateMany({
      where: {
        OR: [{ id: tokenId }, { userId, usedAt: null }],
      },
      data: { usedAt: new Date(now) },
    });
  },

  async getWorkspaceForUser(userId: string): Promise<WorkspaceRecord | null> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const member = db.workspaceMembers.find((m) => m.userId === userId);
      if (member) {
        return db.workspaces.find((w) => w.id === member.workspaceId) ?? null;
      }
      return db.workspaces.find((w) => w.ownerId === userId) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.workspaces.find((w) => w.id === workspaceId) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const user: UserRecord = {
        id: generateId("usr"),
        email,
        passwordHash: input.passwordHash,
        name: input.name.trim(),
        timezone: input.timezone || "UTC",
        googleId: input.googleId ?? null,
        avatarUrl: input.avatarUrl ?? null,
        createdAt: now,
        updatedAt: now,
      };
      const workspace: WorkspaceRecord = {
        id: generateId("ws"),
        ownerId: user.id,
        name: input.workspaceName?.trim() || `${user.name}'s Workspace`,
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(user);
      db.workspaces.push(workspace);
      db.workspaceMembers.push({
        id: generateId("wm"),
        workspaceId: workspace.id,
        userId: user.id,
        role: "owner",
        createdAt: now,
      });
      saveMockDb(db);
      return { user, workspace };
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return null;
      db.users[idx] = {
        ...db.users[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      saveMockDb(db);
      return db.users[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.workspaces.findIndex((w) => w.id === workspaceId);
      if (idx === -1) return null;
      db.workspaces[idx] = {
        ...db.workspaces[idx],
        name: name.trim(),
        updatedAt: new Date().toISOString(),
      };
      saveMockDb(db);
      return db.workspaces[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.workspaces.findIndex((w) => w.id === workspaceId);
      if (idx === -1) return aiConfig;
      db.workspaces[idx] = {
        ...db.workspaces[idx],
        aiConfig,
        updatedAt: new Date().toISOString(),
      };
      saveMockDb(db);
      return aiConfig;
    }
    const updated = await prisma.workspace.update({
      where: { id: workspaceId },
      data: { aiConfig: aiConfig as object },
    });
    return (updated.aiConfig ?? {}) as WorkspaceAiConfig;
  },

  async deleteUserAndWorkspace(userId: string, workspaceId: string): Promise<void> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const postIds = db.posts.filter((p) => p.workspaceId === workspaceId).map((p) => p.id);
      const pcIds = db.postChannels.filter((pc) => postIds.includes(pc.postId)).map((pc) => pc.id);
      const webhookIds = db.webhooks.filter((w) => w.workspaceId === workspaceId).map((w) => w.id);
      const keyIds = db.apiKeys.filter((k) => k.workspaceId === workspaceId).map((k) => k.id);

      db.publishLogs = db.publishLogs.filter((l) => !pcIds.includes(l.postChannelId));
      db.postMetrics = db.postMetrics.filter((m) => !pcIds.includes(m.postChannelId));
      db.postChannels = db.postChannels.filter((pc) => !postIds.includes(pc.postId));
      db.posts = db.posts.filter((p) => p.workspaceId !== workspaceId);
      const chIds = db.channels.filter((c) => c.workspaceId === workspaceId).map((c) => c.id);
      db.channelMetrics = db.channelMetrics.filter((m) => !chIds.includes(m.channelId));
      db.channels = db.channels.filter((c) => c.workspaceId !== workspaceId);
      db.webhookDeliveries = db.webhookDeliveries.filter((d) => !webhookIds.includes(d.webhookId));
      db.webhooks = db.webhooks.filter((w) => w.workspaceId !== workspaceId);
      db.inboundWebhooks = db.inboundWebhooks.filter((w) => w.workspaceId !== workspaceId);
      db.apiKeyUsageLogs = db.apiKeyUsageLogs.filter((l) => !keyIds.includes(l.apiKeyId));
      db.apiKeys = db.apiKeys.filter((k) => k.workspaceId !== workspaceId);
      db.comments = db.comments.filter((c) => c.workspaceId !== workspaceId);
      db.messages = db.messages.filter((m) => m.workspaceId !== workspaceId);
      db.mediaAssets = db.mediaAssets.filter((m) => m.workspaceId !== workspaceId);
      db.workspaceMembers = db.workspaceMembers.filter((m) => m.workspaceId !== workspaceId);
      db.workspaces = db.workspaces.filter((w) => w.id !== workspaceId);
      db.users = db.users.filter((u) => u.id !== userId);
      saveMockDb(db);
      return;
    }
    await prisma.user.delete({ where: { id: userId } });
  },

  // ---------------- TEAM MEMBERS ----------------
  async listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberWithUser[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.workspaceMembers
        .filter((m) => m.workspaceId === workspaceId)
        .map((m) => {
          const u = db.users.find((usr) => usr.id === m.userId);
          return {
            ...m,
            userName: u?.name || "Team Member",
            userEmail: u?.email || "member@unknown",
          };
        });
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      let user = db.users.find((u) => u.email.toLowerCase() === email);
      if (!user) {
        user = {
          id: generateId("usr"),
          email,
          passwordHash: bcrypt.hashSync("TempInvite123!", 10),
          name: input.name.trim() || email.split("@")[0],
          timezone: "UTC",
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(user);
      }
      const existingIdx = db.workspaceMembers.findIndex(
        (m) => m.workspaceId === input.workspaceId && m.userId === user!.id
      );
      if (existingIdx !== -1) {
        db.workspaceMembers[existingIdx].role = input.role;
        saveMockDb(db);
        return {
          ...db.workspaceMembers[existingIdx],
          userName: user.name,
          userEmail: user.email,
        };
      }
      const member = {
        id: generateId("wm"),
        workspaceId: input.workspaceId,
        userId: user.id,
        role: input.role,
        createdAt: now,
      };
      db.workspaceMembers.push(member);
      saveMockDb(db);
      return { ...member, userName: user.name, userEmail: user.email };
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.workspaceMembers.findIndex(
        (m) => m.id === memberId && m.workspaceId === workspaceId
      );
      if (idx === -1) return null;
      db.workspaceMembers[idx].role = role;
      saveMockDb(db);
      const u = db.users.find((usr) => usr.id === db.workspaceMembers[idx].userId);
      return {
        ...db.workspaceMembers[idx],
        userName: u?.name || "Member",
        userEmail: u?.email || "",
      };
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.workspaceMembers.findIndex(
        (m) => m.id === memberId && m.workspaceId === workspaceId
      );
      if (idx === -1) return false;
      if (db.workspaceMembers[idx].role === "owner") return false;
      db.workspaceMembers.splice(idx, 1);
      saveMockDb(db);
      return true;
    }
    const existing = await prisma.workspaceMember.findFirst({
      where: { id: memberId, workspaceId },
    });
    if (!existing || existing.role === "owner") return false;
    await prisma.workspaceMember.delete({ where: { id: memberId } });
    return true;
  },

  // ---------------- CHANNELS ----------------
  async listChannels(workspaceId: string): Promise<ChannelRecord[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.channels
        .filter((c) => c.workspaceId === workspaceId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.channels.find((c) => c.id === channelId && c.workspaceId === workspaceId) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const existingIdx = db.channels.findIndex(
        (c) =>
          c.workspaceId === input.workspaceId &&
          c.platform === input.platform &&
          c.platformUserId === input.platformUserId
      );
      if (existingIdx !== -1) {
        db.channels[existingIdx] = {
          ...db.channels[existingIdx],
          ...input,
          metadata: {
            ...db.channels[existingIdx].metadata,
            ...input.metadata,
          },
          updatedAt: now,
        };
        saveMockDb(db);
        return db.channels[existingIdx];
      }
      const created: ChannelRecord = {
        ...input,
        id: generateId("ch"),
        createdAt: now,
        updatedAt: now,
      };
      db.channels.push(created);
      saveMockDb(db);
      return created;
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.channels.findIndex(
        (c) => c.id === channelId && c.workspaceId === workspaceId
      );
      if (idx === -1) return null;
      db.channels[idx] = {
        ...db.channels[idx],
        ...patch,
        metadata: patch.metadata
          ? { ...db.channels[idx].metadata, ...patch.metadata }
          : db.channels[idx].metadata,
        updatedAt: new Date().toISOString(),
      };
      saveMockDb(db);
      return db.channels[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.channels.findIndex(
        (c) => c.id === channelId && c.workspaceId === workspaceId
      );
      if (idx === -1) return null;
      const [removed] = db.channels.splice(idx, 1);
      db.postChannels = db.postChannels.filter((pc) => pc.channelId !== channelId);
      db.channelMetrics = db.channelMetrics.filter((m) => m.channelId !== channelId);
      saveMockDb(db);
      return removed;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      let posts = db.posts.filter((p) => p.workspaceId === workspaceId);
      if (filters?.status) {
        posts = posts.filter((p) => p.status === filters.status);
      }
      if (filters?.date) {
        posts = posts.filter((p) => {
          const target = p.scheduledAt || p.publishedAt || p.createdAt;
          return target.slice(0, 10) === filters.date;
        });
      }
      let hydrated = posts.map((p) => hydratePost(db, p));
      if (filters?.channelId) {
        hydrated = hydrated.filter((p) =>
          p.postChannels.some((pc) => pc.channelId === filters.channelId)
        );
      }
      return hydrated.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const post = db.posts.find((p) => p.id === postId && p.workspaceId === workspaceId);
      if (!post) return null;
      return hydratePost(db, post);
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const post: PostRecord = {
        id: generateId("post"),
        workspaceId: input.workspaceId,
        caption: input.caption,
        mediaUrls: input.mediaUrls,
        firstComment: input.firstComment ?? null,
        contentType: input.contentType ?? "post",
        platformOptions: input.platformOptions ?? {},
        title: input.title ?? null,
        status: input.status,
        approvalNote: input.approvalNote ?? null,
        scheduledAt: input.scheduledAt ?? null,
        publishedAt: null,
        createdBy: input.createdBy,
        createdAt: now,
        updatedAt: now,
      };
      db.posts.push(post);
      for (const ch of input.channels) {
        const pc: PostChannelRecord = {
          id: generateId("pc"),
          postId: post.id,
          channelId: ch.channelId,
          perChannelCaption: ch.perChannelCaption ?? null,
          platformPostId: null,
          platformPostUrl: null,
          status: input.status,
          errorMessage: null,
          retryCount: 0,
          updatedAt: now,
        };
        db.postChannels.push(pc);
      }
      saveMockDb(db);
      return hydratePost(db, post);
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.posts.findIndex((p) => p.id === postId && p.workspaceId === workspaceId);
      if (idx === -1) return null;
      const existing = db.posts[idx];
      const nextStatus = patch.status ?? existing.status;
      db.posts[idx] = {
        ...existing,
        caption: patch.caption ?? existing.caption,
        mediaUrls: patch.mediaUrls ?? existing.mediaUrls,
        firstComment: patch.firstComment !== undefined ? patch.firstComment : existing.firstComment,
        contentType: patch.contentType ?? existing.contentType,
        platformOptions: patch.platformOptions ?? existing.platformOptions ?? {},
        title: patch.title !== undefined ? patch.title : existing.title,
        status: nextStatus,
        approvalNote:
          patch.approvalNote !== undefined ? patch.approvalNote : existing.approvalNote,
        scheduledAt: patch.scheduledAt !== undefined ? patch.scheduledAt : existing.scheduledAt,
        publishedAt: patch.publishedAt !== undefined ? patch.publishedAt : existing.publishedAt,
        updatedAt: now,
      };
      if (patch.channels) {
        const oldPcs = db.postChannels.filter((pc) => pc.postId === postId);
        db.postChannels = db.postChannels.filter((pc) => pc.postId !== postId);
        for (const ch of patch.channels) {
          const prev = oldPcs.find((p) => p.channelId === ch.channelId);
          db.postChannels.push({
            id: prev?.id ?? generateId("pc"),
            postId,
            channelId: ch.channelId,
            perChannelCaption: ch.perChannelCaption ?? null,
            platformPostId: prev?.platformPostId ?? null,
            platformPostUrl: prev?.platformPostUrl ?? null,
            status: nextStatus,
            errorMessage: null,
            retryCount: prev?.retryCount ?? 0,
            updatedAt: now,
          });
        }
      } else if (patch.status) {
        db.postChannels = db.postChannels.map((pc) =>
          pc.postId === postId ? { ...pc, status: patch.status!, updatedAt: now } : pc
        );
      }
      saveMockDb(db);
      return hydratePost(db, db.posts[idx]);
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.posts.findIndex((p) => p.id === postId && p.workspaceId === workspaceId);
      if (idx === -1) return false;
      const pcIds = db.postChannels.filter((pc) => pc.postId === postId).map((pc) => pc.id);
      db.publishLogs = db.publishLogs.filter((l) => !pcIds.includes(l.postChannelId));
      db.postMetrics = db.postMetrics.filter((m) => !pcIds.includes(m.postChannelId));
      db.postChannels = db.postChannels.filter((pc) => pc.postId !== postId);
      db.posts.splice(idx, 1);
      saveMockDb(db);
      return true;
    }
    const existing = await this.getPost(workspaceId, postId);
    if (!existing) return false;
    await prisma.post.delete({ where: { id: postId } });
    return true;
  },

  async listDuePosts(nowIso = new Date().toISOString()): Promise<PostWithRelations[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.posts
        .filter(
          (p) =>
            (p.status === "scheduled" || p.status === "queued") &&
            p.scheduledAt &&
            p.scheduledAt <= nowIso
        )
        .map((p) => hydratePost(db, p));
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.postChannels.findIndex((pc) => pc.id === postChannelId);
      if (idx === -1) return;
      db.postChannels[idx] = {
        ...db.postChannels[idx],
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      saveMockDb(db);
      return;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: PublishLogRecord = {
        id: generateId("pl"),
        postChannelId: input.postChannelId,
        status: input.status,
        response: input.response,
        error: input.error,
        createdAt: now,
      };
      db.publishLogs.push(record);
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.apiKeys
        .filter((k) => k.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.apiKeys.find((k) => k.keyHash === keyHash) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: ApiKeyRecord = {
        ...input,
        id: generateId("key"),
        lastUsedAt: null,
        createdAt: now,
      };
      db.apiKeys.push(record);
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.apiKeys.findIndex((k) => k.id === id && k.workspaceId === workspaceId);
      if (idx === -1) return null;
      db.apiKeys[idx] = { ...db.apiKeys[idx], ...patch };
      saveMockDb(db);
      return db.apiKeys[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const keyIdx = db.apiKeys.findIndex((k) => k.id === input.apiKeyId);
      if (keyIdx !== -1) {
        db.apiKeys[keyIdx].lastUsedAt = now;
      }
      db.apiKeyUsageLogs.unshift({
        id: generateId("akl"),
        ...input,
        createdAt: now,
      });
      if (db.apiKeyUsageLogs.length > 500) {
        db.apiKeyUsageLogs = db.apiKeyUsageLogs.slice(0, 500);
      }
      saveMockDb(db);
      return;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const keyIds = new Set(
        db.apiKeys.filter((k) => k.workspaceId === workspaceId).map((k) => k.id)
      );
      return db.apiKeyUsageLogs.filter((l) => keyIds.has(l.apiKeyId)).slice(0, limit);
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.webhooks
        .filter((w) => w.workspaceId === workspaceId)
        .map((w) => ({
          ...w,
          deliveries: db.webhookDeliveries
            .filter((d) => d.webhookId === w.id)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .slice(0, 30),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.webhooks.find((w) => w.id === webhookId && w.workspaceId === workspaceId) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: WebhookRecord = { ...input, id: generateId("wh"), createdAt: now };
      db.webhooks.push(record);
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.webhooks.findIndex(
        (w) => w.id === webhookId && w.workspaceId === workspaceId
      );
      if (idx === -1) return null;
      db.webhooks[idx] = { ...db.webhooks[idx], ...patch };
      saveMockDb(db);
      return db.webhooks[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.webhooks.findIndex(
        (w) => w.id === webhookId && w.workspaceId === workspaceId
      );
      if (idx === -1) return false;
      db.webhooks.splice(idx, 1);
      db.webhookDeliveries = db.webhookDeliveries.filter((d) => d.webhookId !== webhookId);
      saveMockDb(db);
      return true;
    }
    const existing = await this.getWebhook(workspaceId, webhookId);
    if (!existing) return false;
    await prisma.webhook.delete({ where: { id: webhookId } });
    return true;
  },

  async addWebhookDelivery(
    input: Omit<WebhookDeliveryRecord, "id" | "createdAt">
  ): Promise<WebhookDeliveryRecord> {
    const now = new Date().toISOString();
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: WebhookDeliveryRecord = { ...input, id: generateId("whd"), createdAt: now };
      db.webhookDeliveries.unshift(record);
      if (db.webhookDeliveries.length > 500) {
        db.webhookDeliveries = db.webhookDeliveries.slice(0, 500);
      }
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const wh = db.webhooks.find((w) => w.id === webhookId && w.workspaceId === workspaceId);
      if (!wh) return null;
      return (
        db.webhookDeliveries.find((d) => d.id === deliveryId && d.webhookId === webhookId) ?? null
      );
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const wh = db.webhooks.find((w) => w.id === webhookId && w.workspaceId === workspaceId);
      if (!wh) return false;
      db.webhookDeliveries = db.webhookDeliveries.filter((d) => d.webhookId !== webhookId);
      saveMockDb(db);
      return true;
    }
    const existing = await this.getWebhook(workspaceId, webhookId);
    if (!existing) return false;
    await prisma.webhookDelivery.deleteMany({ where: { webhookId } });
    return true;
  },

  // ---------------- INBOUND WEBHOOKS ----------------
  async listInboundWebhooks(workspaceId: string): Promise<InboundWebhookRecord[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.inboundWebhooks
        .filter((w) => w.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.inboundWebhooks.find((w) => w.token === token) ?? null;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: InboundWebhookRecord = {
        ...input,
        id: generateId("whin"),
        triggerCount: 0,
        lastTriggeredAt: null,
        createdAt: now,
      };
      db.inboundWebhooks.unshift(record);
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.inboundWebhooks.findIndex(
        (w) => w.id === id && w.workspaceId === workspaceId
      );
      if (idx === -1) return null;
      db.inboundWebhooks[idx] = { ...db.inboundWebhooks[idx], ...patch };
      saveMockDb(db);
      return db.inboundWebhooks[idx];
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.inboundWebhooks.findIndex(
        (w) => w.id === id && w.workspaceId === workspaceId
      );
      if (idx === -1) return false;
      db.inboundWebhooks.splice(idx, 1);
      saveMockDb(db);
      return true;
    }
    const existing = await prisma.inboundWebhook.findFirst({ where: { id, workspaceId } });
    if (!existing) return false;
    await prisma.inboundWebhook.delete({ where: { id } });
    return true;
  },

  async recordInboundTrigger(id: string): Promise<void> {
    const now = new Date().toISOString();
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.inboundWebhooks.findIndex((w) => w.id === id);
      if (idx === -1) return;
      db.inboundWebhooks[idx].triggerCount += 1;
      db.inboundWebhooks[idx].lastTriggeredAt = now;
      saveMockDb(db);
      return;
    }
    await prisma.inboundWebhook.update({
      where: { id },
      data: { triggerCount: { increment: 1 }, lastTriggeredAt: new Date(now) },
    });
  },

  // ---------------- INBOX (COMMENTS & MESSAGES) ----------------
  async listComments(workspaceId: string, channelId?: string): Promise<CommentRecord[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.comments
        .filter((c) => c.workspaceId === workspaceId && (!channelId || c.channelId === channelId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const rows = await prisma.comment.findMany({
      where: { workspaceId, channelId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async createComment(input: Omit<CommentRecord, "id" | "createdAt">): Promise<CommentRecord> {
    const now = new Date().toISOString();
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: CommentRecord = { ...input, id: generateId("cmt"), createdAt: now };
      db.comments.unshift(record);
      saveMockDb(db);
      return record;
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.messages
        .filter((m) => m.workspaceId === workspaceId && (!channelId || m.channelId === channelId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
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
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: MessageRecord = { ...input, id: generateId("msg"), createdAt: now };
      db.messages.unshift(record);
      saveMockDb(db);
      return record;
    }
    const created = await prisma.message.create({ data: input });
    return {
      ...created,
      direction: created.direction as MessageRecord["direction"],
      createdAt: created.createdAt.toISOString(),
    };
  },

  async markMessageRead(workspaceId: string, messageId: string): Promise<void> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.messages.findIndex(
        (m) => m.id === messageId && m.workspaceId === workspaceId
      );
      if (idx !== -1) {
        db.messages[idx].isRead = true;
        saveMockDb(db);
      }
      return;
    }
    await prisma.message.updateMany({
      where: { id: messageId, workspaceId },
      data: { isRead: true },
    });
  },

  // ---------------- ANALYTICS METRICS ----------------
  async listChannelMetrics(workspaceId: string, channelId?: string): Promise<ChannelMetricRecord[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const allowedIds = new Set(
        db.channels
          .filter((c) => c.workspaceId === workspaceId && (!channelId || c.id === channelId))
          .map((c) => c.id)
      );
      return db.channelMetrics
        .filter((m) => allowedIds.has(m.channelId))
        .sort((a, b) => a.collectedAt.localeCompare(b.collectedAt));
    }
    const rows = await prisma.channelMetric.findMany({
      where: { channel: { workspaceId, id: channelId } },
      orderBy: { collectedAt: "asc" },
    });
    return rows.map((r) => ({ ...r, collectedAt: r.collectedAt.toISOString() }));
  },

  async listPostMetrics(workspaceId: string): Promise<PostMetricRecord[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const postIds = new Set(
        db.posts.filter((p) => p.workspaceId === workspaceId).map((p) => p.id)
      );
      const pcIds = new Set(
        db.postChannels.filter((pc) => postIds.has(pc.postId)).map((pc) => pc.id)
      );
      return db.postMetrics.filter((m) => pcIds.has(m.postChannelId));
    }
    const rows = await prisma.postMetric.findMany({
      where: { postChannel: { post: { workspaceId } } },
      orderBy: { collectedAt: "desc" },
    });
    return rows.map((r) => ({ ...r, collectedAt: r.collectedAt.toISOString() }));
  },

  async syncWorkspaceMetrics(workspaceId: string): Promise<{ syncedChannels: number; syncedPosts: number }> {
    const now = new Date().toISOString();
    const todayPrefix = now.slice(0, 10);
    if (isMockMode()) {
      const db = ensureMockDb();
      const channels = db.channels.filter((c) => c.workspaceId === workspaceId);
      let syncedChannels = 0;
      for (const ch of channels) {
        const existingToday = db.channelMetrics.find(
          (m) => m.channelId === ch.id && m.collectedAt.slice(0, 10) === todayPrefix
        );
        const reach = Math.round(2500 + Math.random() * 9000);
        const impressions = Math.round(reach * 1.45);
        const followers = (ch.metadata.followersCount || 5000) + Math.round(Math.random() * 60);
        if (existingToday) {
          existingToday.reach = reach;
          existingToday.impressions = impressions;
          existingToday.followers = followers;
          existingToday.engagement = Math.round(reach * 0.058);
          existingToday.clicks = Math.round(reach * 0.024);
          existingToday.views = Math.round(impressions * 0.65);
          existingToday.collectedAt = now;
        } else {
          db.channelMetrics.push({
            id: generateId("cm"),
            channelId: ch.id,
            followers,
            reach,
            impressions,
            engagement: Math.round(reach * 0.058),
            clicks: Math.round(reach * 0.024),
            views: Math.round(impressions * 0.65),
            collectedAt: now,
          });
        }
        syncedChannels++;
      }

      const publishedPostIds = new Set(
        db.posts
          .filter((p) => p.workspaceId === workspaceId && p.status === "published")
          .map((p) => p.id)
      );
      const pcs = db.postChannels.filter((pc) => publishedPostIds.has(pc.postId));
      let syncedPosts = 0;
      for (const pc of pcs) {
        const existing = db.postMetrics.find((m) => m.postChannelId === pc.id);
        if (!existing) {
          const reach = Math.round(1800 + Math.random() * 8000);
          db.postMetrics.push({
            id: generateId("pm"),
            postChannelId: pc.id,
            reach,
            impressions: Math.round(reach * 1.38),
            likes: Math.round(reach * 0.05),
            comments: Math.round(reach * 0.005),
            shares: Math.round(reach * 0.01),
            views: Math.round(reach * 0.8),
            clicks: Math.round(reach * 0.03),
            collectedAt: now,
          });
          syncedPosts++;
        }
      }
      saveMockDb(db);
      return { syncedChannels, syncedPosts };
    }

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
    if (isMockMode()) {
      const db = ensureMockDb();
      const record: MediaAssetRecord = { ...input, id: generateId("med"), createdAt: now };
      db.mediaAssets.unshift(record);
      saveMockDb(db);
      return record;
    }
    const created = await prisma.mediaAsset.create({ data: input });
    return { ...created, createdAt: created.createdAt.toISOString() };
  },

  async listMediaAssets(workspaceId: string): Promise<MediaAssetRecord[]> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.mediaAssets
        .filter((m) => m.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const rows = await prisma.mediaAsset.findMany({
      where: { workspaceId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  },

  async getMediaAsset(workspaceId: string, assetId: string): Promise<MediaAssetRecord | null> {
    if (isMockMode()) {
      const db = ensureMockDb();
      return db.mediaAssets.find((m) => m.id === assetId && m.workspaceId === workspaceId) ?? null;
    }
    const r = await prisma.mediaAsset.findFirst({ where: { id: assetId, workspaceId } });
    if (!r) return null;
    return { ...r, createdAt: r.createdAt.toISOString() };
  },

  async updateMediaAsset(
    workspaceId: string,
    assetId: string,
    patch: Partial<Pick<MediaAssetRecord, "folder" | "filename">>
  ): Promise<MediaAssetRecord | null> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.mediaAssets.findIndex(
        (m) => m.id === assetId && m.workspaceId === workspaceId
      );
      if (idx === -1) return null;
      db.mediaAssets[idx] = { ...db.mediaAssets[idx], ...patch };
      saveMockDb(db);
      return db.mediaAssets[idx];
    }
    const existing = await this.getMediaAsset(workspaceId, assetId);
    if (!existing) return null;
    const updated = await prisma.mediaAsset.update({ where: { id: assetId }, data: patch });
    return { ...updated, createdAt: updated.createdAt.toISOString() };
  },

  async deleteMediaAsset(workspaceId: string, assetId: string): Promise<boolean> {
    if (isMockMode()) {
      const db = ensureMockDb();
      const idx = db.mediaAssets.findIndex(
        (m) => m.id === assetId && m.workspaceId === workspaceId
      );
      if (idx === -1) return false;
      db.mediaAssets.splice(idx, 1);
      saveMockDb(db);
      return true;
    }
    const existing = await this.getMediaAsset(workspaceId, assetId);
    if (!existing) return false;
    await prisma.mediaAsset.delete({ where: { id: assetId } });
    return true;
  },
};
