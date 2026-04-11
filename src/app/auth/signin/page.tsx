"use client";

import { FormEvent, useState } from "react";
import { signIn } from "next-auth/react";

export default function SignInPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("");

  async function loginWithEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");

    const result = await signIn("email", {
      email,
      callbackUrl: "/app",
      redirect: false,
    });

    if (result?.error) {
      setStatus(result.error);
      return;
    }

    setStatus("Magic link sent. Check your inbox.");
  }

  async function loginWithDevCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("");

    const result = await signIn("credentials", {
      email,
      callbackUrl: "/app",
      redirect: true,
    });

    if (result?.error) {
      setStatus(result.error);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl items-center px-4">
      <section className="w-full overflow-hidden rounded-2xl border border-[#3e6f63]/25 bg-[#f6f2e8]/95 shadow-xl">
        <div className="bg-[linear-gradient(120deg,rgba(47,59,53,0.78),rgba(47,59,53,0.4)),url('/brand/plantcircle-hero.jpg')] bg-cover bg-center px-8 py-10 text-white">
          <h1 className="text-4xl font-semibold tracking-tight">Plant Circle Spatial</h1>
          <p className="mt-2 max-w-2xl text-white/90">
            Annotate scanned floor plans with plant placements and recurring care workflows.
          </p>
        </div>
        <div className="p-8">
        <div className="grid gap-4 md:grid-cols-2">
          <form onSubmit={loginWithEmail} className="space-y-3 rounded-xl border border-[#3e6f63]/20 bg-white/70 p-4">
            <h2 className="text-sm font-semibold uppercase text-[#2f3b35]">Magic Link</h2>
            <input
              className="w-full rounded-md border border-[#3e6f63]/25 bg-white px-3 py-2"
              type="email"
              placeholder="you@plantcircle.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <button className="rounded-md bg-[#649084] px-4 py-2 text-white transition hover:bg-[#3e6f63]" type="submit">
              Send Magic Link
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-[#3e6f63]/20 bg-white/70 p-4">
            <h2 className="text-sm font-semibold uppercase text-[#2f3b35]">Google / Dev</h2>
            <button
              className="block w-full rounded-md border border-[#649084] px-4 py-2 text-left text-[#2f3b35] transition hover:bg-[#649084]/8"
              type="button"
              onClick={() => signIn("google", { callbackUrl: "/app" })}
            >
              Continue with Google
            </button>
            <form onSubmit={loginWithDevCredentials} className="space-y-2">
              <input
                className="w-full rounded-md border border-[#3e6f63]/25 bg-white px-3 py-2"
                type="email"
                placeholder="dev@plantcircle.local"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <button className="w-full rounded-md bg-[#2f3b35] px-4 py-2 text-white transition hover:bg-[#24302b]" type="submit">
                Development Login
              </button>
            </form>
          </div>
        </div>

        {status ? <p className="mt-4 text-sm text-[#3e6f63]">{status}</p> : null}
        </div>
      </section>
    </main>
  );
}
