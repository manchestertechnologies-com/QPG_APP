const { planSubject, paperSubjects, coveredSubjects, decideNewPaper, decideEdit, changedSubjects, extendedEnd } = require('../services/planRules');

const DAY = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-18T12:00:00Z');
const future = new Date(now + 10 * DAY).toISOString();
const past = new Date(now - DAY).toISOString();

describe('planRules', () => {
    test('subject names map to the four plan subjects', () => {
        expect(planSubject('Maths')).toBe('Mathematics');
        expect(planSubject('Botany')).toBe('Biology');
        expect(planSubject('Zoology')).toBe('Biology');
        expect(planSubject('English')).toBeNull();
    });

    test('a paper\'s subjects come from its sections, else its subject text', () => {
        expect(paperSubjects({ sections: [{ subject: 'Physics' }, { subject: 'Botany' }, { subject: 'Zoology' }] })).toEqual(['Physics', 'Biology']);
        expect(paperSubjects({ subject: 'Physics, Chemistry, Mathematics' })).toEqual(['Physics', 'Chemistry', 'Mathematics']);
    });

    test('covered subjects: active purchases, the assigned subject, all-subject access', () => {
        expect(coveredSubjects({ subscriptions: [{ subject: 'Physics', endsAt: future }, { subject: 'Chemistry', endsAt: past }] }, now)).toEqual(['Physics']);
        expect(coveredSubjects({ assignedSubject: 'Maths', subscriptions: [] }, now)).toEqual(['Mathematics']);
        expect(coveredSubjects({ allAccess: true, allAccessUntil: null }, now)).toHaveLength(4);
        expect(coveredSubjects({ allAccess: true, allAccessUntil: past }, now)).toEqual([]);
    });

    test('new paper: covered, free paper, or plan needed', () => {
        const physics = { accountSubject: 'Physics', subscriptions: [{ subject: 'Physics', endsAt: future }], freePapersUsed: 1 };
        expect(decideNewPaper({ role: 'teacher', access: physics, subjects: ['Physics'], now })).toEqual({ ok: true, free: false });
        expect(decideNewPaper({ role: 'teacher', access: { accountSubject: 'Physics', freePapersUsed: 0 }, subjects: ['Physics'], now })).toEqual({ ok: true, free: true });
        expect(decideNewPaper({ role: 'teacher', access: { accountSubject: 'Biology', freePapersUsed: 1 }, subjects: ['Botany', 'Zoology'], freePapers: 1, now })).toEqual({ ok: false, missing: ['Biology'] });
        expect(decideNewPaper({ role: 'admin', access: null, subjects: ['Biology'], now }).ok).toBe(true);
        expect(decideNewPaper({ role: 'teacher', access: { allAccess: true, freePapersUsed: 5 }, subjects: ['Botany', 'Zoology'], now })).toEqual({ ok: true, free: false });
        expect(decideNewPaper({ role: 'teacher', access: { allAccess: true }, subjects: ['Biology', 'Physics'], now })).toMatchObject({ ok: false, reason: 'ONE_SUBJECT' });
    });

    test('one account, one subject', () => {
        const fresh = { accountSubject: 'Physics', freePapersUsed: 0 };
        expect(decideNewPaper({ role: 'teacher', access: fresh, subjects: ['Chemistry'], now })).toMatchObject({ ok: false, reason: 'OTHER_SUBJECT', own: 'Physics', outside: ['Chemistry'] });
        expect(decideNewPaper({ role: 'teacher', access: { accountSubject: 'Maths', assignedSubject: 'Maths' }, subjects: ['Mathematics'], now })).toEqual({ ok: true, free: false });
        expect(decideNewPaper({ role: 'teacher', access: { accountSubject: null, freePapersUsed: 0 }, subjects: ['Physics'], now })).toMatchObject({ ok: false, reason: 'NO_SUBJECT' });
        expect(decideEdit({ role: 'teacher', access: { ...fresh, subscriptions: [{ subject: 'Physics', endsAt: future }] }, paper: {}, changed: ['Chemistry'], now })).toMatchObject({ ok: false, reason: 'OTHER_SUBJECT' });
    });

    test('changed subjects compare chosen question ids per subject', () => {
        const before = { sections: [{ subject: 'Physics', questions: ['a', 'b'] }, { subject: 'Chemistry', questions: [] }] };
        expect(changedSubjects(before, { sections: [{ subject: 'Physics', questions: ['b', 'a'] }, { subject: 'Chemistry', questions: [] }] })).toEqual([]);
        expect(changedSubjects(before, { sections: [{ subject: 'Physics', questions: ['a', 'c'] }, { subject: 'Chemistry', questions: ['x'] }] })).toEqual(['Physics', 'Chemistry']);
        expect(changedSubjects(before, { title: 'New name' })).toEqual([]);
    });

    test('editing: covered subjects yes; the free paper only in its first days', () => {
        const none = { accountSubject: 'Physics', freePapersUsed: 1 };
        const fresh = { metadata: { planFree: true }, createdAt: new Date(now - DAY).toISOString() };
        const old = { metadata: { planFree: true }, createdAt: new Date(now - 30 * DAY).toISOString() };
        expect(decideEdit({ role: 'teacher', access: none, paper: fresh, changed: ['Physics'], now }).ok).toBe(true);
        expect(decideEdit({ role: 'teacher', access: none, paper: old, changed: ['Physics'], now })).toEqual({ ok: false, missing: ['Physics'] });
        expect(decideEdit({ role: 'teacher', access: none, paper: { metadata: {} }, changed: ['Physics'], now }).ok).toBe(false);
        expect(decideEdit({ role: 'teacher', access: { accountSubject: 'Physics', subscriptions: [{ subject: 'Physics', endsAt: future }] }, paper: old, changed: ['Physics'], now }).ok).toBe(true);
        expect(decideEdit({ role: 'teacher', access: none, paper: { examId: 3 }, changed: ['Physics'], now }).ok).toBe(true);
    });

    test('buying again adds a month after the current end', () => {
        expect(extendedEnd(null, 30, now).getTime()).toBe(now + 30 * DAY);
        expect(extendedEnd(future, 30, now).getTime()).toBe(Date.parse(future) + 30 * DAY);
        expect(extendedEnd(past, 30, now).getTime()).toBe(now + 30 * DAY);
    });
});
