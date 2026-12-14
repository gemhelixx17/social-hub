import type {
  ChannelMetadata,
  ChannelRecord,
  ContentType,
  MediaItem,
  Platform,
  PlatformOptionsMap,
} from "@/lib/db/types";

export interface PlatformLimitsConfig {
  platform: Platform;
  displayName: string;
  supportedContentTypes: ContentType[];
  maxCaptionLength: number;
  mediaRequired: boolean;
  requiresVideoOnly: boolean;
  maxImages: number;
  maxVideoSizeMb: number;
  maxVideoDurationSeconds: number;
  supportsFirstComment: boolean;
  requiresBusinessOrCreator: boolean;
  requiresLinkedFacebookPage: boolean;
  supportsTokenRefresh: boolean;
  oauthNote: string;
}

export interface ValidationIssue {
  level: "error" | "warning";
  code: string;
  message: string;
  platform: Platform;
  channelId?: string;
}

export interface PlatformValidationInput {
  caption: string;
  mediaUrls: MediaItem[];
  contentType: ContentType;
  title?: string | null;
  platformOptions?: PlatformOptionsMap;
}

export interface DecryptedChannel extends ChannelRecord {
  accessToken: string;
  refreshToken: string | null;
}

export interface ConnectParams {
  code?: string;
  redirectUri: string;
  mode?: string;
  mockInput?: {
    username: string;
    displayName: string;
    accountType?: ChannelMetadata["accountType"];
    linkedFacebookPageId?: string;
    linkedFacebookPageName?: string;
  };
}

export interface ConnectedAccountProfile {
  platform: Platform;
  platformUserId: string;
  username: string;
  displayName: string;
  profilePictureUrl: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number | null;
  metadata: ChannelMetadata;
}

export interface TokenRefreshResult {
  accessToken: string;
  refreshToken: string | null;
  expiresInSeconds: number | null;
}

export interface PublishPayload {
  caption: string;
  mediaUrls: MediaItem[];
  contentType: ContentType;
  firstComment?: string | null;
  title?: string | null;
  platformOptions?: PlatformOptionsMap;
}

export interface PublishResult {
  platformPostId: string;
  platformPostUrl: string;
  rawResponse: Record<string, unknown>;
}

export interface PlatformPostInfo {
  platformPostId: string;
  url: string;
  status: "published" | "processing" | "deleted";
  rawResponse: Record<string, unknown>;
}

export interface PlatformCommentResult {
  platformCommentId: string;
  rawResponse: Record<string, unknown>;
}

export interface PlatformCommentItem {
  platformCommentId: string;
  platformPostId: string;
  author: string;
  text: string;
  createdAt: string;
}

export interface PlatformAdapter {
  readonly platform: Platform;
  readonly config: PlatformLimitsConfig;
  getAuthUrl(params: { state: string; redirectUri: string; mode?: string }): string;
  connect(params: ConnectParams): Promise<ConnectedAccountProfile[]>;
  refreshToken(refreshToken: string): Promise<TokenRefreshResult>;
  validatePost(input: PlatformValidationInput, channel?: Pick<ChannelRecord, "id" | "platform" | "status" | "metadata">): ValidationIssue[];
  publish(channel: DecryptedChannel, payload: PublishPayload): Promise<PublishResult>;
  getPost(channel: DecryptedChannel, platformPostId: string): Promise<PlatformPostInfo>;
  comment(
    channel: DecryptedChannel,
    platformPostId: string,
    text: string
  ): Promise<PlatformCommentResult>;
  listComments(
    channel: DecryptedChannel,
    platformPostId?: string
  ): Promise<PlatformCommentItem[]>;
}
