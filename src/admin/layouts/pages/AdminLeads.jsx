export default function AdminLeads() {
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
        Enquiries
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        Leads
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
        Lead records will appear here once Worker authentication and the
        protected leads API are implemented.
      </p>
      <p className="mt-4 text-xs text-stone-500">
        No lead data is currently requested or displayed on this page.
      </p>
    </section>
  );
}
