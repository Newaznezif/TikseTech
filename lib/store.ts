import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';

import { getAletCloudPool } from '@/lib/aletcloud-db';
import { appUrl } from '@/lib/env';
import { generateCertificateNumber, generateVerificationCode } from '@/lib/utils';
import type { AppData, Application, Certificate, Enrollment, Program, ProgramStatus, UserProfile } from '@/lib/types';

const DATA_FILE = path.join(process.cwd(), 'data', 'tikse-data.json');

const initialPrograms: Program[] = [
    {
        id: 'program-cybersecurity',
        slug: 'cybersecurity-internship',
        title: 'Cybersecurity Internship Program',
        category: 'Cybersecurity',
        shortDescription: 'Develop practical skills in threat analysis, network defense, and secure operations.',
        description:
            'This program helps aspiring cybersecurity professionals learn how to analyze threats, secure systems, and respond to incidents in a real-world remote environment.',
        duration: '8 Weeks',
        difficulty: 'Beginner',
        deliveryMode: 'REMOTE',
        eligibility: 'WORLDWIDE',
        startDate: '2026-10-01',
        endDate: '2026-11-25',
        applicationDeadline: '2026-09-30',
        availableSeats: 35,
        currentParticipants: 18,
        status: 'OPEN',
        skills: ['Network Security', 'Threat Analysis', 'Linux', 'Incident Response'],
        learningOutcomes: ['Identify common cyber risks', 'Secure digital assets', 'Explore security monitoring'],
        requirements: ['Basic computer literacy', 'Willingness to learn', 'Access to a laptop'],
        applicationQuestions: ['Why cybersecurity?', 'Do you have technical experience?'],
        communityPlatform: 'DISCORD',
        communityUrl: 'https://example.com/community/cybersecurity',
        createdAt: '2026-09-01T10:00:00.000Z',
        updatedAt: '2026-09-01T10:00:00.000Z'
    },
    {
        id: 'program-software-development',
        slug: 'software-development-internship',
        title: 'Software Development Internship',
        category: 'Programming / Software Development',
        shortDescription: 'Build production-ready skills in full-stack development, APIs, and collaboration workflows.',
        description:
            'Develop real software solutions with modern web tooling, structured engineering workflows, and collaborative mentoring practices.',
        duration: '10 Weeks',
        difficulty: 'Intermediate',
        deliveryMode: 'REMOTE',
        eligibility: 'WORLDWIDE',
        startDate: '2026-10-08',
        endDate: '2026-12-15',
        applicationDeadline: '2026-10-05',
        availableSeats: 30,
        currentParticipants: 12,
        status: 'OPEN',
        skills: ['TypeScript', 'React', 'APIs', 'Git'],
        learningOutcomes: ['Ship a project sprint', 'Use version control', 'Debug and test apps'],
        requirements: ['Programming basics', 'Motivation to learn', 'English proficiency'],
        applicationQuestions: ['What tech stack interests you?', 'Describe one project you built'],
        createdAt: '2026-09-02T12:00:00.000Z',
        updatedAt: '2026-09-02T12:00:00.000Z'
    },
    {
        id: 'program-networking',
        slug: 'computer-networking-program',
        title: 'Computer Networking Program',
        category: 'Computer Networking',
        shortDescription: 'Learn the fundamentals of networking, routing, and infrastructure reliability.',
        description:
            'Explore network topologies, services, troubleshooting, and practical scenarios that strengthen infrastructure knowledge across remote teams.',
        duration: '6 Weeks',
        difficulty: 'Beginner',
        deliveryMode: 'REMOTE',
        eligibility: 'WORLDWIDE',
        startDate: '2026-11-03',
        endDate: '2026-12-18',
        applicationDeadline: '2026-10-28',
        availableSeats: 20,
        currentParticipants: 10,
        status: 'OPEN',
        skills: ['Networking', 'Troubleshooting', 'Routing', 'Packet Analysis'],
        learningOutcomes: ['Understand network fundamentals', 'Diagnose common issues', 'Build a resilient lab setup'],
        requirements: ['Stable internet', 'Interest in networking', 'Commitment to project tasks'],
        applicationQuestions: ['Where do you see networking in your career?', 'What devices or systems do you use?'],
        createdAt: '2026-09-02T14:00:00.000Z',
        updatedAt: '2026-09-02T14:00:00.000Z'
    }
];

