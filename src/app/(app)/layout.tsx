import { AppNav } from "@/components/app-nav";
import { requireAuth } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAuth();

  return (
    <div className="min-h-screen">
      <AppNav email={session.user.email} role={session.user.role} />
      <main className="app-shell mx-auto w-full max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
