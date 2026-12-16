import { getAletCloudPool } from '@/lib/aletcloud-db';

export type AdminReportMetric = {
    section: string;
    label: string;
    value: number;
};

export async function getAdminReportMetrics(): Promise<AdminReportMetric[]> {
    const { rows } = await getAletCloudPool().query(
        `SELECT
          (SELECT count(*)::int FROM public.profiles WHERE role = 'PARTICIPANT') AS participant_accounts,
          (SELECT count(*)::int FROM public.programs) AS total_programs,
          (SELECT count(*)::int FROM public.programs WHERE status IN ('OPEN','IN_PROGRESS')) AS active_programs,
          (SELECT count(*)::int FROM public.applications) AS total_applications,
          (SELECT count(*)::int FROM public.applications WHERE status IN ('SUBMITTED','UNDER_REVIEW','SHORTLISTED','WAITLISTED')) AS awaiting_decision,
          (SELECT count(*)::int FROM public.applications WHERE status = 'ACCEPTED') AS accepted_applications,
          (SELECT count(*)::int FROM public.applications WHERE status = 'REJECTED') AS rejected_applications,
          (SELECT count(*)::int FROM public.enrollments WHERE status IN ('ENROLLED','ACTIVE')) AS active_enrollments,
          (SELECT count(*)::int FROM public.enrollments WHERE status = 'COMPLETED') AS completed_enrollments,
          (SELECT count(*)::int FROM public.assignment_submissions) AS total_submissions,
          (SELECT count(*)::int FROM public.assignment_submissions WHERE status IN ('SUBMITTED','UNDER_REVIEW')) AS awaiting_review,
          (SELECT count(*)::int FROM public.assignment_submissions WHERE status = 'ACCEPTED') AS accepted_submissions,
          (SELECT count(*)::int FROM public.certificates WHERE status = 'ACTIVE') AS active_certificates,
          (SELECT count(*)::int FROM public.certificates WHERE status = 'REVOKED') AS revoked_certificates`
    );
    const r = rows[0];
    return [
        { section: 'Participants', label: 'Participant accounts', value: r.participant_accounts },
        { section: 'Programs', label: 'Total programs', value: r.total_programs },
        { section: 'Programs', label: 'Open or in progress', value: r.active_programs },
        { section: 'Applications', label: 'Total applications', value: r.total_applications },
        { section: 'Applications', label: 'Awaiting decision', value: r.awaiting_decision },
        { section: 'Applications', label: 'Accepted', value: r.accepted_applications },
        { section: 'Applications', label: 'Rejected', value: r.rejected_applications },
        { section: 'Enrollments', label: 'Active enrollments', value: r.active_enrollments },
        { section: 'Enrollments', label: 'Completed enrollments', value: r.completed_enrollments },
        { section: 'Assignments', label: 'Total submissions', value: r.total_submissions },
        { section: 'Assignments', label: 'Awaiting review', value: r.awaiting_review },
        { section: 'Assignments', label: 'Accepted submissions', value: r.accepted_submissions },
        { section: 'Certificates', label: 'Active certificates', value: r.active_certificates },
        { section: 'Certificates', label: 'Revoked certificates', value: r.revoked_certificates }
    ];
}
