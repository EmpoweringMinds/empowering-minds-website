const configuredApiBaseUrl = import.meta.env.VITE_API_BASE_URL;

export const API_BASE_URL = (
  configuredApiBaseUrl || "http://localhost:8787" || "https://spoke-increasingly-scoop-simon.trycloudflare.com"
).replace(/\/+$/, "");

export function adminApiUrl(path) {
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
