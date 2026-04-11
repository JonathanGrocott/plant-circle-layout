"use client";

import { signOut } from "next-auth/react";

export function SignOutButton() {
  return (
    <button
      className="rounded-md border border-white/30 px-3 py-2 text-sm text-white hover:bg-white/10"
      onClick={() => signOut({ callbackUrl: "/auth/signin" })}
      type="button"
    >
      Sign out
    </button>
  );
}
