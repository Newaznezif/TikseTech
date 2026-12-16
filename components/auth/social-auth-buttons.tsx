import { startOAuth } from '@/actions/auth';

type SocialAuthButtonsProps = {
    source: 'register' | 'login';
};

export function SocialAuthButtons({ source }: SocialAuthButtonsProps) {
    return (
        <div className="space-y-3">
            <form action={startOAuth}>
                <input type="hidden" name="provider" value="google" />
                <input type="hidden" name="source" value={source} />
                <button type="submit" className="flex w-full items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-sm font-bold text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2">
                    <span aria-hidden="true" className="text-lg font-black text-[#4285F4]">G</span>
                    Continue with Google
                </button>
            </form>

        </div>
    );
}
