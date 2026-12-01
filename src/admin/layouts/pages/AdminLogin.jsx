import { Link } from "react-router-dom";

export default function AdminLogin() {
  return (
    <main className="grid min-h-screen place-items-center bg-stone-100 px-5 py-12 text-stone-900">
      <section className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-7 shadow-sm sm:p-9">
        <Link
          to="/"
          className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500 hover:text-stone-800"
        >
          Empowering Minds
        </Link>

        <h1 className="mt-8 text-2xl font-semibold tracking-tight">
          Admin sign in
        </h1>
        <p className="mt-2 text-sm leading-6 text-stone-600">
          Access to the administration portal will be enabled after secure
          authentication is connected.
        </p>

        <div className="mt-7 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
          This is a development placeholder. Sign-in is not active, and no
          credentials are being collected or checked.
        </div>

        <button
          type="button"
          disabled
          className="mt-7 w-full cursor-not-allowed rounded-lg bg-stone-300 px-4 py-3 text-sm font-semibold text-stone-600"
        >
          Sign-in not available yet
        </button>

        <p className="mt-6 text-center text-xs text-stone-500">
          <Link to="/" className="underline underline-offset-4 hover:text-stone-900">
            Return to the public website
          </Link>
        </p>
      </section>
    </main>
  );
}

