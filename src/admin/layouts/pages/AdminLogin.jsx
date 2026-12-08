import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { adminApiUrl } from "../../api";

export default function AdminLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function redirectIfAlreadyAuthenticated() {
      try {
        const response = await fetch(adminApiUrl("/api/admin/me"), {
          credentials: "include",
          signal: controller.signal,
        });
        if (response.ok) {
          const data = await response.json();
          if (data?.success && data?.admin) navigate("/admin", { replace: true });
        }
      } catch (requestError) {
        if (requestError.name !== "AbortError") console.warn("Could not check for an existing admin session.");
      }
    }
    redirectIfAlreadyAuthenticated();
    return () => controller.abort();
  }, [navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(adminApiUrl("/api/admin/login"), {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Admin-Request": "1",
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || "Sign-in failed. Check your details and try again.");
      }
      setPassword("");
      navigate("/admin", { replace: true });
    } catch (requestError) {
      console.error("Admin sign-in failed:", requestError);
      setError(requestError.message || "Unable to connect to the sign-in service. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--color-soft-accent)] px-5 py-12 text-stone-900 academy-theme">
      <section className="w-full max-w-md rounded-2xl border border-stone-200 bg-[var(--color-background)] p-7 shadow-sm sm:p-9">
        <Link to="/" className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--color-olive)] hover:text-[var(--color-text-secondary)]">Empowering Minds</Link>
        <h1 className="mt-8 text-2xl font-semibold tracking-tight">Admin sign in</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--color-text-muted)]">Sign in to manage enquiries and access the administration workspace.</p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-5">
          <div>
            <label htmlFor="admin-email" className="mb-2 block text-sm font-medium text-stone-700">Email address</label>
            <input id="admin-email" name="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-3 text-sm outline-none transition focus:border-stone-600 focus:ring-2 focus:ring-stone-200" />
          </div>
          <div>
            <label htmlFor="admin-password" className="mb-2 block text-sm font-medium text-stone-700">Password</label>
            <input id="admin-password" name="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-lg border border-stone-300 px-3 py-3 text-sm outline-none transition focus:border-stone-600 focus:ring-2 focus:ring-stone-200" />
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm leading-5 text-red-700">{error}</p>}
          <button type="submit" disabled={submitting} className="w-full rounded-lg bg-[var(--color-olive)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-wait disabled:opacity-60">
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-stone-500"><Link to="/" className="underline underline-offset-4 hover:text-stone-900">Return to the public website</Link></p>
      </section>
    </main>
  );
}
