"use client";

import { FormEvent, useEffect, useState } from "react";
import Image from "next/image";
import { getProviders, signIn } from "next-auth/react";

const authErrorMessages: Record<string, string> = {
  AccessDenied: "Google could not confirm this email address. Try a verified Google account or ask an admin to check the invite email.",
  OAuthAccountNotLinked:
    "This email is already invited. Continue with the same verified Google email and Plant Circle will connect it automatically.",
};

export default function SignInPage() {
  const [email, setEmail] = useState("");
  const [devEmail, setDevEmail] = useState("");
  const [status, setStatus] = useState(() => {
    if (typeof window === "undefined") {
      return "";
    }

    const params = new URLSearchParams(window.location.search);
    const error = params.get("error");
    return error ? authErrorMessages[error] ?? `Sign-in error: ${error}` : "";
  });
  const [providerIds, setProviderIds] = useState<string[]>([]);

  useEffect(() => {
    async function loadProviders() {
      const providers = await getProviders();
      setProviderIds(providers ? Object.keys(providers) : []);
    }

    void loadProviders();
  }, []);

  const hasEmailProvider = providerIds.includes("email");
  const hasGoogleProvider = providerIds.includes("google");
  const hasCredentialsProvider = providerIds.includes("credentials");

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
      email: devEmail,
      callbackUrl: "/app",
      redirect: true,
    });

    if (result?.error) {
      setStatus(result.error);
    }
  }

  async function loginWithGoogle() {
    setStatus("");
    await signIn("google", {
      callbackUrl: "/app",
    });
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl items-center px-4 py-10">
      <section className="w-full overflow-hidden rounded-2xl border border-[#e7e5dc] bg-white shadow-sm">
        <div className="bg-[linear-gradient(120deg,rgba(255,255,255,0.72),rgba(255,255,255,0.86)),url('/brand/plantcircle-calatheas.jpg')] bg-cover bg-center px-8 py-10">
          <div className="flex items-center gap-3">
            <Image
              alt="Plant Circle"
              className="h-12 w-12 object-contain"
              height={48}
              src="/brand/plantcircle-logo-black.png"
              width={48}
            />
            <h1 className="text-4xl tracking-tight text-[#191415]">Plant Circle Layouts</h1>
          </div>
          <p className="mt-3 max-w-2xl text-[#191415]/80">
            Annotate scanned floor plans with plant placements and recurring care workflows.
          </p>
        </div>
        <div className="p-8">
          <div className="grid gap-4 md:grid-cols-2">
            {hasEmailProvider ? (
              <form onSubmit={loginWithEmail} className="space-y-3 rounded-xl border border-[#e7e5dc] bg-[#f7f7f6] p-4">
                <h2 className="text-sm font-semibold uppercase text-[#191415]">Magic Link</h2>
                <input
                  className="w-full rounded-md border border-[#d1d1d1] bg-white px-3 py-2"
                  type="email"
                  placeholder="you@plantcircle.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
                <button className="rounded-md bg-[#649084] px-4 py-2 text-white hover:opacity-90" type="submit">
                  Send Magic Link
                </button>
              </form>
            ) : null}

            <div className="space-y-3 rounded-xl border border-[#e7e5dc] bg-[#f7f7f6] p-4">
              <h2 className="text-sm font-semibold uppercase text-[#191415]">Google / Dev</h2>
              {hasGoogleProvider ? (
                <button
                  className="block w-full rounded-md border border-[#d1d1d1] bg-white px-4 py-2 text-left text-[#191415] transition hover:border-[#649084]"
                  type="button"
                  onClick={loginWithGoogle}
                >
                  Continue with Google
                </button>
              ) : null}
              {hasCredentialsProvider ? (
                <form onSubmit={loginWithDevCredentials} className="space-y-2">
                  <input
                    className="w-full rounded-md border border-[#d1d1d1] bg-white px-3 py-2"
                    type="email"
                    placeholder="dev@plantcircle.local"
                    value={devEmail}
                    onChange={(event) => setDevEmail(event.target.value)}
                    required
                  />
                  <button className="w-full rounded-md bg-[#191415] px-4 py-2 text-white hover:opacity-90" type="submit">
                    Development Login
                  </button>
                </form>
              ) : null}
              {!hasGoogleProvider && !hasCredentialsProvider ? (
                <p className="text-sm text-[#191415]/70">No interactive sign-in providers are currently configured.</p>
              ) : null}
            </div>
          </div>

          {status ? <p className="mt-4 text-sm text-[#191415]/70">{status}</p> : null}
        </div>
      </section>
    </main>
  );
}
