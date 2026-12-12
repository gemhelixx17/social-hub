export type Platform = "instagram" | "facebook" | "threads" | "youtube" | "tiktok";

export const SUPPORTED_PLATFORMS: Platform[] = [
  "instagram",
  "facebook",
  "threads",
  "youtube",
  "tiktok",
];

export type ChannelStatus = "connected" | "expired" | "needs_reconnect";

export type PostStatus =
  | "draft"
  | "scheduled"
  | "queued"
  | "publishing"
  | "published"
  | "failed";

export type ContentType = "post" | "reels" | "story" | "video" | "shorts" | "text";

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";

export type ApiKeyScope =
  | "posts:create"
  | "posts:read"
  | "posts:delete"
  | "comments:create"
  | "comments:read"
  | "channels:read";

export const ALL_API_SCOPES: ApiKeyScope[] = [
  "posts:create",
  "posts:read",
  "posts:delete",
  "comments:create",
  "comments:read",
  "channels:read",
];

export type WebhookEventType =
  | "post.published"
  | "post.failed"
  | "post.scheduled"
  | "comment.received"
  | "channel.disconnected";

export const ALL_WEBHOOK_EVENTS: WebhookEventType[] = [
  "post.published",
  "post.failed",
  "post.scheduled",
  "comment.received",
  "channel.disconnected",
];

export interface WeeklyScheduleSlot {
  days: number[]; // 0=Sun .. 6=Sat
  times: string[]; // HH:mm in user's timezone e.g. ["09:00", "13:00", "19:00"]
}

export interface ChannelMetadata {
  accountType?: "business" | "creator" | "personal" | "page" | "channel";
  linkedFacebookPageId?: string;
  linkedFacebookPageName?: string;
  pageId?: string;
  igBusinessAccountId?: string;
  scheduleSlots?: WeeklyScheduleSlot;
  followersCount?: number;
}

export interface MediaItem {
  url: string;
  type: "image" | "video";
  mimeType?: string;
  filename?: string;
  sizeBytes?: number;
  durationSeconds?: number;
}

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceRecord {
  id: string;
  ownerId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMemberRecord {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  createdAt: string;
}

export interface ChannelRecord {
  id: string;
  workspaceId: string;
  platform: Platform;
  platformUserId: string;
  username: string;
  displayName: string;
  profilePictureUrl: string | null;
  accessTokenEncrypted: string;
  refreshTokenEncrypted: string | null;
  tokenExpiresAt: string | null;
  status: ChannelStatus;
  metadata: ChannelMetadata;
  createdAt: string;
  updatedAt: string;
}

export interface PostRecord {
  id: string;
  workspaceId: string;
  caption: string;
  mediaUrls: MediaItem[];
  firstComment: string | null;
  contentType: ContentType;
  title: string | null;
  status: PostStatus;
  scheduledAt: string | null;
  publishedAt: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PostChannelRecord {
  id: string;
  postId: string;
  channelId: string;
  perChannelCaption: string | null;
  platformPostId: string | null;
  platformPostUrl: string | null;
  status: PostStatus;
  errorMessage: string | null;
  retryCount: number;
  updatedAt: string;
}

export interface PublishLogRecord {
  id: string;
  postChannelId: string;
  status: string;
  response: Record<string, unknown> | null;
  error: string | null;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  workspaceId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: ApiKeyScope[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface ApiKeyUsageLogRecord {
  id: string;
  apiKeyId: string;
  endpoint: string;
  method: string;
  statusCode: number;
  ip: string | null;
  createdAt: string;
}

export interface WebhookRecord {
  id: string;
  workspaceId: string;
  url: string;
  events: WebhookEventType[];
  secret: string;
  isActive: boolean;
  createdAt: string;
}

export interface WebhookDeliveryRecord {
  id: string;
  webhookId: string;
  event: string;
  payload: Record<string, unknown>;
  statusCode: number | null;
  response: string | null;
  retryCount: number;
  createdAt: string;
}

export interface CommentRecord {
  id: string;
  workspaceId: string;
  channelId: string;
  platformPostId: string | null;
  platformCommentId: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface MediaAssetRecord {
  id: string;
  workspaceId: string;
  uploadedBy: string;
  filename: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  folder: string;
  createdAt: string;
}

export interface PostWithRelations extends PostRecord {
  postChannels: Array<
    PostChannelRecord & {
      channel?: ChannelRecord;
      publishLogs?: PublishLogRecord[];
    }
  >;
}

export interface MockDatabase {
  users: UserRecord[];
  workspaces: WorkspaceRecord[];
  workspaceMembers: WorkspaceMemberRecord[];
  channels: ChannelRecord[];
  posts: PostRecord[];
  postChannels: PostChannelRecord[];
  publishLogs: PublishLogRecord[];
  apiKeys: ApiKeyRecord[];
  apiKeyUsageLogs: ApiKeyUsageLogRecord[];
  webhooks: WebhookRecord[];
  webhookDeliveries: WebhookDeliveryRecord[];
  comments: CommentRecord[];
  mediaAssets: MediaAssetRecord[];
}
