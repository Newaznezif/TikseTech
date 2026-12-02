import { redirect } from 'next/navigation';

export const metadata = {
    title: 'Verify a Certificate | TIKSE TECH',
    description: 'Verify an active TIKSE TECH certificate using its verification code.'
};

export default async function VerifyCertificatePage({ searchParams }: {
    searchParams?: Promise<{ verificationCode?: string | string[] }>
}) {
    const params = searchParams ? await searchParams : {};
    const rawCode = Array.isArray(params.verificationCode) ? params.verificationCode[0] : params.verificationCode;
    const code = String(rawCode || '').trim().toUpperCase();
    if (code) redirect('/certificates/verify/' + encodeURIComponent(code));

    return (
        <div className="container-shell py-20">
            <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-8 shadow-soft">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-blue-600">Certificate verification</p>
                <h1 className="mt-4 text-3xl font-black text-slate-900">Verify a TIKSE TECH Certificate</h1>
                <p className="mt-4 text-slate-600">Enter the unique verification code printed on the certificate to check its current status.</p>
                <form action="/certificates/verify" method="get" className="mt-8 space-y-4">
                    <div>
                        <label htmlFor="verificationCode" className="mb-2 block text-sm font-medium text-slate-700">Verification code</label>
                        <input id="verificationCode" name="verificationCode" required maxLength={80} autoComplete="off" className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 font-mono uppercase outline-none focus:border-blue-500" placeholder="TT-XXXXXXXXXXXX"/>
                    </div>
                    <button className="w-full rounded-xl bg-blue-600 px-4 py-3 font-medium text-white hover:bg-blue-700" type="submit">Verify certificate</button>
                </form>
            </div>
        </div>
    );
}