const defaultData: AppData = {
    programs: initialPrograms,
    profiles: [
        {
            id: 'profile-admin',
            authUserId: 'auth-admin',
            fullName: 'TIKSE TECH Admin',
            username: 'tiksetech-admin',
            email: 'admin@tiksetech.dev',
            role: 'ADMIN',
            country: 'Global',
            timezone: 'UTC',
            shortBio: 'Program administrator and platform operations lead.',
            skills: ['Operations', 'Mentorship', 'Strategy'],
            createdAt: new Date().toISOString()
        }
    ],
    applications: [],
    enrollments: [],
    certificates: [],
    adminNotes: {}
};

function normalizeStringArray(value: unknown): string[] {
    if (Array.isArray(value)) {
        return value.map((item) => String(item)).filter(Boolean);
    }

    if (typeof value === 'string') {
        try {
            const parsed = JSON.parse(value);
            return Array.isArray(parsed) ? parsed.map((item) => String(item)).filter(Boolean) : [];
        } catch {
            return [];
        }
    }

    return [];
}

function mapDbProgram(row: any): Program {
    return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        category: row.category,
        shortDescription: row.short_description ?? '',
        description: row.description ?? '',
        duration: row.duration ?? '',
        difficulty: row.difficulty ?? 'Beginner',
        deliveryMode: row.delivery_mode ?? 'REMOTE',
        eligibility: row.eligibility ?? 'WORLDWIDE',
        startDate: row.start_date ?? '',
        endDate: row.end_date ?? '',
        applicationDeadline: row.application_deadline ?? '',
        availableSeats: Number(row.available_seats ?? 0),
        currentParticipants: Number(row.current_participants ?? 0),
        status: row.status ?? 'DRAFT',
        skills: normalizeStringArray(row.skills),
        learningOutcomes: normalizeStringArray(row.learning_outcomes),
        requirements: normalizeStringArray(row.requirements),
        applicationQuestions: normalizeStringArray(row.application_questions),
        communityPlatform: row.community_platform ?? undefined,
        communityUrl: row.community_url ?? undefined,
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString()
    };
}

function mapDbProfile(row: any): UserProfile {
    return {
        id: row.id,
        authUserId: row.auth_user_id ?? '',
        fullName: row.full_name ?? '',
        username: row.username ?? '',
        email: row.email ?? '',
        role: row.role ?? 'PARTICIPANT',
        country: row.country ?? 'Global',
        timezone: row.timezone ?? 'UTC',
        profilePhoto: row.profile_photo ?? undefined,
        shortBio: row.short_bio ?? undefined,
        skills: normalizeStringArray(row.skills),
        education: row.education ?? undefined,
        experience: row.experience ?? undefined,
        github: row.github ?? undefined,
        linkedin: row.linkedin ?? undefined,
        portfolio: row.portfolio ?? undefined,
        website: row.website ?? undefined,
        createdAt: row.created_at ?? new Date().toISOString()
    };
}

function mapDbApplication(row: any): Application {
    return {
        id: row.id,
        programId: row.program_id,
        applicantId: row.applicant_id,
        fullName: row.full_name ?? '',
        email: row.email ?? '',
        country: row.country ?? 'Global',
        timezone: row.timezone ?? 'UTC',
        education: row.education ?? '',
        experience: row.experience ?? '',
        skills: normalizeStringArray(row.skills),
        motivation: row.motivation ?? '',
        github: row.github ?? undefined,
        linkedin: row.linkedin ?? undefined,
        portfolio: row.portfolio ?? undefined,
        availability: row.availability ?? '',
        answers: row.answers && typeof row.answers === 'object' ? Object.fromEntries(Object.entries(row.answers).map(([key, value]) => [key, String(value)])) : {},
        status: row.status ?? 'SUBMITTED',
        submittedAt: row.submitted_at ?? new Date().toISOString()
    };
}

