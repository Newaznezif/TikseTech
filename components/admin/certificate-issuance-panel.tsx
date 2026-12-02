"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { issueCertificateToParticipantAction, revokeCertificateAction } from "@/actions/certificates";

type Row = {
    enrollmentId: string;
    participantId: string;
    programId: string;
    participantName: string;
    email: string;
    programTitle: string;
    templateTitle: string;
    enrollmentStatus: string;
    eligible: boolean;
    certificate: null | { id: string; status: string; certificateNumber: string; certificateTitle: string; issuedAt: string; verificationCode: string };
};

export function CertificateIssuancePanel({ rows, programs }: { rows: Row[]; programs: { id: string; title: string }[] }) {
    const router = useRouter();
    const [programId, setProgramId] = useState(programs[0]?.id || "");
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState<string[]>([]);
    const [failed, setFailed] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [zipBusy, setZipBusy] = useState(false);
    const [zipError, setZipError] = useState("");
    const [progress, setProgress] = useState({ total: 0, processed: 0, issued: 0, skipped: 0, errors: 0 });
    const [messages, setMessages] = useState<string[]>([]);
    const [previewParticipant, setPreviewParticipant] = useState("");

    const visibleRows = useMemo(() => rows.filter(row =>
        row.programId === programId &&
        (row.participantName + " " + row.email + " " + (row.certificate?.verificationCode || "")).toLowerCase().includes(query.toLowerCase())
    ), [rows, programId, query]);
    const eligibleRows = visibleRows.filter(row => row.eligible && !row.certificate && row.enrollmentStatus !== "DID_NOT_COMPLETE");
    const selectedRows = eligibleRows.filter(row => selected.includes(row.participantId));
    const allSelected = eligibleRows.length > 0 && eligibleRows.every(row => selected.includes(row.participantId));
    const preview = visibleRows.find(row => row.participantId === previewParticipant) || selectedRows[0] || eligibleRows[0];

    function toggleParticipant(id: string) {
        setSelected(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
    }
    function toggleAll() {
        setSelected(current => allSelected
            ? current.filter(id => !eligibleRows.some(row => row.participantId === id))
            : [...new Set([...current, ...eligibleRows.map(row => row.participantId)])]);
    }

    async function issue(targets: Row[]) {
        if (!targets.length || busy) return;
        setBusy(true);
        setFailed([]);
        setMessages([]);
        setProgress({ total: targets.length, processed: 0, issued: 0, skipped: 0, errors: 0 });
        const failedIds: string[] = [];
        let issued = 0;
        let skipped = 0;
        let errors = 0;
        for (const row of targets) {
            try {
                const result = await issueCertificateToParticipantAction(row.programId, row.participantId);
                if (result.status === "issued") issued += 1;
                else skipped += 1;
                if (result.status === "skipped") setMessages(current => [...current, row.participantName + ": " + result.reason]);
            } catch (error) {
                errors += 1;
                failedIds.push(row.participantId);
                setMessages(current => [...current, row.participantName + ": " + (error instanceof Error ? error.message : "Issuance failed")]);
            }
            setProgress({ total: targets.length, processed: issued + skipped + errors, issued, skipped, errors });
        }
        setFailed(failedIds);
        setSelected(current => current.filter(id => failedIds.includes(id)));
        setBusy(false);
        router.refresh();
    }

    async function retryFailed() {
        const targets = rows.filter(row => row.programId === programId && failed.includes(row.participantId));
        await issue(targets);
    }

    async function downloadZip() {
        const certificateIds = rows
            .filter(row => row.programId === programId && row.certificate?.status === "ACTIVE")
            .map(row => row.certificate!.id);
        if (!certificateIds.length || zipBusy) return;
        setZipBusy(true);
        setZipError("");
        try {
            const response = await fetch("/api/admin/certificates/zip", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ certificateIds })
            });
            if (!response.ok) throw new Error(await response.text());
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = "tikse-tech-certificates.zip";
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(url);
        } catch (error) {
            setZipError(error instanceof Error ? error.message : "The ZIP download failed.");
        } finally {
            setZipBusy(false);
        }
    }

    return <section className="mt-16 space-y-6">
        <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-blue-700">Issuance and registry</p>
            <h2 className="mt-1 text-2xl font-black text-slate-950">Manage and issue certificates</h2>
            <p className="mt-2 text-sm text-slate-600">Select one, several, or every eligible participant in a program. Existing certificates are protected from duplicate issuance.</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <label className="text-xs font-semibold text-slate-600">Program
                    <select value={programId} onChange={event => { setProgramId(event.target.value); setSelected([]); setPreviewParticipant(""); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-3 text-sm text-slate-900">
                        {programs.map(program => <option key={program.id} value={program.id}>{program.title}</option>)}
                    </select>
                </label>
                <label className="text-xs font-semibold text-slate-600">Search participants or reference codes
                    <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Name, email, or code" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-3 text-sm text-slate-900"/>
                </label>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-slate-100 py-4">
                <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <input type="checkbox" checked={allSelected} onChange={toggleAll} disabled={!eligibleRows.length || busy} className="h-4 w-4 rounded border-slate-300"/>
                    Select all eligible ({eligibleRows.length})
                </label>
                <span className="text-xs text-slate-500">{selectedRows.length} selected · {visibleRows.length} participants shown</span>
            </div>
            <div className="mt-3 max-h-[460px] space-y-2 overflow-y-auto">
                {visibleRows.map(row => <div key={row.enrollmentId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 p-3">
                    <div className="flex min-w-0 items-start gap-3">
                        <input aria-label={"Select " + row.participantName} type="checkbox" checked={selected.includes(row.participantId)} onChange={() => toggleParticipant(row.participantId)} disabled={!row.eligible || !!row.certificate || busy} className="mt-1 h-4 w-4 rounded border-slate-300"/>
                        <div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{row.participantName}</p><p className="truncate text-xs text-slate-500">{row.email}</p><p className="mt-1 text-[11px] text-slate-500">{row.eligible ? "Passing assignment approved" : "Not eligible under current completion rules"}</p></div>
                    </div>
                    <div className="flex items-center gap-3">
                        {row.certificate ? <span className={"rounded-full px-2.5 py-1 text-[11px] font-bold " + (row.certificate.status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>{row.certificate.status}</span> : <span className="text-[11px] text-slate-500">{row.enrollmentStatus}</span>}
                        <button type="button" onClick={() => setPreviewParticipant(row.participantId)} className="text-xs font-semibold text-blue-700 underline">Preview</button>
                    </div>
                </div>)}
                {!visibleRows.length ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No participants match this program and search.</p> : null}
            </div>
            {preview ? <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50/60 p-4">
                <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-blue-700">Personalized preview · layout preview</p>
                <p className="mt-2 text-lg font-black text-slate-900">{preview.templateTitle}</p>
                <p className="mt-1 text-sm text-slate-600">This certificate is presented to</p>
                <p className="mt-1 font-serif text-2xl italic text-slate-900">{preview.participantName}</p>
                <p className="mt-2 text-sm font-semibold text-slate-800">{preview.programTitle}</p>
                <p className="mt-2 text-xs text-slate-500">TIKSE TECH · Unique reference code and QR verification are assigned at issuance.</p>
            </div> : null}
            <div className="mt-5 flex flex-wrap items-center gap-3">
                <button type="button" onClick={() => issue(selectedRows)} disabled={busy || !selectedRows.length} className="rounded-xl bg-slate-950 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Issuing certificates…" : "Issue selected certificates (" + selectedRows.length + ")"}</button>
                {failed.length > 0 ? <button type="button" onClick={retryFailed} disabled={busy} className="rounded-xl border border-rose-200 px-4 py-3 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Retry failed ({failed.length})</button> : null}
            </div>
            {progress.total > 0 ? <div className="mt-5" aria-live="polite">
                <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold text-slate-600"><span>Processed {progress.processed} / {progress.total}</span><span>{progress.issued} issued · {progress.skipped} skipped · {progress.errors} failed</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: (progress.total ? progress.processed / progress.total * 100 : 0) + "%" }}/></div>
            </div> : null}
            {messages.length ? <ul className="mt-4 space-y-1 text-xs text-rose-700">{messages.map((message,index)=><li key={index}>{message}</li>)}</ul> : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-lg font-black text-slate-950">Certificate registry</h3><p className="text-sm text-slate-500">Issued credentials, public verification references, downloads, and revocation.</p></div><button type="button" onClick={downloadZip} disabled={zipBusy || !rows.some(row => row.programId === programId && row.certificate?.status === "ACTIVE")} className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-40">{zipBusy ? "Preparing ZIP…" : "Download all active certificates for this program (ZIP)"}</button></div>
            {zipError ? <p role="alert" className="mb-3 text-xs text-rose-700">{zipError}</p> : null}
            <div className="space-y-3">
                {rows.filter(row => row.certificate).map(row => <article key={row.certificate!.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-100 p-4">
                    <div><p className="font-bold text-slate-900">{row.participantName}</p><p className="text-sm text-slate-600">{row.certificate!.certificateTitle} · {row.programTitle}</p><p className="mt-1 text-xs text-slate-500">Issued {new Date(row.certificate!.issuedAt).toLocaleDateString()} · {row.certificate!.certificateNumber}</p><p className="font-mono text-xs text-slate-500">{row.certificate!.verificationCode}</p></div>
                    <div className="flex flex-wrap items-center gap-3"><a href={"/certificates/verify/" + row.certificate!.verificationCode} className="text-xs font-semibold text-blue-700 underline">Verify</a><a target="_blank" href={"/certificates/download/" + row.certificate!.verificationCode + "?preview=1"} className="text-xs font-semibold text-blue-700 underline">Preview PDF</a><a href={"/certificates/download/" + row.certificate!.verificationCode} className="text-xs font-semibold text-blue-700 underline" >Regenerate / download PDF</a>
                    {row.certificate!.status === "ACTIVE" ? <form action={revokeCertificateAction} className="flex items-center gap-2"><input type="hidden" name="certificateId" value={row.certificate!.id}/><input type="hidden" name="reason" value="Revoked by administrator"/><button className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50">Revoke</button></form> : <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">REVOKED</span>}</div>
                </article>)}
                {!rows.some(row => row.certificate) ? <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No certificates have been issued yet.</p> : null}
            </div>
        </div>
    </section>;
}
