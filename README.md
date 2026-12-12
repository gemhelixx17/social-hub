# Sosmed Hub — Social Media Management & Publishing API

A focused, API-first social media management platform for solo creators, small teams, and automators. Connect social accounts once, compose & preview content once, schedule across a drag-and-drop calendar or queue, and automate publishing & comments via a scoped REST API and HMAC-signed webhooks.

## Supported Platforms (Phase 1)

| Platform | Content Types | Notes |
| --- | --- | --- |
| **Instagram** (Business / Creator) | Feed Post, Reels, Story + First Comment | Linked via a connected Facebook Page (Meta Graph API) |
| **Facebook** (Page) | Post, Reels, Story + First Comment | Must be connected before linking Instagram Business |
| **Threads** | Text, Image, Video | Meta Threads Graph API |
| **YouTube** | Shorts + Long-form Video | YouTube Data API v3 (resumable upload) |
| **TikTok** (Business) | Video / Shorts | TikTok Content Posting API |

> Multiple accounts per platform are supported (e.g., 2+ Instagram Business accounts).

---

## Architecture Highlights

- **Frontend & API**: Next.js 15 (App Router) + TypeScript + Tailwind CSS
- **Database**: PostgreSQL + Prisma ORM (`prisma/schema.prisma`) with dual-mode repository (`src/lib/db/store.ts`)
- **Mock Mode (`MOCK_MODE=true`)**: Persistent local JSON store (`.data/mock-db.json`), interactive `/oauth/mock` consent screen, simulated publishing & comments, and local in-process async worker — test end-to-end with **zero** external services.
- **Queue / Worker (`MOCK_MODE=false`)**: BullMQ + Redis (`src/worker/index.ts`) checking due posts every 1 minute with max 3 retries + exponential backoff.
- **Platform Adapters (`src/lib/platforms/*`)**: Isolated `instagram.ts`, `facebook.ts`, `threads.ts`, `youtube.ts`, `tiktok.ts` implementing `connect()`, `refreshToken()`, `validatePost()`, `publish()`, `getPost()`, `comment()`, `listComments()`.
- **Security**:
  - `bcryptjs` password hashing + HTTP-only JWT (`vsb_access_token`) & refresh token (`vsb_refresh_token`)
  - **AES-256-GCM** encryption at rest for all OAuth `access_token` and `refresh_token` (`ENCRYPTION_KEY`)
  - SHA-256 hashed `sk_live_...` API keys with scoped permissions and **100 req/min** rate limiting
  - HMAC-SHA256 `X-Signature` signed outbound webhooks with 3 retries + exponential backoff
  - Strict `workspaceId` scoping on every query + upload MIME/size/filename validation

---

## Quickstart (Local Mock Mode — Zero Dependencies)

1. **Install dependencies & generate Prisma client**:
   ```bash
   npm install
   npx prisma generate
   ```
2. **Configure environment**:
   Copy `.env.example` to `.env` (ensure `MOCK_MODE=true` is set).
3. **Seed demo workspace**:
   ```bash
   npm run seed
   ```
   Demo credentials:
   - **Email**: `demo@vibesocial.dev`
   - **Password**: `Demo1234!`
   (Or click **1-Click Demo Login** on `/login`.)
