import { AppRole } from "@prisma/client";

const rank: Record<AppRole, number> = {
  CLIENT: 0,
  CARE: 1,
  DESIGNER: 2,
  ADMIN: 3,
};

export function hasRole(current: AppRole, required: AppRole) {
  return rank[current] >= rank[required];
}

export function canEditPlans(role: AppRole) {
  return hasRole(role, "DESIGNER");
}

export function canPublish(role: AppRole) {
  return hasRole(role, "DESIGNER");
}

export function canManageTasks(role: AppRole) {
  return hasRole(role, "CARE");
}

export function canAdmin(role: AppRole) {
  return hasRole(role, "ADMIN");
}

export function isClientRole(role: AppRole) {
  return role === "CLIENT";
}
