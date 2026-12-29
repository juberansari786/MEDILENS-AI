import { request } from "./auth";
export const permissions = [
  "schedule",
  "history",
  "medicines",
  "reminders",
  "alerts",
] as const;
export type Access = {
  id: string;
  email: string;
  permissions: string[];
  pending: boolean;
};
export const invite = (
  profileId: string,
  email: string,
  permissions: string[],
) => request<string>("invite", { profileId, email, permissions });
export const acceptInvite = (code: string) =>
  request<void>("accept", { code: code.trim() });
export const listAccess = (profileId: string) =>
  request<Access[]>("access", { profileId });
export const revoke = (id: string) => request<void>("revoke", { id });
