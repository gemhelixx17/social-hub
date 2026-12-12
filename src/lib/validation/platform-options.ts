import { z } from "zod";
import type { ContentType } from "@/lib/db/types";

export const CONTENT_TYPES_LIST: [ContentType, ...ContentType[]] = [
  "post",
  "feed",
  "carousel",
  "reels",
  "story",
  "video",
  "shorts",
  "text",
  "link",
  "image",
  "thread_chain",
  "photo",
];

export const contentTypeSchema = z.enum(CONTENT_TYPES_LIST);

export const instagramOptionsSchema = z
  .object({
    content_type: z.enum(["feed", "carousel", "reels", "story", "post"]).optional(),
    share_to_feed: z.boolean().optional(),
    cover_url: z.string().url().or(z.literal("")).optional(),
    audio_name: z.string().max(120).optional(),
    collaborators: z.array(z.string().min(1).max(60)).max(5).optional(),
    location_id: z.string().max(80).optional(),
    alt_text: z.string().max(500).optional(),
    first_comment: z.string().max(2200).optional(),
  })
  .optional();

export const facebookOptionsSchema = z
  .object({
    content_type: z.enum(["post", "carousel", "reels", "story", "link"]).optional(),
    link_url: z.string().url().or(z.literal("")).optional(),
    call_to_action: z.string().max(60).optional(),
    published: z.boolean().optional(),
    first_comment: z.string().max(8000).optional(),
  })
  .optional();

export const threadsOptionsSchema = z
  .object({
    content_type: z
      .enum(["text", "post", "image", "video", "carousel", "thread_chain"])
      .optional(),
    reply_control: z
      .enum(["everyone", "accounts_you_follow", "mentioned_only"])
      .optional(),
    topic_tag: z.string().max(50).optional(),
    thread_items: z
      .array(
        z.object({
          text: z.string().max(500),
          media_urls: z.array(z.string().url()).optional(),
        })
      )
      .max(20)
      .optional(),
  })
  .optional();

export const youtubeOptionsSchema = z
  .object({
    content_type: z.enum(["shorts", "video"]).optional(),
    title: z.string().max(100).optional(),
    privacy_status: z.enum(["public", "unlisted", "private"]).optional(),
    tags: z.array(z.string().max(60)).max(30).optional(),
    category_id: z.string().max(20).optional(),
    thumbnail_url: z.string().url().or(z.literal("")).optional(),
    playlist_id: z.string().max(120).optional(),
    made_for_kids: z.boolean().optional(),
    notify_subscribers: z.boolean().optional(),
  })
  .optional();

export const tiktokOptionsSchema = z
  .object({
    content_type: z.enum(["video", "shorts", "photo"]).optional(),
    privacy_level: z
      .enum([
        "PUBLIC_TO_EVERYONE",
        "MUTUAL_FOLLOW_FRIENDS",
        "FOLLOWER_OF_CREATOR",
        "SELF_ONLY",
      ])
      .optional(),
    disable_comment: z.boolean().optional(),
    disable_duet: z.boolean().optional(),
    disable_stitch: z.boolean().optional(),
    cover_timestamp_ms: z.number().int().min(0).optional(),
    is_aigc: z.boolean().optional(),
  })
  .optional();

export const platformOptionsSchema = z
  .object({
    instagram: instagramOptionsSchema,
    facebook: facebookOptionsSchema,
    threads: threadsOptionsSchema,
    youtube: youtubeOptionsSchema,
    tiktok: tiktokOptionsSchema,
  })
  .optional();
