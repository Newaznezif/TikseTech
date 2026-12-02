"use client";

import { useState } from "react";

export function CertificateShareActions({ title, issuer, verificationUrl, disabled = false }: {
    title: string;
    issuer: string;
    verificationUrl: string;
    disabled?: boolean;
}) {
    const [copied, setCopied] = useState<"post" | "link" | null>(null);
    const post = `I'm pleased to share that I have successfully earned a certificate in ${title} from ${issuer}.

This achievement represents another step in my professional development and continuous learning.

Certificate verification: ${verificationUrl}

#ProfessionalDevelopment #Achievement #Learning`;
    const [message, setMessage] = useState(post);
    async function copy(value: string, kind: "post" | "link") {
        try {
            await navigator.clipboard.writeText(value);
            setCopied(kind);
            window.setTimeout(() => setCopied(null), 2200);
        } catch {
            setCopied(null);
        }
    }
    const linkedinUrl = "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(verificationUrl);
    return <div className="space-y-3">
        <label className="block text-xs font-semibold text-slate-600">Edit your LinkedIn post before sharing
            <textarea value={message} onChange={event => setMessage(event.target.value)} disabled={disabled} rows={6} className="mt-2 w-full rounded-lg border border-slate-200 bg-white p-3 text-sm font-normal leading-6 text-slate-700 outline-none focus:border-blue-400 disabled:bg-slate-50"/>
        </label>
        <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} onClick={() => copy(message, "post")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{copied === "post" ? "Post copied" : "Copy post text"}</button>
        <button type="button" disabled={disabled} onClick={() => copy(verificationUrl, "link")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{copied === "link" ? "Link copied" : "Copy verification link"}</button>
        <a aria-disabled={disabled} href={disabled ? undefined : linkedinUrl} target="_blank" rel="noopener noreferrer" className={'rounded-lg px-3 py-2 text-xs font-bold text-white ' + (disabled ? 'pointer-events-none bg-slate-300' : 'bg-[#0a66c2] hover:bg-[#004182]')}>Share on LinkedIn ↗</a>
        </div>
        <p className="text-[11px] text-slate-500">LinkedIn&apos;s official share window receives the verification URL. Copy your edited post text above and paste it into LinkedIn before publishing.</p>
    </div>;
}
