"use client";

import { useState } from "react";
import type { AppRole } from "@prisma/client";

type TeamMember = {
  id: string;
  role: AppRole;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
  };
};

type ClientAccessAudit = {
  userId: string;
  name: string | null;
  email: string | null;
  plans: Array<{
    planId: string;
    siteName: string;
    revisionLabel: string;
    href: string;
  }>;
};

const roleOptions: AppRole[] = ["CLIENT", "CARE", "DESIGNER", "ADMIN"];

export function TeamAdmin({
  initialMembers,
  currentUserId,
  initialClientAudit,
  initialAuditUpdatedAt,
}: {
  initialMembers: TeamMember[];
  currentUserId: string;
  initialClientAudit: ClientAccessAudit[];
  initialAuditUpdatedAt: string;
}) {
  const [members, setMembers] = useState(initialMembers);
  const [clientAudit, setClientAudit] = useState(initialClientAudit);
  const [auditUpdatedAt, setAuditUpdatedAt] = useState(initialAuditUpdatedAt);
  const [statusMessage, setStatusMessage] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<AppRole>("CARE");
  const [savingInvite, setSavingInvite] = useState(false);
  const [savingRoleFor, setSavingRoleFor] = useState<string | null>(null);

  async function saveRole(memberId: string, role: AppRole) {
    setSavingRoleFor(memberId);
    setStatusMessage("");
    try {
      const response = await fetch("/api/team/members", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ membershipId: memberId, role }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Role update failed");
      }

      const payload = (await response.json()) as { member: TeamMember };
      setMembers((current) => current.map((member) => (member.id === memberId ? payload.member : member)));
      setClientAudit((current) =>
        payload.member.role === "CLIENT"
          ? current.some((item) => item.userId === payload.member.user.id)
            ? current.map((item) =>
                item.userId === payload.member.user.id
                  ? {
                      ...item,
                      name: payload.member.user.name,
                      email: payload.member.user.email,
                    }
                  : item,
              )
            : [
                ...current,
                {
                  userId: payload.member.user.id,
                  name: payload.member.user.name,
                  email: payload.member.user.email,
                  plans: [],
                },
              ]
          : current.filter((item) => item.userId !== payload.member.user.id),
      );
      setAuditUpdatedAt(new Date().toISOString());
      setStatusMessage("Role updated.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Role update failed.");
    } finally {
      setSavingRoleFor(null);
    }
  }

  async function inviteOrAddMember() {
    const email = inviteEmail.trim().toLowerCase();
    if (!email) {
      setStatusMessage("Enter an email address.");
      return;
    }

    setSavingInvite(true);
    setStatusMessage("");
    try {
      const response = await fetch("/api/team/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          role: inviteRole,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Could not add team member");
      }

      const payload = (await response.json()) as { member: TeamMember };
      setMembers((current) => {
        const existingIndex = current.findIndex((item) => item.id === payload.member.id);
        if (existingIndex >= 0) {
          const next = [...current];
          next[existingIndex] = payload.member;
          return next;
        }
        return [payload.member, ...current];
      });
      setClientAudit((current) => {
        if (payload.member.role === "CLIENT") {
          if (current.some((item) => item.userId === payload.member.user.id)) {
            return current.map((item) =>
              item.userId === payload.member.user.id
                ? {
                    ...item,
                    name: payload.member.user.name,
                    email: payload.member.user.email,
                  }
                : item,
            );
          }
          return [
            {
              userId: payload.member.user.id,
              name: payload.member.user.name,
              email: payload.member.user.email,
              plans: [],
            },
            ...current,
          ];
        }

        return current.filter((item) => item.userId !== payload.member.user.id);
      });
      setAuditUpdatedAt(new Date().toISOString());
      setInviteEmail("");
      setInviteRole("CARE");
      setStatusMessage("Team member added or updated.");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "Could not add team member.");
    } finally {
      setSavingInvite(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-emerald-900/15 bg-white/95 p-4">
        <h2 className="text-lg font-semibold text-emerald-950">Add Team Member</h2>
        <p className="mt-1 text-sm text-emerald-900/70">Add by email and choose role. Existing members are updated.</p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex min-w-[260px] flex-1 flex-col gap-1 text-xs font-medium text-emerald-900/75">
            Email
            <input
              className="rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
              value={inviteEmail}
              onChange={(event) => setInviteEmail(event.target.value)}
              placeholder="worker@plantcircle.com"
            />
          </label>
          <label className="flex min-w-[180px] flex-col gap-1 text-xs font-medium text-emerald-900/75">
            Role
            <select
              className="rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
              value={inviteRole}
              onChange={(event) => setInviteRole(event.target.value as AppRole)}
            >
              {roleOptions.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
          </label>
          <button
            className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:bg-emerald-300"
            disabled={savingInvite}
            onClick={() => void inviteOrAddMember()}
            type="button"
          >
            {savingInvite ? "Saving..." : "Add / Update"}
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-emerald-900/15 bg-white/95 p-4">
        <h2 className="text-lg font-semibold text-emerald-950">Team Roles</h2>
        <div className="mt-3 space-y-2">
          {members.map((member) => {
            const isSelf = member.user.id === currentUserId;
            return (
              <article
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-900/15 bg-white/90 px-3 py-2"
              >
                <div>
                  <p className="text-sm font-medium text-emerald-950">{member.user.name ?? member.user.email ?? "Unnamed"}</p>
                  <p className="text-xs text-emerald-900/70">{member.user.email ?? "No email"}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    className="rounded-md border border-emerald-900/20 px-2 py-1 text-sm"
                    value={member.role}
                    onChange={(event) => void saveRole(member.id, event.target.value as AppRole)}
                    disabled={savingRoleFor === member.id}
                  >
                    {roleOptions.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                  {isSelf ? <span className="text-xs text-emerald-900/60">You</span> : null}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-emerald-900/15 bg-white/95 p-4">
        <h2 className="text-lg font-semibold text-emerald-950">Client Access Audit</h2>
        <p className="mt-1 text-sm text-emerald-900/70">Which client can access which layouts.</p>
        <p className="mt-1 text-xs text-emerald-900/60">Last updated: {new Date(auditUpdatedAt).toLocaleString()}</p>
        <div className="mt-3 space-y-2">
          {clientAudit.length === 0 ? (
            <p className="text-sm text-emerald-900/70">No client users yet.</p>
          ) : (
            clientAudit.map((client) => (
              <article key={client.userId} className="rounded-md border border-emerald-900/15 bg-white/90 p-3">
                <p className="text-sm font-medium text-emerald-950">{client.name ?? client.email ?? "Unnamed Client"}</p>
                <p className="text-xs text-emerald-900/70">{client.email ?? "No email"}</p>
                {client.plans.length === 0 ? (
                  <p className="mt-2 text-xs text-emerald-900/70">No layouts assigned.</p>
                ) : (
                  <ul className="mt-2 list-disc pl-5 text-xs text-emerald-900/80">
                    {client.plans.map((plan) => (
                      <li key={`${client.userId}-${plan.planId}`}>
                        <a className="underline decoration-emerald-700/40 underline-offset-2" href={plan.href}>
                          {plan.siteName} · {plan.revisionLabel}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </div>
      </section>

      {statusMessage ? <p className="text-sm text-emerald-900/70">{statusMessage}</p> : null}
    </div>
  );
}
