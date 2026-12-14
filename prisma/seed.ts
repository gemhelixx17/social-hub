import { prisma } from "../src/lib/db/prisma";

async function main() {
  const userCount = await prisma.user.count();
  console.log(`Database connected. Existing users: ${userCount}`);
  console.log("Create an account via /signup or Login with Google at /login.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
