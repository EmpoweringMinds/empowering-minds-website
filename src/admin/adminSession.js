import { adminApiUrl } from "./api";

export async function fetchAdminSession(signal) {
  const response = await fetch(adminApiUrl("/api/admin/me"), {
    method: "GET",
    credentials: "include",
    signal,
  });

  const data = await response.json().catch(() => null);

  if (response.status === 401) {
    return null;
  }

  if (!response.ok || !data?.success || !data?.admin) {
    throw new Error(
      data?.error || "Could not verify your admin session."
    );
  }

  return data.admin;
}