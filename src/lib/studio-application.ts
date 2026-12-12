export const APPLICATION_STATUSES = ["pending", "active", "rejected"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  pending: "审核中",
  active: "已通过",
  rejected: "已拒绝",
};

export type StudioApplication = {
  id: string;
  name: string;
  details: string;
  status: ApplicationStatus;
  reason: string | null;
  studioId: string | null;
  applicantId: string;
  submittedAt: string;
  reviewedAt: string | null;
};
