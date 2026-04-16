"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      className="rounded-md border border-[#e7e5dc] px-3 py-2 text-sm text-[#191415] hover:bg-[#f7f7f6]"
      onClick={() => signOut({ callbackUrl: "/auth/signin" })}
      type="button"
    >
      Sign out
    </button>
  );
}
