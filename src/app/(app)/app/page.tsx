import Link from "next/link";
import { UploadModelCard } from "@/components/upload-model-card";
import { requireAuth } from "@/lib/auth";
import { canEditPlans, isClientRole } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

function formatPlanTitle(input: { siteName: string; createdAt: Date; revisionNo?: number | null }) {
  const shortDate = input.createdAt.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const revisionLabel = input.revisionNo ? `Rev ${input.revisionNo}` : "Rev 1";
  return `${input.siteName} Layout · ${revisionLabel} · ${shortDate}`;
}

export default async function PlansIndexPage() {
  const session = await requireAuth();
  const clientRole = isClientRole(session.user.role);
  const canEdit = canEditPlans(session.user.role);

  const [sites, plans] = await Promise.all([
    prisma.site.findMany({
      where: { organizationId: session.user.orgId },
      orderBy: { name: "asc" },
    }),
    prisma.planModel.findMany({
      where: {
        organizationId: session.user.orgId,
        ...(clientRole
          ? {
              clientAccesses: {
                some: {
                  userId: session.user.id,
                },
              },
              revisions: {
                some: {
                  status: "PUBLISHED",
                },
              },
            }
          : {}),
      },
      include: {
        site: true,
        revisions: {
          ...(clientRole
            ? {
                where: {
                  status: "PUBLISHED",
                },
                take: 1,
              }
            : {
                take: 1,
              }),
          orderBy: { revisionNo: "desc" },
          include: {
            markers: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="space-y-6">
      {canEdit ? <UploadModelCard sites={sites.map((site) => ({ id: site.id, name: site.name }))} /> : null}

      <section className="plant-surface-card space-y-3 rounded-2xl p-4">
        <h2 className="text-2xl text-[#191415]">Existing Plans</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const latest = plan.revisions[0];
            const siteName = plan.site?.name ?? "Unassigned Site";
            const title = formatPlanTitle({
              siteName,
              createdAt: plan.createdAt,
              revisionNo: latest?.revisionNo ?? null,
            });
            return (
              <Link
                className="plant-list-card rounded-2xl p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#649084] hover:shadow-md"
                href={`/plans/${plan.id}`}
                key={plan.id}
              >
                <p className="text-xs uppercase tracking-wide text-[#191415]/60">{siteName}</p>
                <h3 className="mt-2 text-xl text-[#191415]">{title}</h3>
                <p className="mt-1 text-sm text-[#191415]/70">Units: {plan.units}</p>
                <p className="mt-1 text-sm text-[#191415]/70">
                  Latest Revision: {latest?.revisionNo ?? "-"} ({latest?.status === "DRAFT" ? "In Progress" : latest?.status ?? "N/A"})
                </p>
                <p className="mt-1 text-sm text-[#191415]/70">Markers: {latest?.markers.length ?? 0}</p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
