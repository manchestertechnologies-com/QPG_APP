/**
 * Who may make a new paper (pure functions, no database access).
 *
 * A teacher buys a subject for a month (₹199 by default). A paper may be made when every subject in it is covered by:
 *  - an active purchase of that subject,
 *  - the subject an administrator assigned to the account (admin-created teachers), or
 *  - "all subjects" access, given by an administrator (all-subject plans and the trial account).
 * A teacher who is not covered may make FREE_PAPERS free papers (1 by default) before buying.
 * Administrators are never limited.
 *
 * One account, one subject: a teacher works in the subject chosen at sign-up (or set by the administrator) and only
 * that subject can be in their papers or bought. All-subject access (trial account, institution plans) lifts this.
 */

const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology'];

/** "Maths" and "Mathematics" are one subject; Botany and Zoology are Biology. */
function subjectArea(s) {
    const t = String(s || '').trim().toLowerCase();
    if (t.includes('math')) return 'mathematics';
    if (t.includes('physic')) return 'physics';
    if (t.includes('chem')) return 'chemistry';
    if (t.includes('bio') || t.includes('botan') || t.includes('zoolog')) return 'biology';
    return t;
}

/** The plan subject a name belongs to ("Botany" -> "Biology"), or null when it is not one of the four. */
function planSubject(s) {
    const area = subjectArea(s);
    return SUBJECTS.find(x => x.toLowerCase() === area) || null;
}

/** The distinct plan subjects of a paper, from its sections or its "Physics, Chemistry" subject text. */
function paperSubjects(body) {
    const fromSections = Array.isArray(body?.sections) ? body.sections.map(s => s && (s.subject || s.name)) : [];
    const names = fromSections.length ? fromSections : String(body?.subject || '').split(',');
    const out = [];
    names.map(planSubject).forEach(s => { if (s && !out.includes(s)) out.push(s); });
    return out;
}

const isActive = (until, now) => until == null || new Date(until).getTime() > now;

/**
 * The subjects an account may use now.
 * access: { allAccess, allAccessUntil, assignedSubject, subscriptions: [{ subject, endsAt }] }
 */
function coveredSubjects(access, now = Date.now()) {
    if (!access) return [];
    if (access.allAccess && isActive(access.allAccessUntil, now)) return [...SUBJECTS];
    const out = [];
    const add = (s) => { const p = planSubject(s); if (p && !out.includes(p)) out.push(p); };
    add(access.assignedSubject);
    (access.subscriptions || []).forEach(x => { if (x && x.endsAt && new Date(x.endsAt).getTime() > now) add(x.subject); });
    return out;
}

/**
 * The one-subject rule. Null when the subjects are allowed, otherwise
 * { ok: false, reason: 'NO_SUBJECT' } (no subject chosen yet) or { ok: false, reason: 'OTHER_SUBJECT', own, outside }.
 * access.accountSubject is the account's subject (null when not chosen yet).
 */
function subjectLock(access, subjects, now = Date.now()) {
    if (!access || (access.allAccess && isActive(access.allAccessUntil, now))) return null;
    const own = planSubject(access.accountSubject);
    if (!own) return { ok: false, reason: 'NO_SUBJECT', missing: [] };
    const outside = [...new Set((subjects || []).map(planSubject).filter(s => s && s !== own))];
    return outside.length ? { ok: false, reason: 'OTHER_SUBJECT', own, outside, missing: [] } : null;
}

/**
 * May this user make a new paper with these subjects?
 * Returns { ok: true, free: false }, { ok: true, free: true } (uses a free paper) or { ok: false, missing: [...] }.
 */
function decideNewPaper({ role, access, subjects, freePapers = 1, now = Date.now() }) {
    if (role === 'admin') return { ok: true, free: false };
    // a teacher's paper has one subject, even with all-subject access
    if (new Set((subjects || []).map(planSubject).filter(Boolean)).size > 1) return { ok: false, reason: 'ONE_SUBJECT', missing: [] };
    const lock = subjectLock(access, subjects, now);
    if (lock) return lock;
    const covered = coveredSubjects(access, now);
    const missing = (subjects || []).map(planSubject).filter(Boolean).filter(s => !covered.includes(s));
    if (!missing.length) return { ok: true, free: false };
    const used = Number(access?.freePapersUsed) || 0;
    if (used < freePapers) return { ok: true, free: true };
    return { ok: false, missing: [...new Set(missing)] };
}

/** The new end date when a subject is bought (or extended): a month after today, or after the current end if later. */
function extendedEnd(currentEnd, days, now = Date.now()) {
    const from = currentEnd && new Date(currentEnd).getTime() > now ? new Date(currentEnd).getTime() : now;
    return new Date(from + days * 24 * 60 * 60 * 1000);
}

/** The plan subjects whose chosen questions differ between two versions of a paper (sections [{ subject, questions }]). */
function changedSubjects(before, after) {
    const ids = (body) => {
        const m = new Map();
        (Array.isArray(body?.sections) ? body.sections : []).forEach(s => {
            const p = planSubject(s && (s.subject || s.name));
            if (!p) return;
            const list = (Array.isArray(s.questions) ? s.questions : []).map(q => String(q && typeof q === 'object' ? (q._id || q.id) : q));
            m.set(p, [...(m.get(p) || []), ...list]);
        });
        return m;
    };
    if (!Array.isArray(after?.sections)) return [];
    const a = ids(before); const b = ids(after);
    const out = [];
    b.forEach((list, s) => {
        const old = a.get(s) || [];
        const same = old.length === list.length && [...old].sort().join(',') === [...list].sort().join(',');
        if (!same) out.push(s);
    });
    return out;
}

/** Days a free paper's questions may still be changed after it was made (it is one paper, not a free account). */
const FREE_EDIT_DAYS = 7;

/**
 * May this user change the questions of these subjects in an existing paper?
 * A covered subject: yes. Otherwise only in the free paper, during its first FREE_EDIT_DAYS days.
 */
function decideEdit({ role, access, paper, changed, now = Date.now() }) {
    if (role === 'admin' || !changed || !changed.length) return { ok: true };
    if (paper && (paper.examId || paper.exam_id)) return { ok: true }; // commissioned by an administrator
    const lock = subjectLock(access, changed, now);
    if (lock) return lock;
    const covered = coveredSubjects(access, now);
    const missing = changed.filter(s => !covered.includes(s));
    if (!missing.length) return { ok: true };
    const free = paper && paper.metadata && paper.metadata.planFree;
    const made = paper && paper.createdAt ? new Date(paper.createdAt).getTime() : 0;
    if (free && made && now - made < FREE_EDIT_DAYS * 24 * 60 * 60 * 1000) return { ok: true };
    return { ok: false, missing };
}

module.exports = { SUBJECTS, FREE_EDIT_DAYS, subjectArea, planSubject, paperSubjects, coveredSubjects, subjectLock, decideNewPaper, decideEdit, changedSubjects, extendedEnd };