4. **Run the app**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).
   - Interactive API docs: [http://localhost:3000/api/docs](http://localhost:3000/api/docs)
   - Tip: Include `[FAIL]` in a post caption while in Mock Mode to simulate a publishing failure and test **Retry** + **Publish Logs** + `post.failed` webhooks.

---

## Production Setup (PostgreSQL + Redis + BullMQ + Docker)

1. Update `.env`:
   - Set `MOCK_MODE=false`
   - Set strong `JWT_SECRET`, `JWT_REFRESH_SECRET`, and a 64-hex-char `ENCRYPTION_KEY`
   - Set `DATABASE_URL`, `REDIS_URL`, `S3_*` credentials, and OAuth app keys
2. Push schema & run with Docker Compose:
   ```bash
   docker compose up --build -d
   npx prisma db push
   npm run seed
   ```
   Or run `npm run build`, `npm run start`, and `npm run worker` separately.

---

## Developer App Setup Guides (Real OAuth)

### 1. Meta (Facebook Page + Instagram Business + Threads)
1. Go to [Meta for Developers](https://developers.facebook.com/) → **Create App** → **Business**.
2. Add **Facebook Login for Business**, **Instagram**, and **Threads API** products.
3. Add Valid OAuth Redirect URIs:
   - `http://localhost:3000/api/oauth/facebook/callback`
   - `http://localhost:3000/api/oauth/instagram/callback`
   - `http://localhost:3000/api/oauth/threads/callback`
4. Request permissions:
   - Facebook & Instagram: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_engagement`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`
   - Threads: `threads_basic`, `threads_content_publish`, `threads_manage_replies`, `threads_read_replies`
5. Ensure your Instagram account is a **Business or Creator** account linked to a **Facebook Page** in Meta Business Suite.
6. Set `META_APP_ID`, `META_APP_SECRET`, `THREADS_APP_ID`, `THREADS_APP_SECRET` in `.env`.

### 2. YouTube (Google Cloud OAuth + YouTube Data API v3)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) → create a project.
2. Enable **YouTube Data API v3**.
3. Configure **OAuth consent screen** and add scopes:
   - `https://www.googleapis.com/auth/youtube.upload`
   - `https://www.googleapis.com/auth/youtube.force-ssl`
   - `https://www.googleapis.com/auth/youtube.readonly`
4. Create **OAuth 2.0 Client ID** (Web application) with redirect URI:
   - `http://localhost:3000/api/oauth/youtube/callback`
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.

### 3. TikTok (Content Posting API)
1. Go to [TikTok for Developers](https://developers.tiktok.com/) → create an app.
2. Add **Login Kit** and **Content Posting API**.
3. Enable scopes: `user.info.basic`, `video.publish`, `video.upload`.
4. Add redirect URI:
   - `http://localhost:3000/api/oauth/tiktok/callback`
5. Set `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` in `.env`.

---

## Environment Variables

| Variable | Description |
| --- | --- |
| `MOCK_MODE` | `"true"` for zero-dependency mock mode, `"false"` for PostgreSQL + Redis + live APIs |
| `NEXT_PUBLIC_APP_URL` | Base URL (e.g. `http://localhost:3000`) |
| `JWT_SECRET` / `JWT_REFRESH_SECRET` | Secrets for signing access & refresh JWT cookies |
| `ENCRYPTION_KEY` | 64-char hex string (32 bytes) for AES-256-GCM token encryption |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string for BullMQ |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_BASE_URL` | S3 / Cloudflare R2 object storage |
| `META_APP_ID`, `META_APP_SECRET`, `THREADS_APP_ID`, `THREADS_APP_SECRET` | Meta & Threads OAuth credentials |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | YouTube OAuth credentials |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | TikTok OAuth credentials |

---

## Public REST API (`/api/v1`) & n8n Examples

Generate an API key in **Settings → API Keys** (`sk_live_...`).

### List Connected Channels
```bash
curl -X GET "http://localhost:3000/api/v1/channels" \
  -H "Authorization: Bearer sk_live_YOUR_KEY"
```

### Publish Now to Multiple Channels (cURL / n8n HTTP Request Node)
```bash
curl -X POST "http://localhost:3000/api/v1/posts" \
  -H "Authorization: Bearer sk_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "channels": ["ch_ig_demo_001", "ch_fb_demo_001"],
    "caption": "Shipping from n8n automation!",
    "media_urls": ["https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=1080"],
    "scheduled_at": null,
    "publish_now": true,
    "first_comment": "Automated via VibeBridge API",
    "per_channel": {
      "ch_fb_demo_001": { "caption": "Facebook custom caption from n8n!" }
    }
  }'
```

### Reply / Create Comment
```bash
curl -X POST "http://localhost:3000/api/v1/comments" \
  -H "X-API-Key: sk_live_YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "channel_id": "ch_ig_demo_001",
    "post_id": "ig_media_18092341",
    "text": "Thanks for commenting!"
  }'
```
