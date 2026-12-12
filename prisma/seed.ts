import { prisma } from "../src/lib/db/prisma";
import { buildDefaultSeedDatabase } from "../src/lib/db/seed-data";
import { resetMockDbWithSeed } from "../src/lib/db/store";
import { isMockMode } from "../src/lib/utils";

async function main() {
  if (isMockMode()) {
    const db = resetMockDbWithSeed();
    console.log("Seeded MOCK_MODE database at .data/mock-db.json");
    console.log(`Demo Login: ${db.users[0].email} / Demo1234!`);
    console.log(`Channels seeded: ${db.channels.length} (${db.channels.map((c) => c.platform).join(", ")})`);
    console.log(`Posts seeded: ${db.posts.length}`);
    return;
  }

  const seed = buildDefaultSeedDatabase();
  const demoUser = seed.users[0];
  const demoWs = seed.workspaces[0];

  await prisma.user.upsert({
    where: { email: demoUser.email },
    update: {},
    create: {
      id: demoUser.id,
      email: demoUser.email,
      passwordHash: demoUser.passwordHash,
      name: demoUser.name,
      timezone: demoUser.timezone,
    },
  });

  await prisma.workspace.upsert({
    where: { id: demoWs.id },
    update: {},
    create: {
      id: demoWs.id,
      ownerId: demoUser.id,
      name: demoWs.name,
    },
  });

  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: {
        workspaceId: demoWs.id,
        userId: demoUser.id,
      },
    },
    update: {},
    create: {
      workspaceId: demoWs.id,
      userId: demoUser.id,
      role: "owner",
    },
  });

  for (const ch of seed.channels) {
    await prisma.channel.upsert({
      where: {
        workspaceId_platform_platformUserId: {
          workspaceId: demoWs.id,
          platform: ch.platform,
          platformUserId: ch.platformUserId,
        },
      },
      update: {},
      create: {
        id: ch.id,
        workspaceId: demoWs.id,
        platform: ch.platform,
        platformUserId: ch.platformUserId,
        username: ch.username,
        displayName: ch.displayName,
        profilePictureUrl: ch.profilePictureUrl,
        accessTokenEncrypted: ch.accessTokenEncrypted,
        refreshTokenEncrypted: ch.refreshTokenEncrypted,
        tokenExpiresAt: ch.tokenExpiresAt ? new Date(ch.tokenExpiresAt) : null,
        status: ch.status,
        metadata: ch.metadata as object,
      },
    });
  }

  console.log("Seeded PostgreSQL database via Prisma.");
  console.log(`Demo Login: ${demoUser.email} / Demo1234!`);
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
