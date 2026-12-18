/**
 * Unit tests: access rules, image-proxy allow-list, CORS parsing.
 * No database required. Run: npm run test:unit
 */
const rules = require('../services/accessRules');

describe('paper access', () => {
    const teacherA = { id: '5', role: 'teacher' };
    const teacherB = { id: '6', role: 'teacher' };
    const admin = { id: '000000000000000000000000', role: 'admin' };
    const paper = { id: 1, teacherId: 5 };

    test('owner and admin may use a paper; another teacher may not', () => {
        expect(rules.canAccessPaper(teacherA, paper)).toBe(true);
        expect(rules.canAccessPaper(admin, paper)).toBe(true);
        expect(rules.canAccessPaper(teacherB, paper)).toBe(false);
        expect(rules.canAccessPaper(null, paper)).toBe(false);
        expect(rules.canAccessPaper(teacherA, null)).toBe(false);
    });

    test('ids compare as strings across number / string shapes and legacy field names', () => {
        expect(rules.canAccessPaper(teacherA, { teacher_id: '5' })).toBe(true);
        expect(rules.canAccessPaper(teacherA, { created_by: 5 })).toBe(true);
        expect(rules.canAccessPaper(teacherB, { teacherId: undefined })).toBe(false);
        expect(rules.canAccessPaper({ id: undefined, role: 'teacher' }, { teacherId: undefined })).toBe(false);
    });

    test('a teacher assigned a subject of the linked exam can read/edit but not delete', () => {
        const exam = { subjectAssignments: [{ subject: 'Physics', teacherId: '6' }] };
        expect(rules.canAccessPaper(teacherB, paper, exam)).toBe(true);
        expect(rules.canDeletePaper(teacherB, paper)).toBe(false);
        expect(rules.canDeletePaper(teacherA, paper)).toBe(true);
        expect(rules.canDeletePaper(admin, paper)).toBe(true);
        expect(rules.canAccessPaper({ id: '9', role: 'teacher' }, paper, exam)).toBe(false);
    });
});

describe('image proxy allow-list (SSRF)', () => {
    const ok = u => rules.isAllowedImageUrl(u);
    test('allows Cloudinary and Supabase storage over https', () => {
        expect(ok('https://res.cloudinary.com/demo/image/upload/a.png')).toBe(true);
        expect(ok('https://exampleproject0000000.supabase.co/storage/v1/object/public/x.png')).toBe(true);
        expect(rules.isAllowedImageUrl('https://cdn.school.example/a.png', ['cdn.school.example'])).toBe(true);
    });
    test('blocks internal addresses, other hosts, plain http, odd ports, credentials and look-alikes', () => {
        for (const u of [
            'http://127.0.0.1:5000/api/admin', 'http://localhost/x', 'http://169.254.169.254/latest/meta-data/',
            'https://169.254.169.254/', 'https://[::1]/', 'https://evil.example/a.png',
            'http://res.cloudinary.com/a.png', 'https://res.cloudinary.com:8443/a.png',
            'https://user:pw@res.cloudinary.com/a.png', 'https://res.cloudinary.com.evil.example/a.png',
            'https://evilsupabase.co/a.png', 'https://supabase.co.evil.example/a.png',
            'file:///etc/passwd', 'ftp://res.cloudinary.com/a.png', 'not a url', '', undefined
        ]) expect(ok(u)).toBe(false);
    });
});

describe('CORS origin list', () => {
    test('unset or "*" means unrestricted; a list restricts', () => {
        expect(rules.parseAllowedOrigins('')).toBeNull();
        expect(rules.parseAllowedOrigins('*')).toBeNull();
        expect(rules.parseAllowedOrigins(undefined)).toBeNull();
        const list = rules.parseAllowedOrigins('https://a.example/, https://b.example');
        expect(list).toEqual(['https://a.example', 'https://b.example']);
        expect(rules.isOriginAllowed('https://a.example', list)).toBe(true);
        expect(rules.isOriginAllowed('https://evil.example', list)).toBe(false);
        expect(rules.isOriginAllowed(undefined, list)).toBe(true);
        expect(rules.isOriginAllowed('https://anything', null)).toBe(true);
    });
});

describe('subject areas (question edit permissions)', () => {
    test('REGRESSION: "Maths" covers Mathematics; Biology covers Botany and Zoology; other subjects stay separate', () => {
        expect(rules.sameSubjectArea('Maths', 'Mathematics')).toBe(true);
        expect(rules.sameSubjectArea('mathematics', 'Maths')).toBe(true);
        expect(rules.sameSubjectArea('Biology', 'Botany')).toBe(true);
        expect(rules.sameSubjectArea('Zoology', 'Biology')).toBe(true);
        expect(rules.sameSubjectArea('Physics', 'Chemistry')).toBe(false);
        expect(rules.sameSubjectArea('Physics', 'Mathematics')).toBe(false);
        expect(rules.sameSubjectArea('', '')).toBe(false);
        expect(rules.sameSubjectArea(undefined, 'Physics')).toBe(false);
    });
});
