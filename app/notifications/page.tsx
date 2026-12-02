import Link from 'next/link';
import { redirect } from 'next/navigation';
import { markNotificationReadAction } from '@/actions/notifications';
import { getSessionUser } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase-server';
import { SectionLoadState } from '@/components/section-load-state';

export const metadata = { title: 'Notifications | TIKSE TECH' };

export default async function NotificationsPage() {
    const session = await getSessionUser();
    if (!session) redirect('/login?next=/notifications');
    const supabase = await createSupabaseServerClient();
    const { data: notifications, error } = await supabase.from('notifications')
        .select('id,title,message,link,read_at,created_at')
        .eq('recipient_id', session.profileId)
        .order('created_at', { ascending: false })
        .limit(100);
    if (error) return <main className="container-shell py-10"><h1 className="text-3xl font-black">Notifications</h1><SectionLoadState title="Notifications are unavailable" message="The notification inbox could not be loaded. Refresh the page or contact support." href="/notifications" linkLabel="Reload notifications"/></main>;
    const items = notifications || [];
    const unread = items.filter(item => !item.read_at).length;
    return <main className="container-shell py-10 sm:py-12">
        <div className="mx-auto max-w-4xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-700">Your account</p>
            <div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-black text-slate-950">Notifications</h1><p className="mt-2 text-sm text-slate-600">{unread} unread · {items.length} total</p></div><Link href="/dashboard" className="text-sm font-semibold text-blue-700 underline">Back to dashboard</Link></div>
            <div className="mt-7 space-y-3">
                {items.map(item => <article key={item.id} className={'rounded-2xl border p-5 ' + (item.read_at ? 'border-slate-200 bg-white' : 'border-blue-200 bg-blue-50/50')}>
                    <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex items-center gap-2"><h2 className="font-bold text-slate-950">{item.title}</h2>{!item.read_at ? <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">UNREAD</span> : null}</div><p className="mt-2 text-sm leading-6 text-slate-600">{item.message}</p><time className="mt-2 block text-xs text-slate-400">{new Date(item.created_at).toLocaleString()}</time></div>
                    <div className="flex shrink-0 flex-wrap items-center gap-3"><Link href={item.link} className="rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white">View Certificate</Link>{!item.read_at ? <form action={markNotificationReadAction}><input type="hidden" name="notificationId" value={item.id}/><button className="text-xs font-semibold text-blue-700 underline">Mark as read</button></form> : null}</div></div>
                </article>)}
                {!items.length ? <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">You do not have any notifications yet.</p> : null}
            </div>
        </div>
    </main>;
}
