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
  | "pending_approval"
  | "rejected"
  | "scheduled"
  | "queued"
  | "publishing"
  | "published"
  | "failed";

export type ContentType =
  | "post"
  | "feed"
  | "carousel"
  | "reels"
  | "story"
  | "video"
  | "shorts"
  | "text"
  | "link"
  | "image"
  | "thread_chain"
  | "photo";

export type WorkspaceRole = "owner" | "admin" | "editor" | "viewer";

export type ApiKeyScope =
  | "posts:create"
  | "posts:read"
  | "posts:update"
  | "posts:delete"
  | "approvals:manage"
  | "comments:create"
  | "comments:read"
  | "inbox:read"
  | "inbox:reply"
  | "media:upload"
  | "media:read"
  | "media:delete"
  | "analytics:read"
  | "analytics:sync"
  | "channels:read"
  | "channels:manage"
  | "webhooks:manage";

export const ALL_API_SCOPES: ApiKeyScope[] = [
  "posts:create",
  "posts:read",
  "posts:update",
  "posts:delete",
  "approvals:manage",
  "comments:create",
  "comments:read",
  "inbox:read",
  "inbox:reply",
  "media:upload",
  "media:read",
  "media:delete",
  "analytics:read",
  "analytics:sync",
  "channels:read",
  "channels:manage",
  "webhooks:manage",
];

export type PlatformActionScope =
  | "*"
  | "instagram:*"
  | "instagram:feed"
  | "instagram:carousel"
  | "instagram:reels"
  | "instagram:story"
  | "facebook:*"
  | "facebook:post"
  | "facebook:carousel"
  | "facebook:reels"
  | "facebook:story"
  | "facebook:link"
  | "threads:*"
  | "threads:text"
  | "threads:post"
  | "threads:carousel"
  | "threads:chain"
  | "youtube:*"
  | "youtube:shorts"
  | "youtube:video"
  | "tiktok:*"
  | "tiktok:video"
  | "tiktok:photo";

export const ALL_PLATFORM_ACTION_SCOPES: PlatformActionScope[] = [
  "*",
  "instagram:*",
  "instagram:feed",
  "instagram:carousel",
  "instagram:reels",
  "instagram:story",
  "facebook:*",
  "facebook:post",
  "facebook:carousel",
  "facebook:reels",
  "facebook:story",
  "facebook:link",
  "threads:*",
  "threads:text",
  "threads:post",
  "threads:carousel",
  "threads:chain",
  "youtube:*",
  "youtube:shorts",
  "youtube:video",
  "tiktok:*",
  "tiktok:video",
  "tiktok:photo",
];

export interface InstagramOptions {
  content_type?: "feed" | "carousel" | "reels" | "story" | "post";
  share_to_feed?: boolean;
  cover_url?: string;
  audio_name?: string;
  collaborators?: string[];
  location_id?: string;
  alt_text?: string;
  first_comment?: string;
}

export interface FacebookOptions {
  content_type?: "post" | "carousel" | "reels" | "story" | "link";
  link_url?: string;
  call_to_action?: string;
  published?: boolean;
  first_comment?: string;
}

export interface ThreadsChainItem {
  text: string;
  media_urls?: string[];
}

export interface ThreadsOptions {
  content_type?: "text" | "post" | "image" | "video" | "carousel" | "thread_chain";
  reply_control?: "everyone" | "accounts_you_follow" | "mentioned_only";
  topic_tag?: string;
  thread_items?: ThreadsChainItem[];
}

export interface YouTubeOptions {
  content_type?: "shorts" | "video";
  title?: string;
  privacy_status?: "public" | "unlisted" | "private";
  tags?: string[];
  category_id?: string;
  thumbnail_url?: string;
  playlist_id?: string;
  made_for_kids?: boolean;
  notify_subscribers?: boolean;
}

export interface TikTokOptions {
  content_type?: "video" | "shorts" | "photo";
  privacy_level?:
    | "PUBLIC_TO_EVERYONE"
    | "MUTUAL_FOLLOW_FRIENDS"
    | "FOLLOWER_OF_CREATOR"
    | "SELF_ONLY";
  disable_comment?: boolean;
  disable_duet?: boolean;
  disable_stitch?: boolean;
  cover_timestamp_ms?: number;
  is_aigc?: boolean;
}

