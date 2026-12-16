import { afterAll, describe, expect, it } from 'vitest';
import {
    addAdminNote, canAccessProgramCommunity, createApplication, createCertificateForProgram,
    createProgramRecord, createUserProfile, enrollParticipant, getAdminStats, getApplicationsByUser,
    getApplicationsForProgram, getEnrollmentForParticipant, getProfileByEmail, getProgramBySlug,
    getUserById, listPrograms, markParticipantCompleted, revokeCertificate, setApplicationStatus,
    verifyCertificateByCode
} from '@/lib/store';
import { getAletCloudPool } from '@/lib/aletcloud-db';
import { randomUUID } from 'node:crypto';

const integrationEnabled = process.env.PG_INTEGRATION === 'true';
if (integrationEnabled) process.env.USE_LOCAL_STORE = 'false';

describe.skipIf(!integrationEnabled)('PostgreSQL store integration', () => {
    const profileId = randomUUID();
    const programSlug = 'ci-pg-store-' + randomUUID().slice(0, 8);
    let programId = '';
    let applicationId = '';
    let certificateId = '';
    let verificationCode = '';

    afterAll(async () => {
        const pool = getAletCloudPool();
        if (profileId) {
            await pool.query('DELETE FROM public.notifications WHERE recipient_id = $1', [profileId]);
            await pool.query('DELETE FROM public.audit_logs WHERE actor = $1', [profileId]);
            if (certificateId) await pool.query('DELETE FROM public.certificates WHERE id = $1', [certificateId]);
            if (programId) await pool.query('DELETE FROM public.completion_records WHERE program_id = $1 AND participant_id = $2', [programId, profileId]);
            if (programId) await pool.query('DELETE FROM public.enrollments WHERE program_id = $1 AND participant_id = $2', [programId, profileId]);
            if (applicationId) await pool.query('DELETE FROM public.admin_notes WHERE application_id = $1', [applicationId]);
            if (applicationId) await pool.query('DELETE FROM public.applications WHERE id = $1', [applicationId]);
            if (programId) await pool.query('DELETE FROM public.programs WHERE id = $1', [programId]);
            await pool.query('DELETE FROM public.profiles WHERE id = $1', [profileId]);
        }
        await pool.end();
    });

    it('creates, reads, completes, certifies and revokes records using PostgreSQL', async () => {
        const email = 'ci-' + randomUUID() + '@example.invalid';
        const profile = await createUserProfile({
            id: profileId, fullName: 'CI PostgreSQL Participant', email,
            role: 'PARTICIPANT', country: 'Ethiopia', timezone: 'Africa/Addis_Ababa',
            skills: ['Data Analysis']
        });
        expect(profile.id).toBe(profileId);
        expect((await getProfileByEmail(email))?.id).toBe(profileId);
        expect((await getUserById(profileId))?.id).toBe(profileId);

        const program = await createProgramRecord({
            title: 'CI PostgreSQL Store Test', slug: programSlug, category: 'Testing',
            shortDescription: 'Integration test', description: 'PostgreSQL store integration test',
            duration: '1 day', difficulty: 'Beginner', deliveryMode: 'REMOTE', eligibility: 'WORLDWIDE',
            startDate: '2026-01-01', endDate: '2026-01-02', applicationDeadline: '2025-12-31',
            availableSeats: 5, status: 'OPEN', skills: ['Testing'], learningOutcomes: ['PostgreSQL'],
            requirements: [], applicationQuestions: []
        });
        programId = program.id;
        expect((await getProgramBySlug(programSlug))?.id).toBe(programId);
        expect((await listPrograms()).some(item => item.id === programId)).toBe(true);

        const application = await createApplication({
            programId, applicantId: profileId, fullName: profile.fullName, email,
            country: 'Ethiopia', timezone: 'Africa/Addis_Ababa', education: 'BSc',
            experience: 'Entry level', skills: ['Data Analysis'], motivation: 'CI integration test',
            github: '', linkedin: '', portfolio: '', availability: 'SELF_PACED', answers: {}
        });
        applicationId = application.id;
        expect((await getApplicationsByUser(profileId)).length).toBe(1);
        expect((await getApplicationsForProgram(programId)).length).toBe(1);
        expect((await setApplicationStatus(applicationId, 'ACCEPTED'))?.status).toBe('ACCEPTED');
        await addAdminNote(applicationId, 'CI PostgreSQL note');

        const enrollment = await enrollParticipant(programId, profileId);
        expect((await getEnrollmentForParticipant(programId, profileId))?.id).toBe(enrollment.id);
        expect(await canAccessProgramCommunity(programId, profileId)).toBe(true);
        expect((await markParticipantCompleted(programId, profileId))?.status).toBe('COMPLETED');

        const certificate = await createCertificateForProgram(programId, profileId);
        expect(certificate).not.toBeNull();
        certificateId = certificate!.id;
        verificationCode = certificate!.verificationCode;
        const verified = await verifyCertificateByCode(verificationCode);
        expect(verified.found).toBe(true);
        expect(verified.revoked).toBe(false);

        const revoked = await revokeCertificate(certificateId, 'CI test revocation', profileId);
        expect(revoked?.status).toBe('REVOKED');
        expect((await verifyCertificateByCode(verificationCode)).revoked).toBe(true);
        expect((await getAdminStats()).totalApplicants).toBeGreaterThanOrEqual(1);
    });
});
