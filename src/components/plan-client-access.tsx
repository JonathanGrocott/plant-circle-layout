"use client";

import { useEffect, useMemo, useState } from "react";

type ClientAccessItem = {
  userId: string;
  name: string | null;
  email: string | null;
  hasAccess: boolean;
};

export function PlanClientAccess({ planId }: { planId: string }) {
  const [clients, setClients] = useState<ClientAccessItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [origin, setOrigin] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [workingUserId, setWorkingUserId] = useState<string | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        setLoading(true);
        const response = await fetch(`/api/plans/${planId}/client-access`);
        if (!response.ok) {
          throw new Error("Could not load client access");
        }
        const payload = (await response.json()) as { clients: ClientAccessItem[] };
        if (!cancelled) {
          setClients(payload.clients ?? []);
        }
      } catch (error) {
        if (!cancelled) {
          setStatusMessage(error instanceof Error ? error.message : "Could not load client access.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [planId]);

  const accessCount = useMemo(() => clients.filter((client) => client.hasAccess).length, [clients]);
  const shareLink = `${origin || ""}/plans/${planId}`;

  async function toggleClientAccess(client: ClientAccessItem, nextHasAccess: boolean) {
    setWorkingUserId(client.userId);
    setStatusMessage("");
    try {
      const response = await fetch(`/api/plans/${planId}/client-access`, {
        method: nextHasAccess ? "POST" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: client.userId,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Could not update access");
      }

      setClients((current) =>
        current.map((item) =>
          item.userId === client.userId
            ? {
                ...item,
                hasAccess: nextHasAccess,
              }
            : item,
        ),
      );
      setStatusMessage(nextHasAccess ? "Client access granted." : "Client access revoked.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not update access.");
    } finally {
      setWorkingUserId(null);
    }
  }

  async function copyShareLink() {
    setStatusMessage("");
    try {
      await navigator.clipboard.writeText(shareLink);
      setStatusMessage("Share link copied.");
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = shareLink;
      textArea.style.position = "fixed";
      textArea.style.left = "-9999px";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      const success = document.execCommand("copy");
      document.body.removeChild(textArea);
      if (!success) {
        throw new Error("copy-failed");
      }
      setStatusMessage("Share link copied.");
    }
  }

  return (
    <section className="rounded-xl border border-emerald-900/15 bg-white/95 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-emerald-950">Client Access</h2>
          <p className="text-sm text-emerald-900/70">
            Grant a client access to this layout only. Share the direct plan link after enabling access.
          </p>
        </div>
        <p className="text-sm text-emerald-900/70">Clients with access: {accessCount}</p>
      </div>

      <div className="mt-3 rounded-md border border-emerald-900/10 bg-white/80 p-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-emerald-900/70">Share link</p>
          <button
            className="rounded-md border border-emerald-700 bg-white px-2 py-1 text-xs font-medium text-emerald-800"
            onClick={() => void copyShareLink()}
            type="button"
          >
            Copy Link
          </button>
        </div>
        <p className="break-all text-sm text-emerald-950">{shareLink}</p>
      </div>

      {loading ? <p className="mt-3 text-sm text-emerald-900/70">Loading clients...</p> : null}
      {!loading && clients.length === 0 ? (
        <p className="mt-3 text-sm text-emerald-900/70">No CLIENT users exist yet. Add them in Team Admin.</p>
      ) : null}

      <div className="mt-3 space-y-2">
        {clients.map((client) => (
          <article
            key={client.userId}
            className="flex items-center justify-between gap-2 rounded-md border border-emerald-900/15 bg-white/90 px-3 py-2"
          >
            <div>
              <p className="text-sm font-medium text-emerald-950">{client.name ?? client.email ?? "Unnamed Client"}</p>
              <p className="text-xs text-emerald-900/70">{client.email ?? "No email"}</p>
            </div>
            <button
              className={`rounded-md px-3 py-2 text-xs font-medium ${
                client.hasAccess
                  ? "border border-red-300 bg-red-50 text-red-700"
                  : "border border-emerald-700 bg-white text-emerald-800"
              }`}
              disabled={workingUserId === client.userId}
              onClick={() => void toggleClientAccess(client, !client.hasAccess)}
              type="button"
            >
              {client.hasAccess ? "Revoke Access" : "Grant Access"}
            </button>
          </article>
        ))}
      </div>

      {statusMessage ? <p className="mt-3 text-sm text-emerald-900/70">{statusMessage}</p> : null}
    </section>
  );
}
