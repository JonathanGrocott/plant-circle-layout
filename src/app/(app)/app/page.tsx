import Link from "next/link";
import { UploadModelCard } from "@/components/upload-model-card";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function PlansIndexPage() {
  const session = await requireAuth();

  const [sites, plans] = await Promise.all([
    prisma.site.findMany({
      where: { organizationId: session.user.orgId },
      orderBy: { name: "asc" },
    }),
    prisma.planModel.findMany({
      where: { organizationId: session.user.orgId },
      include: {
        site: true,
        revisions: {
          orderBy: { revisionNo: "desc" },
          take: 1,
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
      <UploadModelCard sites={sites.map((site) => ({ id: site.id, name: site.name }))} />

      <section className="space-y-3">
        <h2 className="text-2xl font-semibold text-[#2f3b35]">Existing Plans</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const latest = plan.revisions[0];
            return (
              <Link
                className="rounded-2xl border border-[#3e6f63]/20 bg-[#f6f2e8]/95 p-4 shadow-sm transition hover:-translate-y-0.5 hover:border-[#649084] hover:shadow-md"
                href={`/plans/${plan.id}`}
                key={plan.id}
              >
                <p className="text-xs uppercase tracking-wide text-[#5b6a63]">{plan.site.name}</p>
                <h3 className="mt-2 text-xl font-semibold text-[#2f3b35]">{plan.glbObjectKey.split("/").pop()}</h3>
                <p className="mt-1 text-sm text-[#5b6a63]">Units: {plan.units}</p>
                <p className="mt-1 text-sm text-[#5b6a63]">
                  Latest Revision: {latest?.revisionNo ?? "-"} ({latest?.status ?? "N/A"})
                </p>
                <p className="mt-1 text-sm text-[#5b6a63]">Markers: {latest?.markers.length ?? 0}</p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
