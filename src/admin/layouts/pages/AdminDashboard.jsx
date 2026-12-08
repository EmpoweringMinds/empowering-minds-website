import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import { adminApiUrl } from "../../api.js";

function formatDate(value) {
  if (!value) return "—";

  // SQLite datetime values are stored without a timezone suffix and represent UTC.
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

const statusStyles = {
  new: "bg-[var(--color-olive)]/40 text-[var(--color-text-muted)] ring-[var(--color-olive)]",
  contacted: "bg-[var(--color-rust)]/40 text-[var(--color-soft-accent)] ring-[var(--color-rust)]",
  closed: "bg-[var(--color-taupe)]/40 text-[var(--color-text-muted)] ring-[var(--color-taupe)]",
};

function StatusLabel({ status }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ring-1 ring-inset academy-theme ${
        statusStyles[status] ?? "bg-stone-100 text-stone-600 ring-stone-200"
      }`}
    >
      {status || "Unknown"}
    </span>
  );
}

function SummaryCard({ label, value, detail, onClick, accent = "stone" }) {
  const accents = {
    stone: "border-[var(--color-cream)] border-[2px]",
    sky: "border-[var(--color-olive)] border-[2px]",
    amber: "border-[var(--color-rust)] border-[2px]",
    olive: "border-[var(--color-taupe)] border-[2px]",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border ${accents[accent]} bg-[var(--color-background)] p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-stone-400 focus:ring-offset-2`}
      aria-label={`${label}: ${value}. Open enquiries`}
    >
      <p className="text-base font-medium text-[var(--color-text-primary)]">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-[var(--color-text-primary)]">
        {value.toLocaleString("en-IN")}
      </p>
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]">{detail}</p>
    </button>
  );
}

function RecentLead({ lead }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <div className="min-w-0">
        <p className="truncate text-base font-semibold text-[var(--color-text-primary)]">
          {lead.name || "Unnamed enquiry"}
        </p>
        <p className="mt-1 truncate text-base text-[var(--color-text-secondary)]">
          {lead.service_title || "Service not specified"}
        </p>
        <p className="mt-1 text-sm text-[var(--color-text-muted)]">
          {(lead.intent || "Enquiry").toString()} · {formatDate(lead.created_at)}
        </p>
      </div>
      <div className="sm:shrink-0">
        <StatusLabel status={lead.status} />
      </div>
    </li>
  );
}

export default function AdminDashboard() {
  const { admin } = useOutletContext();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadOverview() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(adminApiUrl("/api/admin/overview"), {
          method: "GET",
          credentials: "include",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
          navigate("/admin/login", { replace: true });
          return;
        }

        if (!response.ok || data.success !== true) {
          throw new Error(data.error || "Unable to load the dashboard. Please try again.");
        }

        setOverview({
          summary: {
            total: Number(data.summary?.total ?? 0),
            new: Number(data.summary?.new ?? 0),
            contacted: Number(data.summary?.contacted ?? 0),
            closed: Number(data.summary?.closed ?? 0),
          },
          recentLeads: Array.isArray(data.recentLeads) ? data.recentLeads : [],
        });
      } catch (loadError) {
        if (loadError.name === "AbortError") return;
        setError(loadError.message || "Something went wrong while loading the dashboard.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadOverview();
    return () => controller.abort();
  }, [navigate, reloadKey]);

  const summary = overview?.summary;

  return (
    <section className="space-y-6 academy-theme">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--color-text-muted)]">
            Workspace
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--color-text-primary)]">
            Admin overview
          </h1>
          <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
            Welcome back{admin?.email ? `, ${admin.email}` : ""}. Here’s what needs your attention.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center rounded-lg border border-[var(--color-soft-accent)] px-4 py-2.5 text-sm font-medium text-[var(--color-text-secondary)] transition hover:bg-[var(--color-blush)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3"
        >
          <p className="text-sm text-red-800">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="text-sm font-semibold text-red-900 underline underline-offset-4"
          >
            Try again
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-live="polite">
        <SummaryCard
          label="Total enquiries"
          value={summary?.total ?? (loading ? "—" : 0)}
          detail="All enquiries received"
          onClick={() => navigate("/admin/leads")}
        />
        <SummaryCard
          label="New"
          value={summary?.new ?? (loading ? "—" : 0)}
          detail="Awaiting first follow-up"
          accent="sky"
          onClick={() => navigate("/admin/leads")}
        />
        <SummaryCard
          label="Contacted"
          value={summary?.contacted ?? (loading ? "—" : 0)}
          detail="Follow-up has started"
          accent="amber"
          onClick={() => navigate("/admin/leads")}
        />
        <SummaryCard
          label="Closed"
          value={summary?.closed ?? (loading ? "—" : 0)}
          detail="Marked as completed"
          accent="olive"
          onClick={() => navigate("/admin/leads")}
        />
      </div>

      <section className="overflow-hidden rounded-xl border border-stone-200 bg-white academy-theme shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 px-4 py-4 sm:px-5">
          <div>
            <h2 className="font-semibold text-[var(--color-text-primary)]">Recent enquiries</h2>
            <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
              The five most recently received enquiries.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/admin/leads")}
            className="text-sm font-semibold text-[var(--color-olive)] underline decoration-[var(--color-olive)] underline-offset-4 hover:text-stone-950"
          >
            View all enquiries
          </button>
        </div>

        {loading && !overview ? (
          <div className="space-y-4 p-5" aria-live="polite">
            {[1, 2, 3].map((item) => (
              <div key={item} className="animate-pulse space-y-2">
                <div className="h-4 w-1/3 rounded bg-stone-100" />
                <div className="h-3 w-1/2 rounded bg-stone-100" />
              </div>
            ))}
          </div>
        ) : overview?.recentLeads?.length ? (
          <ul className="divide-y divide-stone-100">
            {overview.recentLeads.map((lead) => (
              <RecentLead key={lead.id} lead={lead} />
            ))}
          </ul>
        ) : (
          <div className="px-5 py-10 text-center">
            <p className="font-medium text-stone-800">No enquiries yet</p>
            <p className="mt-1 text-sm text-stone-500">
              New enquiries will appear here when someone contacts the academy.
            </p>
          </div>
        )}
      </section>
    </section>
  );
}
