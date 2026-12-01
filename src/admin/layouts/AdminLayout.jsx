import { NavLink, Outlet, Link } from "react-router-dom";

const navLinkClass = ({ isActive }) =>
  [
    "block rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    isActive
      ? "bg-stone-900 text-white"
      : "text-stone-600 hover:bg-stone-100 hover:text-stone-950",
  ].join(" ");

export default function AdminLayout() {
  return (
    <div className="min-h-screen bg-stone-100 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">
              Empowering Minds
            </p>
            <p className="mt-1 text-lg font-semibold">Admin portal</p>
          </div>

          <Link
            to="/"
            className="text-sm font-medium text-stone-600 underline-offset-4 hover:text-stone-950 hover:underline"
          >
            View public website
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 sm:px-8 md:grid-cols-[210px_minmax(0,1fr)] md:py-8">
        <aside className="rounded-xl border border-stone-200 bg-white p-3">
          <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-stone-400">
            Workspace
          </p>
          <nav aria-label="Admin navigation" className="space-y-1">
            <NavLink to="/admin" end className={navLinkClass}>
              Overview
            </NavLink>
            <NavLink to="/admin/leads" className={navLinkClass}>
              Leads
            </NavLink>
          </nav>
        </aside>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

