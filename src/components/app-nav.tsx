import Image from "next/image";
import Link from "next/link";
import { SignOutButton } from "@/components/signout-button";

export function AppNav(props: { email?: string | null; role: string }) {
  return (
    <header className="border-b border-[#e7e5dc] bg-white text-[#191415]">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-4">
        <div className="flex items-center gap-6">
          <Link href="/app" className="flex items-center gap-3">
            <Image
              alt="Plant Circle"
              className="h-[54px] w-[54px] object-contain"
              height={54}
              src="/brand/plantcircle-logo-black.png"
              width={54}
            />
            <span className="text-base font-medium tracking-wide text-[#191415]">Plant Circle Layouts</span>
          </Link>
          <nav className="flex items-center gap-3 text-sm text-[#191415]">
            <Link href="/app" className="rounded px-2 py-1 hover:bg-[#f7f7f6]">
              Plans
            </Link>
            {props.role !== "CLIENT" ? (
              <Link href="/tasks" className="rounded px-2 py-1 hover:bg-[#f7f7f6]">
                Care Tasks
              </Link>
            ) : null}
            {props.role === "ADMIN" ? (
              <Link href="/team" className="rounded px-2 py-1 hover:bg-[#f7f7f6]">
                Team
              </Link>
            ) : null}
          </nav>
        </div>

        <div className="flex items-center gap-3 text-sm text-[#191415]">
          <span className="rounded border border-[#e7e5dc] bg-[#f7f7f6] px-2 py-1 uppercase">{props.role}</span>
          <span className="hidden md:inline">{props.email}</span>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
