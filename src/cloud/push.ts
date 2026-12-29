import { request } from "./auth";
export const saveSubscription = (sub: PushSubscriptionJSON) =>
  request<void>("subscribe", { sub });
export const removeSubscription = (endpoint: string) =>
  request<void>("unsubscribe", { endpoint });
export const testPush = () => request<void>("testPush");
