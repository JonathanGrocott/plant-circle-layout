import Link from "next/link";
import { SignOutButton } from "@/components/signout-button";

export function AppNav(props: { email?: string | null; orgName: string; role: string }) {
  return (
    <header className="border-b border-[#3e6f63]/35 bg-[#649084] text-[#f7f3ea] shadow-sm backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4">
        <div className="flex items-center gap-6">
          <Link href="/app" className="text-xl font-semibold tracking-tight text-[#f7f3ea]">
            Plant Circle Spatial
          </Link>
          <nav className="flex items-center gap-3 text-sm text-[#f7f3ea]/85">
            <Link href="/app" className="rounded px-2 py-1 hover:bg-[#f7f3ea]/15">
              Plans
            </Link>
            <Link href="/tasks" className="rounded px-2 py-1 hover:bg-[#f7f3ea]/15">
              Care Tasks
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3 text-sm text-[#f7f3ea]/85">
          <span>{props.orgName}</span>
          <span className="rounded bg-[#3e6f63]/75 px-2 py-1 uppercase">{props.role}</span>
          <span className="hidden md:inline">{props.email}</span>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
