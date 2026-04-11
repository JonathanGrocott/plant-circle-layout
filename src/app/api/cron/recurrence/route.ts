import { z } from "zod";
import { env } from "@/lib/env";
import { badRequest, forbidden, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { generateRecurringTasksForDate } from "@/lib/tasks";

const requestSchema = z.object({
  date: z.string().datetime().optional(),
  organizationId: z.string().optional(),
});

function cronAuthorized(request: Request) {
  if (!env.CRON_SECRET) {
    return true;
  }

  const bearer = request.headers.get("authorization");
  const custom = request.headers.get("x-cron-secret");

  return bearer === `Bearer ${env.CRON_SECRET}` || custom === env.CRON_SECRET;
}

async function runRecurrence(input: { date?: string; organizationId?: string }) {
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) {
    return badRequest("Invalid cron payload", parsed.error.flatten());
  }

  const date = parsed.data.date ? new Date(parsed.data.date) : new Date();
  const orgIds = parsed.data.organizationId
    ? [parsed.data.organizationId]
    : (await prisma.organization.findMany({ select: { id: true } })).map((item) => item.id);

  const results = [] as Array<{ organizationId: string; created: number; scannedMarkers: number }>;

  for (const organizationId of orgIds) {
    const result = await generateRecurringTasksForDate({
      organizationId,
      date,
    });

    results.push({
      organizationId,
      created: result.created,
      scannedMarkers: result.scannedMarkers,
    });
  }

  return ok({
    ranAt: new Date().toISOString(),
    organizations: results,
  });
}

export async function POST(request: Request) {
  if (!cronAuthorized(request)) {
    return forbidden("Invalid cron secret");
  }

  const body = await request.json().catch(() => ({}));
  return runRecurrence(body);
}

export async function GET(request: Request) {
  if (!cronAuthorized(request)) {
    return forbidden("Invalid cron secret");
  }

  const url = new URL(request.url);
  return runRecurrence({
    date: url.searchParams.get("date") ?? undefined,
    organizationId: url.searchParams.get("organizationId") ?? undefined,
  });
}

export async function PUT(request: Request) {
  if (!cronAuthorized(request)) {
    return forbidden("Invalid cron secret");
  }

  const body = await request.json().catch(() => ({}));
  return runRecurrence(body);
}