function mapDbEnrollment(row: any): Enrollment {
    return {
        id: row.id,
        programId: row.program_id,
        participantId: row.participant_id,
        cohortName: row.cohort_name ?? undefined,
        status: row.status ?? 'ENROLLED',
        joinedAt: row.joined_at ?? new Date().toISOString(),
        completedAt: row.completed_at ?? undefined
    };
}

function mapDbCertificate(row: any): Certificate {
    return {
        id: row.id,
        certificateNumber: row.certificate_number ?? '',
        verificationCode: row.verification_code ?? '',
        participantId: row.participant_id,
        programId: row.program_id,
        cohortId: row.cohort_id ?? undefined,
        certificateTitle: row.certificate_title ?? 'Certificate of Completion',
        issueDate: row.issued_at ?? new Date().toISOString(),
        completedAt: row.completed_at ?? new Date().toISOString(),
        status: row.status ?? 'ACTIVE',
        pdfPath: row.pdf_path ?? '',
        verificationUrl: row.verification_url ?? '',
        revokedAt: row.revoked_at ?? undefined,
        revocationReason: row.revocation_reason ?? undefined,
        revokedBy: row.revoked_by ?? undefined,
        createdAt: row.created_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString()
    };
}

async function ensureStoreFile() {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    try {
        await fs.access(DATA_FILE);
    } catch {
        await fs.writeFile(DATA_FILE, JSON.stringify(defaultData, null, 2));
    }
}

export async function readStore(): Promise<AppData> {
    await ensureStoreFile();
    const raw = await fs.readFile(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as AppData;
    return {
        ...defaultData,
        ...parsed,
        programs: parsed.programs?.length ? parsed.programs : defaultData.programs,
        profiles: parsed.profiles || defaultData.profiles,
        applications: parsed.applications || [],
        enrollments: parsed.enrollments || [],
        certificates: parsed.certificates || [],
        adminNotes: parsed.adminNotes || {}
    };
}

export async function saveStore(data: AppData) {
    await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
    await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2));
}


function isLocalStoreEnabled() {
    if (process.env.USE_LOCAL_STORE === 'true') return true;
    if (process.env.USE_LOCAL_STORE === 'false') return false;
    return process.env.NODE_ENV === 'test';
}

async function withPostgresFallback<T>(context: string, operation: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    if (isLocalStoreEnabled()) return fallback();
    if (!process.env.DATABASE_URL) {
        throw new Error(`[store:${context}] DATABASE_URL is required; local fallback is disabled outside local/test mode.`);
    }
    try {
        return await operation();
    } catch (error) {
        console.error(`[store:${context}] PostgreSQL operation failed:`, error);
        throw error;
    }
}

export async function listPrograms() {
    return withPostgresFallback('listPrograms', async () => {
        const { rows } = await getAletCloudPool().query('SELECT * FROM public.programs ORDER BY created_at DESC');
        return rows.map(mapDbProgram);
    }, async () => (await readStore()).programs);
}

export async function getProgramBySlug(slug: string) {
    return withPostgresFallback('getProgramBySlug', async () => {
        const { rows } = await getAletCloudPool().query('SELECT * FROM public.programs WHERE slug = $1 LIMIT 1', [slug]);
        return rows[0] ? mapDbProgram(rows[0]) : null;
    }, async () => (await readStore()).programs.find((p) => p.slug === slug) || null);
}

