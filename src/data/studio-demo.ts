import type { StudioRole } from "@/lib/studio-roles";

export type DemoMember = {
  id: string;
  name: string;
  email: string;
  role: StudioRole;
  status: "active" | "invited" | "removed";
  lastActiveAt: string | null;
};

export type DemoInvite = {
  id: string;
  email: string;
  role: StudioRole;
  expiresAt: string;
  link: string;
  revoked: boolean;
};

export const demoStudioMeta = {
  id: "local-studio",
  name: "三兄弟工作室",
  role: "owner" as StudioRole,
};

export const demoMembers: DemoMember[] = [
  {
    id: "m1",
    name: "阿诚",
    email: "cheng@sanxiongdi.local",
    role: "owner",
    status: "active",
    lastActiveAt: "2026-11-14T08:42:00.000Z",
  },
  {
    id: "m2",
    name: "小雨",
    email: "yu@sanxiongdi.local",
    role: "roaster",
    status: "active",
    lastActiveAt: "2026-11-14T07:10:00.000Z",
  },
  {
    id: "m3",
    name: "访客",
    email: "guest@example.com",
    role: "viewer",
    status: "active",
    lastActiveAt: null,
  },
];

export const demoInvites: DemoInvite[] = [
  {
    id: "inv1",
    email: "new@example.com",
    role: "manager",
    expiresAt: "2026-11-22T00:00:00.000Z",
    link: "http://127.0.0.1:3847/login?invite=demo-token-pending",
    revoked: false,
  },
];

export const demoSyncState = {
  mode: "local" as "local" | "cloud",
  projectUrl: null as string | null,
  userEmail: null as string | null,
  studioName: "三兄弟工作室",
  lastPullAt: null as string | null,
  lastPushAt: null as string | null,
  pendingChanges: 0,
  online: true,
  devices: [
    { id: "d1", label: "工作室电脑", lastSeenAt: "2026-11-15T01:00:00.000Z" },
    { id: "d2", label: "机边手机", lastSeenAt: "2026-11-14T23:50:00.000Z" },
  ],
  conflicts: [] as Array<{ id: string; reason: string }>,
};
