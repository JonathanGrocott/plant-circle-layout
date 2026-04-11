import { AppRole } from "@prisma/client";
import { auth } from "@/lib/auth";

export type ApiActor = {
  userId: string;
  orgId: string;
  role: AppRole;
};

export async function getApiActor(): Promise<ApiActor | null> {
  const session = await auth();
  if (!session?.user?.id || !session.user.orgId || !session.user.role) {
    return null;
  }

  return {
    userId: session.user.id,
    orgId: session.user.orgId,
    role: session.user.role,
  };
}