export async function createUserProfile(input: Partial<UserProfile> & { email: string; fullName: string; role?: UserProfile['role'] }) {
    return withPostgresFallback('createUserProfile', async () => {
        const id = input.id || uuidv4();
        const { rows } = await getAletCloudPool().query(
            `INSERT INTO public.profiles
              (id, auth_user_id, full_name, username, email, role, country, timezone, short_bio,
               skills, education, experience, github, linkedin, portfolio, website)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16)
             ON CONFLICT (email) DO NOTHING
             RETURNING *`,
            [id, input.authUserId || null, input.fullName, input.username || input.email.split('@')[0].toLowerCase(),
             input.email.toLowerCase(), input.role || 'PARTICIPANT', input.country || 'Global', input.timezone || 'UTC',
             input.shortBio || null, JSON.stringify(input.skills || []), input.education || null, input.experience || null,
             input.github || null, input.linkedin || null, input.portfolio || null, input.website || null]
        );
        if (rows[0]) return mapDbProfile(rows[0]);
        const existing = await getAletCloudPool().query('SELECT * FROM public.profiles WHERE email = $1 LIMIT 1', [input.email.toLowerCase()]);
        if (!existing.rows[0]) throw new Error('Profile insert conflicted but the existing profile could not be loaded.');
        return mapDbProfile(existing.rows[0]);
    }, async () => {
        const data = await readStore();
        const existing = data.profiles.find((p) => p.email.toLowerCase() === input.email.toLowerCase());
        if (existing) return existing;
        const profile: UserProfile = {
            id: input.id || uuidv4(), authUserId: input.authUserId || uuidv4(), fullName: input.fullName,
            username: input.username || input.email.split('@')[0].toLowerCase(), email: input.email,
            role: input.role || 'PARTICIPANT', country: input.country || 'Global', timezone: input.timezone || 'UTC',
            shortBio: input.shortBio || '', skills: input.skills || [], education: input.education || '',
            experience: input.experience || '', github: input.github || '', linkedin: input.linkedin || '',
            portfolio: input.portfolio || '', website: input.website || '', createdAt: new Date().toISOString()
        };
        data.profiles.push(profile); await saveStore(data); return profile;
    });
}

export async function getProfileByEmail(email: string) {
    return withPostgresFallback('getProfileByEmail', async () => {
        const { rows } = await getAletCloudPool().query('SELECT * FROM public.profiles WHERE lower(email) = lower($1) LIMIT 1', [email]);
        return rows[0] ? mapDbProfile(rows[0]) : null;
    }, async () => (await readStore()).profiles.find((p) => p.email.toLowerCase() === email.toLowerCase()) || null);
}

export async function getApplicationsByUser(userId: string) {
    return withPostgresFallback('getApplicationsByUser', async () => {
        const { rows } = await getAletCloudPool().query('SELECT * FROM public.applications WHERE applicant_id = $1 ORDER BY submitted_at DESC', [userId]);
        return rows.map(mapDbApplication);
    }, async () => (await readStore()).applications.filter((a) => a.applicantId === userId));
}

export async function getApplicationsForProgram(programId: string) {
    return withPostgresFallback('getApplicationsForProgram', async () => {
        const { rows } = await getAletCloudPool().query('SELECT * FROM public.applications WHERE program_id = $1 ORDER BY submitted_at DESC', [programId]);
        return rows.map(mapDbApplication);
    }, async () => (await readStore()).applications.filter((a) => a.programId === programId));
}

export async function createApplication(payload: Omit<Application, 'id' | 'status' | 'submittedAt'> & { applicationId?: string }) {
    return withPostgresFallback('createApplication', async () => {
        const { rows } = await getAletCloudPool().query(
            `INSERT INTO public.applications
              (id, program_id, applicant_id, full_name, email, country, timezone, education, experience,
               skills, motivation, github, linkedin, portfolio, availability, answers, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16::jsonb,'SUBMITTED')
             ON CONFLICT (program_id, applicant_id) DO NOTHING
             RETURNING *`,
            [payload.applicationId || uuidv4(), payload.programId, payload.applicantId, payload.fullName,
             payload.email, payload.country, payload.timezone, payload.education, payload.experience,
             JSON.stringify(payload.skills || []), payload.motivation, payload.github || null, payload.linkedin || null,
             payload.portfolio || null, payload.availability || 'SELF_PACED', JSON.stringify(payload.answers || {})]
        );
        if (rows[0]) return mapDbApplication(rows[0]);
        const existing = await getAletCloudPool().query(
            'SELECT * FROM public.applications WHERE program_id = $1 AND applicant_id = $2 LIMIT 1',
            [payload.programId, payload.applicantId]
        );
        if (!existing.rows[0]) throw new Error('Application conflict could not be resolved.');
        return mapDbApplication(existing.rows[0]);
    }, async () => {
        const data = await readStore();
        const existing = data.applications.find((a) => a.programId === payload.programId && a.applicantId === payload.applicantId);
        if (existing) return existing;
        const application: Application = { id: payload.applicationId || uuidv4(), ...payload, status: 'SUBMITTED', submittedAt: new Date().toISOString() };
        data.applications.push(application); await saveStore(data); return application;
    });
}

