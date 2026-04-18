import { redirect } from "next/navigation";
import { TeamAdmin } from "@/components/team-admin";
import { requireAuth } from "@/lib/auth";
import { canAdmin } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export default async function TeamPage() {
  const session = await requireAuth();

  if (!canAdmin(session.user.role)) {
    redirect("/app");
  }

  const [members, clientAccesses] = await Promise.all([
    prisma.membership.findMany({
      where: {
        organizationId: session.user.orgId,
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: [{ role: "desc" }, { createdAt: "asc" }],
    }),
    prisma.user.findMany({
      where: {
        memberships: {
          some: {
            organizationId: session.user.orgId,
            role: "CLIENT",
          },
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        clientPlanAccesses: {
          where: {
            plan: {
              organizationId: session.user.orgId,
            },
          },
          include: {
            plan: {
              include: {
                site: true,
                revisions: {
                  where: { status: "PUBLISHED" },
                  orderBy: { revisionNo: "desc" },
                  take: 1,
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return (
    <div className="space-y-4">
      <div className="plant-header-card rounded-xl p-4">
        <h1 className="text-2xl font-semibold text-emerald-950">Team Admin</h1>
        <p className="text-sm text-emerald-900/70">Manage org users and roles (admin, designer, care, client).</p>
      </div>

      <TeamAdmin
        currentUserId={session.user.id}
        initialMembers={members.map((member) => ({
          id: member.id,
          role: member.role,
          createdAt: member.createdAt.toISOString(),
          user: member.user,
        }))}
        initialAuditUpdatedAt={new Date().toISOString()}
        initialClientAudit={clientAccesses.map((clientUser) => ({
          userId: clientUser.id,
          name: clientUser.name,
          email: clientUser.email,
          plans: clientUser.clientPlanAccesses.map((access) => ({
            planId: access.planId,
            siteName: access.plan.site.name,
            revisionLabel: access.plan.revisions[0]
              ? `Published Rev ${access.plan.revisions[0].revisionNo}`
              : "No published revision",
            href: `/plans/${access.planId}`,
          })),
        }))}
      />
    </div>
  );
}
