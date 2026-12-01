export default function AdminDashboard() {
  return (
    <section className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">
        Workspace
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">
        Admin overview
      </h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-stone-600">
        The admin interface is in development. Authentication and live database
        data have not been connected yet.
      </p>
    </section>
  );
}
