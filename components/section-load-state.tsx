import Link from 'next/link';

export function SectionLoadState({
    title,
    message,
    href,
    linkLabel = 'Try again'
}: {
    title: string;
    message: string;
    href: string;
    linkLabel?: string;
}) {
    return (
        <section role="status" className="my-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950">
            <h2 className="text-lg font-bold">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-amber-900">{message}</p>
            <Link href={href} className="mt-4 inline-flex rounded-lg bg-amber-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-900">
                {linkLabel}
            </Link>
        </section>
    );
}
