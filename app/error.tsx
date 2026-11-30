'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

function getSection(pathname: string) {
    if (pathname.startsWith('/admin')) return { title: 'Administrator workspace', home: '/admin' };
    if (pathname.startsWith('/dashboard')) return { title: 'Participant workspace', home: '/dashboard' };
    if (pathname.startsWith('/programs')) return { title: 'Program section', home: '/programs' };
    if (pathname.startsWith('/certificates')) return { title: 'Certificate services', home: '/certificates/verify' };
    if (pathname.startsWith('/profile')) return { title: 'Profile section', home: '/profile' };
    if (pathname.startsWith('/settings')) return { title: 'Account settings', home: '/settings' };
    return { title: 'TIKSE TECH page', home: '/' };
}

export default function Error({
    error,
    reset
}: {
    error: Error & { digest?: string };
    reset: () => void;
}) {
    const pathname = usePathname();
    const section = getSection(pathname || '/');

    return (
        <main className="min-h-[65vh] bg-slate-50 px-6 py-20 text-slate-900">
            <section className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-2xl font-black text-blue-700" aria-hidden="true">
                    T
                </div>
                <p className="mt-6 text-xs font-bold uppercase tracking-[0.2em] text-blue-700">TIKSE TECH</p>
                <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">{section.title} could not finish loading</h1>
                <p className="mt-3 text-sm leading-6 text-slate-600">
                    The requested page encountered an unexpected error. This does not mean the page or your saved information has been removed. Retry this section, or return to its main page.
                </p>
                {error.digest ? <p className="mt-3 text-xs text-slate-400">Support reference: {error.digest}</p> : null}
                <div className="mt-7 flex flex-wrap justify-center gap-3">
                    <button
                        type="button"
                        onClick={() => reset()}
                        className="rounded-xl bg-blue-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                    >
                        Retry this page
                    </button>
                    <Link
                        href={section.home}
                        className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                    >
                        Open {section.title.toLowerCase()}
                    </Link>
                </div>
            </section>
        </main>
    );
}
