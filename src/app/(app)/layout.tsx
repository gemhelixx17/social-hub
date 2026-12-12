import { redirect } from "next/navigation";
import { getSessionFromCookies } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/AppShell";
import { isMockMode } from "@/lib/utils";

export default async function AuthenticatedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionFromCookies();
  if (!session) {
    redirect("/login");
  }

  return (
    <AppShell
      user={session.user}
      workspace={session.workspace}
      mockMode={isMockMode()}
    >
      {children}
    </AppShell>
  );
}
