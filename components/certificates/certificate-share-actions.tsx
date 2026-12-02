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
    return <div className="flex flex-wrap gap-2">
        <button type="button" disabled={disabled} onClick={() => copy(post, "post")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{copied === "post" ? "Post copied" : "Copy post text"}</button>
        <button type="button" disabled={disabled} onClick={() => copy(verificationUrl, "link")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40">{copied === "link" ? "Link copied" : "Copy verification link"}</button>
        <a aria-disabled={disabled} href={disabled ? undefined : linkedinUrl} target="_blank" rel="noopener noreferrer" className={'rounded-lg px-3 py-2 text-xs font-bold text-white ' + (disabled ? 'pointer-events-none bg-slate-300' : 'bg-[#0a66c2] hover:bg-[#004182]')}>Share on LinkedIn ↗</a>
    </div>;
}
