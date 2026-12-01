'use client';

import Link from 'next/link';

export default function AdminSectionError({
    error,
    reset,
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    return (
        <main className="min-h-[65vh] bg-[#f5f7fb] px-5 py-16 text-slate-900">
            <section className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-xl font-black text-amber-700">!</div>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-blue-700">TIKSE TECH · ADMIN</p>
                <h1 className="mt-2 text-2xl font-black">This admin section hit an error</h1>
                <p className="mt-3 text-sm leading-6 text-slate-600">
                    The section could not finish the request. Your existing records have not been intentionally changed by this error screen.
                    If you submitted a save or publish action, check the record status before submitting it again to avoid duplicates.
                </p>
                {error.digest ? <p className="mt-4 text-xs text-slate-400">Support reference: {error.digest}</p> : null}
                <div className="mt-7 flex flex-wrap justify-center gap-3">
                    <button type="button" onClick={() => reset()} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700">
                        Retry this section
                    </button>
                    <Link href="/admin" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                        Admin home
                    </Link>
                </div>
            </section>
        </main>
    );
}
