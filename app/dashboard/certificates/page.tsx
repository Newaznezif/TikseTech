import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { CertificateShareActions } from '@/components/certificates/certificate-share-actions';
import { SectionLoadState } from '@/components/section-load-state';
import { appUrl } from '@/lib/env';
import { getSupabaseAdminClient } from '@/lib/supabase';

export const metadata = { title: 'My Certificates | TIKSE TECH' };

export default async function MyCertificatesPage() {
    const session = await getSessionUser();
    if (!session) redirect('/login?next=/dashboard/certificates');
    const supabase = await createSupabaseServerClient();
    const { data: certificates, error } = await supabase.from('certificates')
        .select('id,program_id,certificate_number,verification_code,certificate_title,issued_at,status,programs(title)')
        .eq('participant_id', session.profileId)
        .order('issued_at', { ascending: false });
    if (error) return <main className="container-shell py-10"><h1 className="text-3xl font-black">My Certificates</h1><SectionLoadState title="Your certificates are unavailable" message="Your personal certificate records could not be loaded. Refresh this page or contact support." href="/dashboard/certificates" linkLabel="Reload certificates"/></main>;
    const rows = certificates || [];
    const programIds = [...new Set(rows.map(item => item.program_id))];
    const admin = getSupabaseAdminClient();
    const { data: templates } = admin && programIds.length
        ? await admin.from('certificate_templates').select('program_id,issuer_name').in('program_id', programIds)
        : { data: [] as { program_id: string; issuer_name: string }[] };
    const issuerByProgram = new Map((templates || []).map(item => [item.program_id, item.issuer_name]));
    return <main className="container-shell py-10 sm:py-12">
        <div className="mx-auto max-w-5xl">
            <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Your achievements</p><h1 className="mt-2 text-3xl font-black text-slate-950">My Certificates</h1><p className="mt-2 text-sm text-slate-600">Your issued credentials, permanent verification links, and downloadable PDFs.</p></div><Link href="/dashboard" className="text-sm font-semibold text-blue-700 underline">Back to dashboard</Link></div>
            <div className="mt-7 grid gap-4 md:grid-cols-2">
                {rows.map(certificate => {
                    const program = Array.isArray(certificate.programs) ? certificate.programs[0] : certificate.programs;
                    const issuer = issuerByProgram.get(certificate.program_id) || 'TIKSE TECH';
                    const verificationUrl = appUrl + '/certificates/verify/' + certificate.verification_code;
                    const active = certificate.status === 'ACTIVE';
                    return <article key={certificate.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                        <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-700">{program?.title || 'TIKSE TECH Program'}</p><h2 className="mt-2 text-xl font-black text-slate-950">{certificate.certificate_title}</h2></div><span className={'rounded-full px-3 py-1 text-[10px] font-bold ' + (active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700')}>{certificate.status}</span></div>
                        <p className="mt-3 text-xs text-slate-500">Issued {new Date(certificate.issued_at).toLocaleDateString()} · {issuer}</p>
                        <p className="mt-3 break-all font-mono text-xs text-slate-500">Reference: {certificate.verification_code}</p>
                        <div className="mt-4 flex flex-wrap gap-3"><Link href={'/certificates/verify/' + certificate.verification_code} className="text-sm font-semibold text-blue-700 underline">Public verification</Link>{active ? <><Link target="_blank" href={'/certificates/download/' + certificate.verification_code + '?preview=1'} className="text-sm font-semibold text-blue-700 underline">Preview PDF</Link><Link href={'/certificates/download/' + certificate.verification_code} className="text-sm font-semibold text-blue-700 underline">Download PDF</Link></> : null}</div>
                        <div className="mt-4 border-t border-slate-100 pt-4"><CertificateShareActions title={certificate.certificate_title} issuer={issuer} verificationUrl={verificationUrl} disabled={!active}/></div>
                    </article>;
                })}
                {!rows.length ? <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 md:col-span-2">Your certificates will appear here after an administrator issues them.</div> : null}
            </div>
        </div>
    </main>;
}
