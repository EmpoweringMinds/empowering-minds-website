import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { adminApiUrl } from "../../api.js";

const PAGE_SIZE = 20;

const statusOptions = [
  { value: "", label: "All statuses" },
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "closed", label: "Closed" },
];

const intentOptions = [
  { value: "", label: "All enquiry types" },
  { value: "callback", label: "Callback" },
  { value: "demo", label: "Demo" },
];

const leadStatusOptions = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "closed", label: "Closed" },
];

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

function LeadStatusControl({ lead, onChange, disabled = false, compact = false }) {
  return (
    <label className={compact ? "inline-flex items-center gap-2" : "flex flex-col gap-1.5"}>
      {!compact && (
        <span className="text-xs font-medium text-[var(--color-text-secondary)]">
          Update status
        </span>
      )}
      <select
        aria-label={`Update status for ${lead.name || "this lead"}`}
        value={lead.status}
        onChange={(event) => onChange(lead, event.target.value)}
        disabled={disabled}
        className={`rounded-lg border border-[var(--color-taupe)] bg-[var(--color-background)] text-sm font-medium text-[var(--color-text-secondary)] outline-none transition focus:border-[var(--color-taupe)] focus:ring-2 focus:ring-[var(--color-taupe)]/40 disabled:cursor-wait disabled:opacity-60 ${
          compact ? "px-2.5 py-1.5" : "w-full px-3 py-2.5"
        }`}
      >
        {leadStatusOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function LeadDetails({ lead }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="font-semibold text-stone-900">{lead.name}</p>
      <a
        className="block break-all text-sm text-[var(--color-text-secondary)] underline-offset-2 hover:text-stone-950 hover:underline"
        href={`mailto:${lead.email}`}
      >
        {lead.email}
      </a>
      <a
        className="block text-sm text-stone-600 underline-offset-2 hover:text-stone-950 hover:underline"
        href={`tel:${lead.phone}`}
      >
        {lead.phone}
      </a>
      {lead.organization && (
        <p className="text-xs text-stone-500">{lead.organization}</p>
      )}
    </div>
  );
}

function LeadCard({ lead, onView, onStatusChange, updating }) {
  return (
    <article className="rounded-xl border border-stone-200 bg-white p-4 shadow-sm academy-theme">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <LeadDetails lead={lead} />
        <LeadStatusControl
          lead={lead}
          onChange={onStatusChange}
          disabled={updating}
          compact
        />
      </div>

      <div className="mt-4 grid gap-3 border-t border-stone-100 pt-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-400">
            Enquiry
          </p>
          <p className="mt-1 font-medium capitalize text-stone-800">
            {lead.intent}
          </p>
          <p className="text-stone-600">{lead.service_title || "Service not specified"}</p>
          {lead.service_group && (
            <p className="text-xs text-stone-500">{lead.service_group}</p>
          )}
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-stone-400">
            Received
          </p>
          <p className="mt-1 text-stone-700">{formatDate(lead.created_at)}</p>
        </div>
      </div>

      {lead.message && (
        <div className="mt-3 border-t border-stone-100 pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-stone-400">
            Message
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-stone-700">
            {lead.message}
          </p>
        </div>
      )}

      <div className="mt-4 border-t border-stone-100 pt-3">
        <button
          type="button"
          onClick={() => onView(lead)}
          className="w-full rounded-lg border border-stone-300 bg-stone-50 px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:border-stone-400 hover:bg-stone-100"
        >
          View details
        </button>
      </div>
    </article>
  );
}

function LeadDetailPanel({ lead, onClose, onStatusChange, updating, statusError }) {
  if (!lead) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        aria-label="Close lead details"
        onClick={onClose}
        className="absolute inset-0 bg-stone-950/50"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-detail-title"
        className="relative z-10 max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl academy-theme sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
              Enquiry details
            </p>
            <h2
              id="lead-detail-title"
              className="mt-2 text-xl font-semibold tracking-tight text-stone-950"
            >
              {lead.name || "Unnamed contact"}
            </h2>
            {lead.organization && (
              <p className="mt-1 text-sm text-stone-600">{lead.organization}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg border border-stone-200 px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-50"
          >
            Close
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <LeadStatusControl
            lead={lead}
            onChange={onStatusChange}
            disabled={updating}
          />
          <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium capitalize text-stone-600">
            {lead.intent || "Enquiry"}
          </span>
          <span className="text-xs text-stone-500">
            Received {formatDate(lead.created_at)}
          </span>
        </div>
        {statusError && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {statusError}
          </p>
        )}

        <div className="mt-6 rounded-xl border border-stone-200 bg-stone-50 p-4">
          <h3 className="text-sm font-semibold text-stone-900">Contact</h3>
          <div className="mt-3 space-y-2 text-sm text-stone-700">
            <p className="break-all">{lead.email || "No email provided"}</p>
            <p>{lead.phone || "No phone number provided"}</p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {lead.phone ? (
              <a
                href={`tel:${lead.phone}`}
                className="inline-flex min-w-24 items-center justify-center rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700"
              >
                Call
              </a>
            ) : (
              <span className="inline-flex min-w-24 items-center justify-center rounded-lg bg-stone-200 px-4 py-2.5 text-sm font-medium text-stone-500">
                No phone
              </span>
            )}
            {lead.email ? (
              <a
                href={`mailto:${lead.email}`}
                className="inline-flex min-w-24 items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:bg-stone-100"
              >
                Email
              </a>
            ) : (
              <span className="inline-flex min-w-24 items-center justify-center rounded-lg bg-stone-200 px-4 py-2.5 text-sm font-medium text-stone-500">
                No email
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Service
            </p>
            <p className="mt-1 text-sm font-medium text-stone-800">
              {lead.service_title || "Service not specified"}
            </p>
            <p className="mt-1 text-sm text-stone-600">
              {lead.service_group || "—"}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Enquiry type
            </p>
            <p className="mt-1 text-sm capitalize text-stone-800">
              {lead.intent || "—"}
            </p>
          </div>
        </div>

        <div className="mt-5 border-t border-stone-200 pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">
            Message
          </p>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-stone-700">
            {lead.message || "No message was included with this enquiry."}
          </p>
        </div>
      </section>
    </div>
  );
}

export default function AdminLeads() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [status, setStatus] = useState("");
  const [intent, setIntent] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedLead, setSelectedLead] = useState(null);
  const [updatingLeadId, setUpdatingLeadId] = useState(null);
  const [statusError, setStatusError] = useState("");
  const [statusFeedback, setStatusFeedback] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadLeads() {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        page: String(pagination.page),
        limit: String(PAGE_SIZE),
      });

      if (status) params.set("status", status);
      if (intent) params.set("intent", intent);
      if (search) params.set("q", search);

      try {
        const response = await fetch(
          adminApiUrl(`/api/admin/leads?${params.toString()}`),
          {
            method: "GET",
            credentials: "include",
            signal: controller.signal,
          }
        );

        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
          navigate("/admin/login", { replace: true });
          return;
        }

        if (!response.ok || data.success !== true) {
          throw new Error(data.error || "Unable to load enquiries. Please try again.");
        }

        setLeads(Array.isArray(data.leads) ? data.leads : []);
        setPagination((current) => ({
          ...current,
          ...(data.pagination ?? {}),
        }));
      } catch (loadError) {
        if (loadError.name === "AbortError") return;
        setError(loadError.message || "Something went wrong while loading enquiries.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadLeads();

    return () => controller.abort();
  }, [navigate, pagination.page, status, intent, search, reloadKey]);

  async function handleStatusChange(lead, nextStatus) {
    if (!lead?.id || !nextStatus || nextStatus === lead.status || updatingLeadId) {
      return;
    }

    setUpdatingLeadId(lead.id);
    setStatusError("");
    setStatusFeedback("");

    try {
      const response = await fetch(
        adminApiUrl(`/api/admin/leads/${encodeURIComponent(lead.id)}`),
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            "X-Admin-Request": "1",
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }

      if (!response.ok || data.success !== true || !data.lead) {
        throw new Error(data.error || "Unable to update this lead's status.");
      }

      setLeads((current) =>
        current.map((item) =>
          item.id === lead.id ? { ...item, ...data.lead } : item
        )
      );

      setSelectedLead((current) =>
        current?.id === lead.id ? { ...current, ...data.lead } : current
      );

      setStatusFeedback("Lead status updated.");
      setReloadKey((value) => value + 1);
    } catch (updateError) {
      setStatusError(
        updateError.message || "Something went wrong while updating the status."
      );
    } finally {
      setUpdatingLeadId(null);
    }
  }

  function handleFilterChange(setter, value) {
    setter(value);
    setPagination((current) => ({ ...current, page: 1 }));
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    setPagination((current) => ({ ...current, page: 1 }));
    setSearch(searchInput.trim());
  }

  function clearFilters() {
    setStatus("");
    setIntent("");
    setSearchInput("");
    setSearch("");
    setPagination((current) => ({ ...current, page: 1 }));
  }

  const hasFilters = Boolean(status || intent || search);

  return (
    <section className="space-y-6 academy-theme">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
            Enquiries
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-stone-950">
            Leads
          </h1>
          <p className="mt-2 text-sm text-stone-600">
            Review and follow up on incoming enquiries.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
          className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="rounded-xl border border-stone-200 bg-white p-4 sm:p-5">
        <form
          onSubmit={handleSearchSubmit}
          className="grid gap-3 md:grid-cols-[minmax(0,1fr)_190px_190px_auto]"
        >
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-stone-600">
              Search enquiries
            </span>
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Name, email, phone, organisation…"
              maxLength={100}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none transition placeholder:text-stone-400 focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-stone-600">
              Status
            </span>
            <select
              value={status}
              onChange={(event) => handleFilterChange(setStatus, event.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-800 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
            >
              {statusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-stone-600">
              Enquiry type
            </span>
            <select
              value={intent}
              onChange={(event) => handleFilterChange(setIntent, event.target.value)}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-800 outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200"
            >
              {intentOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700"
            >
              Search
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-stone-300 px-3 py-2.5 text-sm font-medium text-stone-600 transition hover:bg-stone-50"
              >
                Clear
              </button>
            )}
          </div>
        </form>
      </div>

      {statusFeedback && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {statusFeedback}
        </p>
      )}
      {statusError && !selectedLead && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {statusError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-stone-600" aria-live="polite">
          {loading
            ? "Loading enquiries…"
            : `${pagination.total} ${pagination.total === 1 ? "enquiry" : "enquiries"} found`}
        </p>
        <p className="text-xs text-stone-500">
          Showing up to {PAGE_SIZE} per page
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="font-semibold underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-stone-200 bg-white p-10 text-center">
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-stone-300 border-t-stone-800" />
          <p className="mt-3 text-sm text-stone-500">Loading enquiries…</p>
        </div>
      ) : error ? null : leads.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-14 text-center">
          <h2 className="font-semibold text-stone-900">No enquiries found</h2>
          <p className="mt-2 text-sm text-stone-600">
            {hasFilters
              ? "Try changing your search or filters."
              : "New enquiries submitted through the website will appear here."}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 text-sm font-semibold text-stone-800 underline underline-offset-4"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-xl border border-stone-200 bg-white md:block">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-left">
                <thead className="bg-stone-50">
                  <tr className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                    <th className="px-5 py-3">Contact</th>
                    <th className="px-5 py-3">Enquiry</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Received</th>
                    <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {leads.map((lead) => (
                    <tr key={lead.id} className="align-top hover:bg-stone-50/70">
                      <td className="max-w-xs px-5 py-4">
                        <LeadDetails lead={lead} />
                      </td>
                      <td className="max-w-xs px-5 py-4">
                        <p className="font-medium text-stone-800">
                          {lead.service_title || "Service not specified"}
                        </p>
                        <p className="mt-1 text-xs text-stone-500">
                          {lead.service_group || "—"}
                        </p>
                        {lead.message && (
                          <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm leading-5 text-stone-600">
                            {lead.message}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4 text-sm capitalize text-stone-700">
                        {lead.intent}
                      </td>
                      <td className="px-5 py-4">
                        <LeadStatusControl
                          lead={lead}
                          onChange={handleStatusChange}
                          disabled={updatingLeadId !== null}
                          compact
                        />
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-sm text-stone-600">
                        {formatDate(lead.created_at)}
                      </td>
                      <td className="whitespace-nowrap px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLead(lead)}
                          className="rounded-lg border border-stone-300 px-3 py-2 text-xs font-semibold text-stone-700 transition hover:bg-stone-100"
                        >
                          View details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-3 md:hidden">
            {leads.map((lead) => (
              <LeadCard
                key={lead.id}
                lead={lead}
                onView={setSelectedLead}
                onStatusChange={handleStatusChange}
                updating={updatingLeadId !== null}
              />
            ))}
          </div>
        </>
      )}

      {!loading && !error && pagination.totalPages > 1 && (
        <nav
          aria-label="Lead pagination"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3"
        >
          <p className="text-sm text-stone-600">
            Page {pagination.page} of {pagination.totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                setPagination((current) => ({ ...current, page: current.page - 1 }))
              }
              disabled={pagination.page <= 1}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() =>
                setPagination((current) => ({ ...current, page: current.page + 1 }))
              }
              disabled={pagination.page >= pagination.totalPages}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </nav>
      )}

      <LeadDetailPanel
        lead={selectedLead}
        onClose={() => setSelectedLead(null)}
        onStatusChange={handleStatusChange}
        updating={updatingLeadId === selectedLead?.id}
        statusError={statusError}
      />
    </section>
  );
}