export async function setApplicationStatus(applicationId: string, status: Application['status']) {
    return withPostgresFallback('setApplicationStatus', async () => {
        const { rows } = await getAletCloudPool().query(
            'UPDATE public.applications SET status = $1 WHERE id = $2 RETURNING *', [status, applicationId]
        );
        return rows[0] ? mapDbApplication(rows[0]) : null;
    }, async () => {
        const data = await readStore(); const item = data.applications.find((a) => a.id === applicationId);
        if (!item) return null; item.status = status; await saveStore(data); return item;
    });
}

export async function createProgramRecord(input: Omit<Program, 'id' | 'slug' | 'createdAt' | 'updatedAt' | 'currentParticipants'> & { slug?: string }) {
    return withPostgresFallback('createProgramRecord', async () => {
        const title = input.title.trim();
        const slug = input.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const { rows } = await getAletCloudPool().query(
            `INSERT INTO public.programs
             (slug,title,category,short_description,description,duration,difficulty,delivery_mode,eligibility,
              start_date,end_date,application_deadline,available_seats,current_participants,status,skills,
              learning_outcomes,requirements,application_questions,community_url,community_platform)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,0,$14,$15::jsonb,$16::jsonb,$17::jsonb,$18::jsonb,$19,$20)
             RETURNING *`,
            [slug,title,input.category,input.shortDescription,input.description,input.duration,input.difficulty,
             input.deliveryMode,input.eligibility,input.startDate,input.endDate,input.applicationDeadline,
             input.availableSeats || 20,input.status,JSON.stringify(input.skills || []),
             JSON.stringify(input.learningOutcomes || []),JSON.stringify(input.requirements || []),
             JSON.stringify(input.applicationQuestions || []),input.communityUrl || null,input.communityPlatform || null]
        );
        return mapDbProgram(rows[0]);
    }, async () => {
        const data = await readStore(); const title = input.title.trim();
        const slug = input.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const program: Program = { ...input, id: uuidv4(), slug, currentParticipants: 0,
            availableSeats: input.availableSeats || 20, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        data.programs.push(program); await saveStore(data); return program;
    });
}

export async function getEnrollmentForParticipant(programId: string, participantId: string) {
    return withPostgresFallback('getEnrollmentForParticipant', async () => {
        const { rows } = await getAletCloudPool().query(
            'SELECT * FROM public.enrollments WHERE program_id = $1 AND participant_id = $2 LIMIT 1',
            [programId, participantId]
        );
        return rows[0] ? mapDbEnrollment(rows[0]) : null;
    }, async () => (await readStore()).enrollments.find((e) => e.programId === programId && e.participantId === participantId) || null);
}

export async function canAccessProgramCommunity(programId: string, participantId: string) {
    return withPostgresFallback('canAccessProgramCommunity', async () => {
        const { rows } = await getAletCloudPool().query(
            `SELECT EXISTS (
               SELECT 1 FROM public.enrollments WHERE program_id = $1 AND participant_id = $2 AND status IN ('ENROLLED','ACTIVE','COMPLETED')
             ) OR EXISTS (
               SELECT 1 FROM public.applications WHERE program_id = $1 AND applicant_id = $2 AND status IN ('ACCEPTED','SHORTLISTED')
             ) AS allowed`,
            [programId, participantId]
        );
        return Boolean(rows[0]?.allowed);
    }, async () => {
        const data = await readStore();
        const e = data.enrollments.find((x) => x.programId === programId && x.participantId === participantId);
        const a = data.applications.find((x) => x.programId === programId && x.applicantId === participantId);
        return Boolean((e && ['ENROLLED','ACTIVE','COMPLETED'].includes(e.status)) || (a && ['ACCEPTED','SHORTLISTED'].includes(a.status)));
    });
}

export async function enrollParticipant(programId: string, participantId: string) {
    return withPostgresFallback('enrollParticipant', async () => {
        const { rows } = await getAletCloudPool().query(
            `INSERT INTO public.enrollments (program_id, participant_id, status)
             VALUES ($1,$2,'ENROLLED')
             ON CONFLICT (program_id, participant_id) DO UPDATE SET program_id = EXCLUDED.program_id
             RETURNING *`,
            [programId, participantId]
        );
        return mapDbEnrollment(rows[0]);
    }, async () => {
        const data = await readStore();
        const existing = data.enrollments.find((e) => e.programId === programId && e.participantId === participantId);
        if (existing) return existing;
        const enrollment: Enrollment = { id: uuidv4(), programId, participantId, status: 'ENROLLED', joinedAt: new Date().toISOString() };
        data.enrollments.push(enrollment); await saveStore(data); return enrollment;
    });
}

export async function markParticipantCompleted(programId: string, participantId: string) {
    return withPostgresFallback('markParticipantCompleted', async () => {
        const client = await getAletCloudPool().connect();
        try {
            await client.query('BEGIN');
            const updated = await client.query(
                `UPDATE public.enrollments SET status = 'COMPLETED', completed_at = COALESCE(completed_at, now())
                 WHERE program_id = $1 AND participant_id = $2 RETURNING *`,
                [programId, participantId]
            );
            if (!updated.rows[0]) { await client.query('ROLLBACK'); return null; }
            await client.query(
                `INSERT INTO public.completion_records (program_id, participant_id, status)
                 SELECT $1, $2, 'COMPLETED'
                 WHERE NOT EXISTS (SELECT 1 FROM public.completion_records WHERE program_id = $1 AND participant_id = $2 AND status = 'COMPLETED')`,
                [programId, participantId]
            );
            await client.query('COMMIT');
            return mapDbEnrollment(updated.rows[0]);
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
    }, async () => {
        const data = await readStore(); const e = data.enrollments.find((x) => x.programId === programId && x.participantId === participantId);
        if (!e) return null; e.status = 'COMPLETED'; e.completedAt = new Date().toISOString(); await saveStore(data); return e;
    });
}

export async function createCertificateForProgram(programId: string, participantId: string) {
    return withPostgresFallback('createCertificateForProgram', async () => {
        const client = await getAletCloudPool().connect();
        try {
            await client.query('BEGIN');
            const existing = await client.query('SELECT * FROM public.certificates WHERE program_id = $1 AND participant_id = $2 LIMIT 1', [programId, participantId]);
            if (existing.rows[0]) { await client.query('COMMIT'); return mapDbCertificate(existing.rows[0]); }
            const lookup = await client.query(
                `SELECT pr.*, p.full_name, e.completed_at, ct.certificate_title
                 FROM public.programs pr
                 JOIN public.profiles p ON p.id = $2
                 JOIN public.enrollments e ON e.program_id = pr.id AND e.participant_id = p.id
                 LEFT JOIN public.certificate_templates ct ON ct.program_id = pr.id
                 WHERE pr.id = $1 AND e.status = 'COMPLETED'
                 LIMIT 1`,
                [programId, participantId]
            );
            if (!lookup.rows[0]) { await client.query('COMMIT'); return null; }
            const record = lookup.rows[0];
            const verificationCode = generateVerificationCode();
            const certificateNumber = generateCertificateNumber();
            const safeName = String(record.full_name).toLowerCase().replace(/\\s+/g, '-');
            const pdfPath = `/certificates/${safeName}-${verificationCode.toLowerCase()}.pdf`;
            const verificationUrl = `${appUrl}/certificates/verify/${verificationCode}`;
            const inserted = await client.query(
                `INSERT INTO public.certificates
                 (certificate_number, verification_code, participant_id, program_id, certificate_title,
                  issued_at, completed_at, status, pdf_path, verification_url)
                 VALUES ($1,$2,$3,$4,$5,now(),COALESCE($6,now()),'ACTIVE',$7,$8)
                 ON CONFLICT (participant_id, program_id) DO NOTHING
                 RETURNING *`,
                [certificateNumber, verificationCode, participantId, programId,
                 record.certificate_title || 'Certificate of Completion', record.completed_at, pdfPath, verificationUrl]
            );
            if (inserted.rows[0]) {
                await client.query('COMMIT');
                return mapDbCertificate(inserted.rows[0]);
            }
            const reload = await client.query('SELECT * FROM public.certificates WHERE program_id = $1 AND participant_id = $2', [programId, participantId]);
            await client.query('COMMIT');
            return reload.rows[0] ? mapDbCertificate(reload.rows[0]) : null;
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
    }, async () => {
        const data = await readStore(); const program = data.programs.find((x) => x.id === programId);
        const participant = data.profiles.find((x) => x.id === participantId);
        const enrollment = data.enrollments.find((x) => x.programId === programId && x.participantId === participantId);
        const existing = data.certificates.find((x) => x.programId === programId && x.participantId === participantId);
        if (existing) return existing;
        if (!program || !participant || !enrollment || enrollment.status !== 'COMPLETED') return null;
        const verificationCode = generateVerificationCode();
        const certificate: Certificate = { id: uuidv4(), certificateNumber: generateCertificateNumber(), verificationCode,
            participantId, programId, certificateTitle: 'Certificate of Completion', issueDate: new Date().toISOString(),
            completedAt: enrollment.completedAt || new Date().toISOString(), status: 'ACTIVE',
            pdfPath: `/certificates/${participant.fullName.toLowerCase().replace(/\\s+/g, '-')}-${verificationCode.toLowerCase()}.pdf`,
            verificationUrl: `${appUrl}/certificates/verify/${verificationCode}`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        data.certificates.push(certificate); await saveStore(data); return certificate;
    });
}

export async function verifyCertificateByCode(code: string) {
    const normalizedCode = code.trim().toUpperCase();
    return withPostgresFallback('verifyCertificateByCode', async () => {
        const { rows } = await getAletCloudPool().query(
            `SELECT c.*, p.full_name AS participant_name, pr.title AS program_title,
                    pr.category AS program_category, COALESCE(ct.issuer_name, 'TIKSE TECH') AS issuer_name
             FROM public.certificates c
             LEFT JOIN public.profiles p ON p.id = c.participant_id
             LEFT JOIN public.programs pr ON pr.id = c.program_id
             LEFT JOIN public.certificate_templates ct ON ct.program_id = c.program_id
             WHERE c.verification_code = $1 LIMIT 1`,
            [normalizedCode]
        );
        const row = rows[0];
        if (!row) return { found: false, certificate: null, revoked: false };
        return { found: true, certificate: mapDbCertificate(row), revoked: row.status === 'REVOKED',
            participantName: row.participant_name || 'Participant', programTitle: row.program_title || 'Program',
            programCategory: row.program_category || 'Technology', issuerName: row.issuer_name || 'TIKSE TECH' };
    }, async () => {
        const data = await readStore(); const certificate = data.certificates.find((x) => x.verificationCode === normalizedCode);
        if (!certificate) return { found: false, certificate: null, revoked: false };
        const participant = data.profiles.find((x) => x.id === certificate.participantId);
        const program = data.programs.find((x) => x.id === certificate.programId);
        return { found: true, certificate, revoked: certificate.status === 'REVOKED',
            participantName: participant?.fullName || 'Participant', programTitle: program?.title || 'Program',
            programCategory: program?.category || 'Technology', issuerName: 'TIKSE TECH' };
    });
}

export async function revokeCertificate(certificateId: string, reason: string, revokedBy: string) {
    return withPostgresFallback('revokeCertificate', async () => {
        const client = await getAletCloudPool().connect();
        try {
            await client.query('BEGIN');
            const { rows } = await client.query(
                `UPDATE public.certificates SET status = 'REVOKED', revoked_at = now(),
                    revocation_reason = $1, revoked_by = $2, updated_at = now()
                 WHERE id = $3 RETURNING *`,
                [reason, revokedBy, certificateId]
            );
            if (!rows[0]) { await client.query('ROLLBACK'); return null; }
            await client.query(
                `INSERT INTO public.audit_logs (actor, action, entity, entity_id, metadata)
                 VALUES ($1, 'CERTIFICATE_REVOKED', 'certificates', $2, $3::jsonb)`,
                [revokedBy, certificateId, JSON.stringify({ reason })]
            );
            await client.query('COMMIT');
            return mapDbCertificate(rows[0]);
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
    }, async () => {
        const data = await readStore(); const certificate = data.certificates.find((x) => x.id === certificateId);
        if (!certificate) return null;
        certificate.status = 'REVOKED'; certificate.revokedAt = new Date().toISOString();
        certificate.revocationReason = reason; certificate.revokedBy = revokedBy; certificate.updatedAt = new Date().toISOString();
        await saveStore(data); return certificate;
    });
}

export async function getAdminStats() {
    return withPostgresFallback('getAdminStats', async () => {
        const { rows } = await getAletCloudPool().query(
            `SELECT
              (SELECT count(*)::int FROM public.profiles) AS total_users,
              (SELECT count(*)::int FROM public.applications) AS total_applicants,
              (SELECT count(*)::int FROM public.programs WHERE status IN ('OPEN','IN_PROGRESS')) AS active_programs,
              (SELECT count(*)::int FROM public.applications WHERE status IN ('SUBMITTED','UNDER_REVIEW')) AS open_applications,
              (SELECT count(*)::int FROM public.applications WHERE status = 'ACCEPTED') AS accepted_participants,
              (SELECT count(*)::int FROM public.enrollments WHERE status IN ('ENROLLED','ACTIVE')) AS active_participants,
              (SELECT count(*)::int FROM public.enrollments WHERE status = 'COMPLETED') AS completed_participants,
              (SELECT count(*)::int FROM public.certificates WHERE status IN ('ACTIVE','REVOKED')) AS certificates_issued`
        );
        const r = rows[0];
        return { totalUsers:r.total_users, totalApplicants:r.total_applicants, activePrograms:r.active_programs,
            openApplications:r.open_applications, acceptedParticipants:r.accepted_participants,
            activeParticipants:r.active_participants, completedParticipants:r.completed_participants,
            certificatesIssued:r.certificates_issued };
    }, async () => {
        const data = await readStore();
        return { totalUsers:data.profiles.length, totalApplicants:data.applications.length,
            activePrograms:data.programs.filter((p) => ['OPEN','IN_PROGRESS'].includes(p.status)).length,
            openApplications:data.applications.filter((a) => ['SUBMITTED','UNDER_REVIEW'].includes(a.status)).length,
            acceptedParticipants:data.applications.filter((a) => a.status === 'ACCEPTED').length,
            activeParticipants:data.enrollments.filter((e) => ['ENROLLED','ACTIVE'].includes(e.status)).length,
            completedParticipants:data.enrollments.filter((e) => e.status === 'COMPLETED').length,
            certificatesIssued:data.certificates.filter((c) => ['ACTIVE','REVOKED'].includes(c.status)).length };
    });
}

export async function getUserById(userId: string) {
    return withPostgresFallback('getUserById', async () => {
        const { rows } = await getAletCloudPool().query('SELECT * FROM public.profiles WHERE id = $1 LIMIT 1', [userId]);
        return rows[0] ? mapDbProfile(rows[0]) : null;
    }, async () => (await readStore()).profiles.find((p) => p.id === userId) || null);
}

export async function addAdminNote(applicationId: string, note: string) {
    return withPostgresFallback('addAdminNote', async () => {
        await getAletCloudPool().query(
            'INSERT INTO public.admin_notes (application_id, note) VALUES ($1, $2)',
            [applicationId, note]
        );
        return true;
    }, async () => {
        const data = await readStore(); data.adminNotes[applicationId] = note; await saveStore(data); return true;
    });
}

export async function seedDemoData() {
    if (!isLocalStoreEnabled()) throw new Error('Demo seeding is only available in explicit local/test mode.');
    await saveStore(defaultData);
}