export interface PlatformOptionsMap {
  instagram?: InstagramOptions;
  facebook?: FacebookOptions;
  threads?: ThreadsOptions;
  youtube?: YouTubeOptions;
  tiktok?: TikTokOptions;
}

export type WebhookEventType =
  | "post.drafted"
  | "post.pending_approval"
  | "post.approved"
  | "post.rejected"
  | "post.scheduled"
  | "post.publishing"
  | "post.media_processing"
  | "post.published"
  | "post.failed"
  | "comment.received"
  | "comment.replied"
  | "message.received"
  | "channel.connected"
  | "channel.token_refreshed"
  | "channel.token_expiring"
  | "channel.disconnected";

export const ALL_WEBHOOK_EVENTS: WebhookEventType[] = [
  "post.drafted",
  "post.pending_approval",
  "post.approved",
  "post.rejected",
  "post.scheduled",
  "post.publishing",
  "post.media_processing",
  "post.published",
  "post.failed",
  "comment.received",
  "comment.replied",
  "message.received",
  "channel.connected",
  "channel.token_refreshed",
  "channel.token_expiring",
  "channel.disconnected",
];

export interface WeeklyScheduleSlot {
  days: number[]; // 0=Sun .. 6=Sat
  times: string[]; // HH:mm in user's timezone e.g. ["09:00", "13:00", "19:00"]
}

export interface ChannelMetadata {
  accountType?: "business" | "creator" | "personal" | "page" | "channel";
  oauthProvider?: "instagram_direct" | "facebook_page";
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
  googleId?: string | null;
  avatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export type AiProviderType = "gemini" | "openai_compatible";

export interface WorkspaceAiConfig {
  provider?: AiProviderType;
  geminiApiKeyEncrypted?: string | null;
  geminiModel?: string | null;
  openaiBaseUrl?: string | null;
  openaiApiKeyEncrypted?: string | null;
  openaiModel?: string | null;
}

export interface WorkspaceRecord {
  id: string;
  ownerId: string;
  name: string;
  aiConfig?: WorkspaceAiConfig;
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

export interface WorkspaceMemberWithUser extends WorkspaceMemberRecord {
  userName: string;
  userEmail: string;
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
  platformOptions: PlatformOptionsMap;
  title: string | null;
  status: PostStatus;
  approvalNote: string | null;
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
  platformScopes: PlatformActionScope[];
  allowedChannelIds: string[];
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
  description: string | null;
  events: WebhookEventType[];
  platformsFilter: Platform[];
  contentTypesFilter: ContentType[];
  channelIdsFilter: string[];
  customHeaders: Record<string, string>;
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
  durationMs: number | null;
  retryCount: number;
  createdAt: string;
}

export interface InboundWebhookRecord {
  id: string;
  workspaceId: string;
  name: string;
  token: string;
  defaultChannelIds: string[];
  defaultMode: "publish_now" | "queue" | "draft";
  defaultContentType: ContentType;
  presetPlatformOptions: PlatformOptionsMap;
  isActive: boolean;
  triggerCount: number;
  lastTriggeredAt: string | null;
  createdAt: string;
}

export interface CommentRecord {
  id: string;
  workspaceId: string;
  channelId: string;
  platformPostId: string | null;
  platformCommentId: string;
  parentId?: string | null;
  author: string;
  text: string;
  createdAt: string;
}

export interface MessageRecord {
  id: string;
  workspaceId: string;
  channelId: string;
  platformMessageId: string;
  sender: string;
  text: string;
  direction: "inbound" | "outbound";
  isRead: boolean;
  createdAt: string;
}

export interface PostMetricRecord {
  id: string;
  postChannelId: string;
  reach: number;
  impressions: number;
  likes: number;
  comments: number;
  shares: number;
  views: number;
  clicks: number;
  collectedAt: string;
}

export interface ChannelMetricRecord {
  id: string;
  channelId: string;
  followers: number;
  reach: number;
  impressions: number;
  engagement: number;
  clicks: number;
  views: number;
  collectedAt: string;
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
  inboundWebhooks: InboundWebhookRecord[];
  comments: CommentRecord[];
  messages: MessageRecord[];
  postMetrics: PostMetricRecord[];
  channelMetrics: ChannelMetricRecord[];
  mediaAssets: MediaAssetRecord[];
  passwordResetTokens?: PasswordResetTokenRecord[];
}
