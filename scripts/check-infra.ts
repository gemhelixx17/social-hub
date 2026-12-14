import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PrismaClient } from "@prisma/client";
import Redis from "ioredis";
import { buildPublicS3Url, resolveS3Config } from "../src/lib/storage";

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

function redactUrls(text: string): string {
  return text.replace(/(postgres(?:ql)?|rediss?):\/\/[^\s"'`]+/gi, "$1://[REDACTED]");
}

function withTimeoutParam(rawUrl: string, timeoutSec = 5): string {
  try {
    const u = new URL(rawUrl);
    if (!u.searchParams.has("connect_timeout")) {
      u.searchParams.set("connect_timeout", String(timeoutSec));
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

function deriveSessionUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    let changed = false;
    if (u.port === "6543") {
      u.port = "5432";
      u.searchParams.delete("pgbouncer");
      changed = true;
    }
    if (u.hostname.includes("-pooler.")) {
      u.hostname = u.hostname.replace("-pooler.", ".");
      u.searchParams.delete("pgbouncer");
      changed = true;
    }
    return changed ? u.toString() : null;
  } catch {
    return null;
  }
}

async function main() {
  loadDotEnv();
  const doPush = process.argv.includes("--push");

  console.log("=== Sosmed Hub Infrastructure Check ===\n");

  // 1. Validate critical env & secrets format
  const encryptionKey = process.env.ENCRYPTION_KEY || "";
  const encValid = /^[0-9a-f]{64}$/i.test(encryptionKey);
  const jwtValid = (process.env.JWT_SECRET || "").length >= 16;
  const metaReady = Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET);
  const threadsReady = Boolean(process.env.THREADS_APP_ID && process.env.THREADS_APP_SECRET);

  console.log("[1/4] Environment & Secrets");
  console.log(`  MOCK_MODE          : ${process.env.MOCK_MODE || "true"}`);
  console.log(`  NEXT_PUBLIC_APP_URL: ${process.env.NEXT_PUBLIC_APP_URL || "(unset)"}`);
  console.log(`  ENCRYPTION_KEY     : ${encValid ? "OK (64 hex chars)" : "INVALID (need 64 hex chars)"}`);
  console.log(`  JWT_SECRET         : ${jwtValid ? "OK" : "MISSING / TOO SHORT"}`);
  console.log(`  Meta OAuth         : ${metaReady ? "OK (App ID & Secret set)" : "Incomplete"}`);
  console.log(`  Threads OAuth      : ${threadsReady ? "OK (App ID & Secret set)" : "Incomplete"}`);

  let pgOk = false;
  let redisOk = false;
  let s3Ok = false;

  // 2. Check PostgreSQL
  console.log("\n[2/4] PostgreSQL (DATABASE_URL)");
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.log("  ERROR: DATABASE_URL is not set in .env");
  } else {
    let parsedDb: URL | null = null;
    let targetSchema = "public";
    try {
      parsedDb = new URL(dbUrl);
      targetSchema = parsedDb.searchParams.get("schema") || "public";
      console.log(
        `  Target: ${parsedDb.hostname}:${parsedDb.port || 5432} · db=${parsedDb.pathname.slice(1) || "postgres"} · schema=${targetSchema}`
      );
    } catch {
      console.log("  Target: (invalid URL format)");
    }

    const prisma = new PrismaClient({
      datasources: { db: { url: withTimeoutParam(dbUrl, 5) } },
    });

    try {
      const info = await prisma.$queryRawUnsafe<
        Array<{ db: string; usr: string; ver: string }>
      >("SELECT current_database() AS db, current_user AS usr, version() AS ver");
      const schemas = await prisma.$queryRawUnsafe<Array<{ schema_name: string }>>(
        "SELECT schema_name FROM information_schema.schemata WHERE schema_name = $1",
        targetSchema
      );
      const tables = await prisma.$queryRawUnsafe<Array<{ count: string }>>(
        "SELECT COUNT(*)::text AS count FROM information_schema.tables WHERE table_schema = $1",
        targetSchema
      );

      pgOk = true;
      const row = info[0];
      console.log(`  CONNECTED: db="${row?.db}", user="${row?.usr}"`);
      console.log(`  Version  : ${(row?.ver || "").split(",")[0]}`);
      console.log(
        `  Schema "${targetSchema}": ${schemas.length > 0 ? `exists (${tables[0]?.count || 0} tables)` : "NOT CREATED YET"}`
      );
    } catch (err) {
      const msg = redactUrls(err instanceof Error ? err.message : String(err))
        .replace(/\s+/g, " ")
        .trim();
      console.log(`  FAILED: ${msg}`);
      console.log("  Troubleshooting:");
      console.log("  - Pastikan port PostgreSQL/Supavisor (6543 / 5432) dibuka di firewall VPS.");
      console.log(
        "  - Jika memakai Supabase Pooler (:6543), format user harus `postgres.<TENANT_ID>` dan tambahkan `?schema=sosmed-hub&pgbouncer=true`."
      );
    } finally {
      await prisma.$disconnect().catch(() => {});
    }

    // Optional --push flow
    if (doPush && pgOk) {
      if (!/^[a-zA-Z0-9_-]+$/.test(targetSchema)) {
        console.log(`  ERROR: Invalid schema name "${targetSchema}"`);
        process.exit(1);
      }

      let pushUrl = dbUrl;
      const candidateSessionUrl = deriveSessionUrl(dbUrl);
      if (candidateSessionUrl) {
        const sessionProbe = new PrismaClient({
          datasources: { db: { url: withTimeoutParam(candidateSessionUrl, 5) } },
        });
        try {
          await sessionProbe.$queryRawUnsafe("SELECT 1");
          pushUrl = candidateSessionUrl;
          console.log("  Using direct/session URL for schema DDL & prisma db push...");
        } catch {
          console.log("  Direct/session URL unreachable; falling back to DATABASE_URL for db push...");
        } finally {
          await sessionProbe.$disconnect().catch(() => {});
        }
      }

      const ddlClient = new PrismaClient({
        datasources: { db: { url: withTimeoutParam(pushUrl, 5) } },
      });
      try {
        await ddlClient.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${targetSchema}"`);
        console.log(`  Schema "${targetSchema}" verified/created.`);
      } finally {
        await ddlClient.$disconnect().catch(() => {});
      }

      console.log("  Running `npx prisma db push --skip-generate`...");
      execSync("npx prisma db push --skip-generate", {
        stdio: "inherit",
        env: { ...process.env, DATABASE_URL: pushUrl },
      });

      const verifyClient = new PrismaClient({
        datasources: { db: { url: withTimeoutParam(pushUrl, 5) } },
      });
      try {
        const pushedTables = await verifyClient.$queryRawUnsafe<Array<{ table_name: string }>>(
          "SELECT table_name FROM information_schema.tables WHERE table_schema = $1 ORDER BY table_name",
          targetSchema
        );
        console.log(
          `  Prisma schema pushed cleanly! (${pushedTables.length} tables: ${pushedTables.map((t) => t.table_name).join(", ")})`
        );
      } finally {
        await verifyClient.$disconnect().catch(() => {});
      }
    }
  }

  // 3. Check Redis
  console.log("\n[3/4] Redis (REDIS_URL)");
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    console.log("  ERROR: REDIS_URL is not set in .env");
  } else {
    try {
      const parsedRedis = new URL(redisUrl);
      console.log(
        `  Target: ${parsedRedis.hostname}:${parsedRedis.port || 6379} · auth=${parsedRedis.password ? "password set" : "none"}`
      );
    } catch {
      console.log("  Target: (invalid URL format)");
    }

    const redis = new Redis(redisUrl, {
      connectTimeout: 5000,
      commandTimeout: 5000,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    redis.on("error", () => {});

    try {
      const pong = await redis.ping();
      const hcKey = "sosmed_hub:healthcheck";
      await redis.set(hcKey, new Date().toISOString(), "EX", 30);
      const readBack = await redis.get(hcKey);
      await redis.del(hcKey);
      redisOk = pong === "PONG" && Boolean(readBack);
      console.log(`  CONNECTED: PING=${pong}, SET/GET/DEL=OK`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`  FAILED: ${msg}`);
      console.log("  Troubleshooting:");
      if (/NOAUTH|WRONGPASS|invalid password/i.test(msg)) {
        console.log(
          "  - Redis mewajibkan password. Ubah format menjadi: redis://:PASSWORD@HOST:6379 (atau redis://default:PASSWORD@HOST:6379)."
        );
      } else if (/DENIED|protected-mode/i.test(msg)) {
        console.log(
          "  - Redis berada di protected-mode tanpa password. Aktifkan requirepass pada server Redis lalu isi password di REDIS_URL."
        );
      } else {
        console.log(
          "  - Pastikan port 6379 dibuka di firewall VPS dan Redis bind ke 0.0.0.0 (bukan hanya 127.0.0.1)."
        );
      }
    } finally {
      redis.disconnect();
    }
  }

  // 4. Check Object Storage (S3 / Cloudflare R2 / Neon Object Storage)
  console.log("\n[4/4] Object Storage (S3 / Neon)");
  const s3Cfg = resolveS3Config();
  if (!s3Cfg.bucket || !s3Cfg.accessKeyId || !s3Cfg.secretAccessKey) {
    console.log("  SKIPPED / NOT CONFIGURED: Set S3_* or AWS_* credentials in .env");
  } else {
    console.log(
      `  Target: endpoint=${s3Cfg.endpoint || "aws-s3"} · region=${s3Cfg.region} · bucket=${s3Cfg.bucket}`
    );
    const client = new S3Client({
      region: s3Cfg.region,
      endpoint: s3Cfg.endpoint,
      forcePathStyle: Boolean(s3Cfg.endpoint),
      credentials: {
        accessKeyId: s3Cfg.accessKeyId,
        secretAccessKey: s3Cfg.secretAccessKey,
      },
    });
    const probeKey = `healthcheck/probe-${Date.now()}.txt`;
    const probeBody = `sosmed-hub-storage-check-${Date.now()}`;
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: s3Cfg.bucket,
          Key: probeKey,
          Body: probeBody,
          ContentType: "text/plain",
        })
      );
      const publicUrl = buildPublicS3Url(s3Cfg, probeKey);
      const res = await fetch(publicUrl);
      const bodyText = await res.text();
      if (!res.ok || bodyText !== probeBody) {
        console.log(
          `  PUT OK, but public GET returned HTTP ${res.status}. Pastikan bucket "${s3Cfg.bucket}" diatur ke public_read!`
        );
      } else {
        s3Ok = true;
        console.log(`  CONNECTED: PUT=OK · Public GET (${res.status})=OK`);
      }
      await client
        .send(new DeleteObjectCommand({ Bucket: s3Cfg.bucket, Key: probeKey }))
        .catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`  FAILED: ${msg}`);
    }
  }

  console.log("\n=== Summary ===");
  console.log(`  PostgreSQL    : ${pgOk ? "PASS" : "FAIL"}`);
  console.log(`  Redis         : ${redisOk ? "PASS" : "FAIL"}`);
  console.log(`  Object Storage: ${s3Ok ? "PASS" : "FAIL"}`);

  if (!pgOk || !redisOk || !s3Ok) {
    process.exit(1);
  }
  console.log("\nAll 4/4 infrastructure checks passed! Ready for `MOCK_MODE=false`.");
  process.exit(0);
}

main().catch((err) => {
  console.error("Fatal check error:", redactUrls(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
