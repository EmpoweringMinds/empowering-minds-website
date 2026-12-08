import { useEffect, useState } from "react";
import { NavLink, Outlet, Link, useNavigate } from "react-router-dom";
import { fetchAdminSession } from "../adminSession";
import { adminApiUrl } from "../api";

const navLinkClass = ({ isActive }) =>
  [
    "block rounded-lg px-3 py-2 text-sm font-medium transition-colors text-[var(--color-surface-warm)]",
    isActive
      ? "bg-[var(--color-secondary)] text-white"
      : "text-stone-600 hover:bg-[var(--color-surface-warm)] hover:text-stone-950",
  ].join(" ");

export default function AdminLayout() {
  const navigate = useNavigate();
  const [admin, setAdmin] = useState(null);
  const [authState, setAuthState] = useState("checking");
  const [authError, setAuthError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetchAdminSession(controller.signal)
      .then((adminData) => {
        if (!adminData) {
          navigate("/admin/login", { replace: true });
          return;
        }

        setAdmin(adminData);
        setAuthState("authenticated");
      })
      .catch((error) => {
        if (error.name === "AbortError") return;

        console.error("Admin session check failed:", error);
        setAuthError(
          error.message || "Unable to connect to the authentication service."
        );
        setAuthState("error");
      });

    return () => controller.abort();
  }, [navigate]);

  const handleRetry = async () => {
    setAuthState("checking");
    setAuthError("");

    try {
      const adminData = await fetchAdminSession();

      if (!adminData) {
        navigate("/admin/login", { replace: true });
        return;
      }

      setAdmin(adminData);
      setAuthState("authenticated");
    } catch (error) {
      console.error("Admin session check failed:", error);
      setAuthError(
        error.message || "Unable to connect to the authentication service."
      );
      setAuthState("error");
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    setAuthError("");
    try {
      const response = await fetch(adminApiUrl("/api/admin/logout"), {
        method: "POST",
        credentials: "include",
        headers: { "X-Admin-Request": "1" },
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Unable to sign out.");
      setAdmin(null);
      navigate("/admin/login", { replace: true });
    } catch (error) {
      console.error("Admin logout failed:", error);
      setAuthError(error.message || "Unable to sign out. Please try again.");
    } finally {
      setLoggingOut(false);
    }
  };

  if (authState === "checking") {
    return (
      <main className="grid min-h-screen place-items-center bg-stone-100 px-5" aria-live="polite">
        <p className="text-sm text-stone-600">Checking your session...</p>
      </main>
    );
  }

  if (authState === "error") {
    return (
      <main className="grid min-h-screen place-items-center bg-stone-100 px-5 py-12">
        <section className="w-full max-w-md rounded-xl border border-stone-200 bg-white p-6">
          <h1 className="text-lg font-semibold">Unable to verify your session</h1>
          <p className="mt-2 text-sm leading-6 text-stone-600">{authError}</p>
          <button
            type="button"
            onClick={handleRetry}
            className="mt-5 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-stone-700"
          >
            Try again
          </button>
          <button type="button" onClick={() => navigate("/admin/login", { replace: true })} className="ml-3 text-sm font-medium text-stone-600 underline underline-offset-4">
            Go to sign in
          </button>
        </section>
      </main>
    );
  }

  if (authState !== "authenticated" || !admin) return null;

  return (
    <div className="min-h-screen bg-[var(--color-surface-warm)] text-stone-900 academy-theme">
      <header className="border-b border-stone-200 bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-text-primary)]">Empowering Minds</p>
            <p className="mt-1 text-lg font-semibold text-[var(--color-text-primary)]">Admin portal</p>
            <p className="mt-1 text-xs text-[var(--color-text-muted)]">Signed in as {admin.email} · {admin.role}</p>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/" className="hidden text-sm font-medium text-[var(--color-olive)] underline-offset-4 hover:text-[var(--color-text-muted)] hover:underline sm:inline">View public website</Link>
            <button type="button" onClick={handleLogout} disabled={loggingOut} className="rounded-lg border border-[var(--color-soft-accent)] px-3 py-2 text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-blush)] disabled:cursor-wait disabled:opacity-60">
              {loggingOut ? "Signing out..." : "Sign out"}
            </button>
          </div>
        </div>
      </header>

      {authError && <div role="alert" className="mx-auto mt-4 max-w-7xl px-5 text-sm text-red-700 sm:px-8">{authError}</div>}

      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 sm:px-8 md:grid-cols-[210px_minmax(0,1fr)] md:py-8 academy-theme">
        <aside className="rounded-xl border border-stone-200 bg-[var(--color-primary)] p-3">
          <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-[var(--color-background)]">Workspace</p>
          <nav aria-label="Admin navigation" className="space-y-1">
            <NavLink to="/admin" end className={navLinkClass}>Overview</NavLink>
            <NavLink to="/admin/leads" className={navLinkClass}>Leads</NavLink>
          </nav>
        </aside>
        <main className="min-w-0"><Outlet context={{ admin }} /></main>
      </div>
    </div>
  );
}
