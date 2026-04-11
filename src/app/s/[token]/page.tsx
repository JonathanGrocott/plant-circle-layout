import { notFound } from "next/navigation";
import { PlanViewer } from "@/components/plan-viewer";
import { hashToken } from "@/lib/crypto";
import type { Vec3 } from "@/lib/contracts";
import { parseJsonString } from "@/lib/json";
import { prisma } from "@/lib/prisma";

function toVec3(value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) {
    return [0, 0, 0];
  }
  return [Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0];
}

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const share = await prisma.proposalShare.findFirst({
    where: {
      tokenHash: hashToken(token),
      revokedAt: null,
      expiresAt: {
        gt: new Date(),
      },
    },
    include: {
      revision: {
        include: {
          markers: {
            orderBy: { createdAt: "asc" },
          },
          plan: {
            include: {
              site: true,
            },
          },
        },
      },
    },
  });

  if (!share) {
    notFound();
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6">
      <section className="rounded-xl border border-emerald-900/20 bg-white p-4">
        <p className="text-xs uppercase tracking-wide text-emerald-900/60">Client Proposal View</p>
        <h1 className="text-2xl font-semibold text-emerald-950">{share.revision.plan.site.name}</h1>
        <p className="text-sm text-emerald-900/70">
          Revision {share.revision.revisionNo} | Read-only proposal link | Expires {share.expiresAt.toLocaleDateString()}
        </p>
      </section>

      <PlanViewer
        modelUrl={share.revision.plan.glbUrl}
        markers={share.revision.markers.map((marker) => ({
          id: marker.id,
          species: marker.species,
          status: marker.status,
          position: toVec3(parseJsonString(marker.position, [0, 0, 0])),
          photoUrl: parseJsonString<string[]>(marker.photos, [])[0] ?? null,
        }))}
        shareToken={token}
      />

      <section className="rounded-xl border border-emerald-900/20 bg-white p-4">
        <h2 className="text-lg font-semibold text-emerald-950">Planting Notes</h2>
        <div className="mt-3 grid gap-2 md:grid-cols-2">
          {share.revision.markers.map((marker) => (
            <article key={marker.id} className="rounded-md border border-emerald-900/15 p-3">
              <p className="font-medium text-emerald-950">{marker.species}</p>
              <p className="text-sm text-emerald-900/70">Status: {marker.status}</p>
              <p className="text-sm text-emerald-900/70">{marker.notes || "No notes"}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
