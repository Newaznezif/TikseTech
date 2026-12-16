import { redirect } from "next/navigation";
import { getSessionUser, hasRequiredRole } from "@/lib/session";
import { getAletCloudPool } from "@/lib/aletcloud-db";
import { ParticipantsTable } from "@/components/admin/participants-table";
import { SectionLoadState } from "@/components/section-load-state";

export const metadata = { title: "Participant monitoring | TIKSE TECH" };

export default async function AdminParticipantsPage() {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (!hasRequiredRole(session, ["ADMIN", "SUPER_ADMIN"])) redirect("/dashboard");

  let profiles: any[] = [], applications: any[] = [], enrollments: any[] = [];
  let submissions: any[] = [], certificates: any[] = [], completions: any[] = [], programs: any[] = [];
  try {
    const pool = getAletCloudPool();
    const results = await Promise.all([
      pool.query("SELECT id,full_name,email,country,role,participant_number,account_status,created_at FROM public.profiles WHERE role = 'PARTICIPANT' ORDER BY created_at DESC"),
      pool.query("SELECT applicant_id,program_id,status,submitted_at FROM public.applications"),
      pool.query("SELECT participant_id,program_id,status,joined_at FROM public.enrollments"),
      pool.query("SELECT applicant_id,status FROM public.assignment_submissions"),
      pool.query("SELECT participant_id,status FROM public.certificates"),
      pool.query("SELECT participant_id,status FROM public.completion_records"),
      pool.query("SELECT id,title FROM public.programs")
    ]);
    [profiles, applications, enrollments, submissions, certificates, completions, programs] = results.map(r => r.rows);
  } catch (error) {
    console.error("[admin-participants] PostgreSQL query failed:", error);
    return <main className="container-shell py-10"><h1 className="text-3xl font-black text-slate-950">Participant monitoring</h1><SectionLoadState title="Participant records are unavailable" message="This participant management page is available, but the latest PostgreSQL records could not be retrieved. Check the database connection and reload this section." href="/admin/participants" linkLabel="Reload participant records" /></main>;
  }

  const programNames = new Map(programs.map(program => [program.id, program.title]));
  const participants = profiles.map(profile => {
    const personApplications = applications.filter(item => item.applicant_id === profile.id);
    const personEnrollments = enrollments.filter(item => item.participant_id === profile.id);
    const personSubmissions = submissions.filter(item => item.applicant_id === profile.id);
    const personCertificates = certificates.filter(item => item.participant_id === profile.id && item.status === "ACTIVE");
    const personCompletions = completions.filter(item => item.participant_id === profile.id);
    const enrollmentStatuses = personEnrollments.map(item => item.status);
    const completionStatus = personCompletions.some(item => item.status === "COMPLETED") ? "COMPLETED" : "";
    const overallStatus = enrollmentStatuses.includes("ACTIVE") ? "ACTIVE"
      : enrollmentStatuses.includes("COMPLETED") || completionStatus === "COMPLETED" ? "COMPLETED"
      : enrollmentStatuses.includes("ENROLLED") ? "ENROLLED"
      : personApplications.some(item => ["SUBMITTED", "UNDER_REVIEW", "SHORTLISTED", "WAITLISTED"].includes(item.status)) ? "APPLICATION_PENDING"
      : personApplications.some(item => item.status === "ACCEPTED") ? "ACCEPTED" : "REGISTERED";
    return {
      id: profile.id, name: profile.full_name || "", email: profile.email || "", country: profile.country || "",
      participantNumber: profile.participant_number || "", accountStatus: profile.account_status || "ACTIVE",
      joinedAt: profile.created_at || "",
      programs: [...new Set([...personApplications, ...personEnrollments].map(item => programNames.get(item.program_id)).filter((name): name is string => Boolean(name)))],
      applicationStatuses: personApplications.map(item => item.status), enrollmentStatuses,
      assignmentsTotal: personSubmissions.length,
      assignmentsAccepted: personSubmissions.filter(item => item.status === "ACCEPTED").length,
      certificates: personCertificates.length, completionStatus, overallStatus
    };
  });

  const enrolled = participants.filter(person => person.enrollmentStatuses.length > 0).length;
  const active = participants.filter(person => person.enrollmentStatuses.includes("ACTIVE")).length;
  const completed = participants.filter(person => person.enrollmentStatuses.includes("COMPLETED") || person.completionStatus === "COMPLETED").length;
  const pending = participants.filter(person => person.overallStatus === "APPLICATION_PENDING").length;
  const registered = participants.filter(person => person.overallStatus === "REGISTERED").length;
  const metrics = [
    { label: "Total participants", value: participants.length, detail: "Participant accounts" },
    { label: "Enrolled", value: enrolled, detail: "At least one enrollment" },
    { label: "Active trainees", value: active, detail: "Currently active" },
    { label: "Completed", value: completed, detail: "Completed training" },
    { label: "Pending applications", value: pending, detail: "Awaiting admission decision" },
    { label: "Registered only", value: registered, detail: "No application or enrollment" }
  ];

  return (
    <main className="container-shell py-12">
      <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-blue-700">TIKSE TECH · Manager workspace</p>
          <h1 className="mt-2 text-4xl font-black tracking-tight text-slate-950">Participant overview</h1>
          <p className="mt-2 max-w-2xl text-slate-600">Monitor every trainee’s application, enrollment, assignment progress, and certificate status from one place.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          Signed in as <strong className="text-slate-900">{session.name}</strong>
        </div>
      </div>
      <section className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map(metric => <article key={metric.label} className="surface-panel p-5"><p className="text-sm font-semibold text-slate-600">{metric.label}</p><p className="mt-2 text-3xl font-black text-slate-950">{metric.value}</p><p className="mt-1 text-xs text-slate-500">{metric.detail}</p></article>)}
      </section>
      <section className="mt-8"><ParticipantsTable participants={participants} /></section>
    </main>
  );
}
