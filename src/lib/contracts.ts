export type Vec3 = [number, number, number];

export type MarkerCareSummary = {
  openTaskCount: number;
  overdueTaskCount: number;
  nextDueAt: string | null;
  lastCompletedAt: string | null;
};

export type MarkerDTO = {
  id: string;
  revisionId: string;
  species: string;
  potSize: string | null;
  lightNeeds: string | null;
  wateringCadenceDays: number | null;
  ownerRole: "ADMIN" | "DESIGNER" | "CARE";
  status: "PROPOSED" | "APPROVED" | "INSTALLED" | "NEEDS_ATTENTION" | "ARCHIVED";
  notes: string | null;
  photos: string[];
  position: Vec3;
  normal: Vec3;
  care: MarkerCareSummary;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export type RevisionDTO = {
  id: string;
  planId: string;
  revisionNo: number;
  basedOnRevisionNo: number | null;
  status: "DRAFT" | "PUBLISHED";
  createdAt: string | Date;
  notes: string | null;
  markers: MarkerDTO[];
};
