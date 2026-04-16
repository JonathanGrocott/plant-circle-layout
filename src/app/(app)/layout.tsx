import { AppNav } from "@/components/app-nav";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAuth();

  const membership = await prisma.membership.findFirst({
    where: {
      userId: session.user.id,
      organizationId: session.user.orgId,
    },
    include: {
      organization: true,
    },
  });

  return (
    <div className="min-h-screen">
      <AppNav
        email={session.user.email}
        orgName={membership?.organization.name ?? "Plant Circle"}
        role={session.user.role}
      />
      <main className="app-shell mx-auto w-full max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
