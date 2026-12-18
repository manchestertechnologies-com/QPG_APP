// End-to-end API checks. Started by tests/e2e/run.js against a throwaway in-memory PostgreSQL (never a real database).
const B = process.env.E2E_BASE || 'http://127.0.0.1:5070';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { (cond ? pass++ : fail++); console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${!cond && extra ? '  -> ' + extra : ''}`); return cond; };
const call = async (method, path, { token, body, raw } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(B + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (raw) return { status: res.status, buf: Buffer.from(await res.arrayBuffer()), headers: res.headers };
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
};

(async () => {
  // ── logins ───────────────────────────────────────────────────────────────
  const bad = await call('POST', '/api/auth/login', { body: { email: 'hello@manchestertechnologies.in', password: 'nope' } });
  ok(bad.status === 400 && bad.data.msg === 'Invalid email or password.', 'admin: wrong password rejected with the uniform message');
  const adminLogin = await call('POST', '/api/auth/login', { body: { email: 'hello@manchestertechnologies.in', password: 'local-test-admin-pass' } });
  ok(adminLogin.status === 200 && adminLogin.data.token, 'admin: login with the test password');
  const admin = adminLogin.data.token;
  const t1 = await call('POST', '/api/auth/login', { body: { email: 'physics@gmail.com', password: 'local-test-faculty-pass' } });
  ok(t1.status === 200, 'teacher (physics): login with seeded test password');
  const t2 = await call('POST', '/api/auth/login', { body: { email: 'chemistry@gmail.com', password: 'local-test-faculty-pass' } });
  const teacher1 = t1.data.token, teacher2 = t2.data.token;
  ok((await call('GET', '/api/auth/me', { token: teacher1 })).data.user.subject === 'Physics', 'GET /me returns the teacher');

  // ── faculty list ───────────────────────────────────────────────────────────
  const fac = await call('GET', '/api/admin/teachers', { token: admin });
  ok(fac.status === 200 && fac.data.length === 5 && fac.data.every(t => t.omrAccess === undefined), 'admin: faculty list returns all 5 teachers', JSON.stringify(fac.data).slice(0, 120));
  ok((await call('PATCH', `/api/admin/teachers/${fac.data[0].id}/omr-access`, { token: admin, body: { enabled: true } })).status === 404, 'OMR access route is gone');
  ok((await call('GET', '/api/omr/papers', { token: admin })).status === 404, 'OMR routes are gone');
  ok((await call('POST', '/api/lab/login', { body: { labId: 'x', password: 'y' } })).status === 404, 'lab routes are gone');

  // ── question generation (reads the real question bank) ───────────────────
  const gen = await call('POST', '/api/questions/chapter-distribution', { token: teacher1, body: {
    subject: 'Physics', classes: '12', examType: 'NEET', chapterQuotas: { 'Atoms': 4, 'Alternating Current': 4, 'Current Electricity': 4 },
    typeAllocations: { mcq: 12 }, difficultyDistribution: { easy: 30, medium: 50, hard: 20 } } });
  ok(gen.status === 200 && gen.data.total === 12 && gen.data.complete, 'AutoFetch: 3 chapters x 4 = 12 delivered', JSON.stringify(gen.data?.distributionReport));
  const per = {}; (gen.data.questions || []).forEach(q => { per[q.chapter] = (per[q.chapter] || 0) + 1; });
  ok(Object.values(per).every(n => n === 4) && Object.keys(per).length === 3, 'AutoFetch: exactly 4 per chapter', JSON.stringify(per));
  const qs = gen.data.questions;

  // a NEET paper must fill up even when most of a chapter's questions carry the JEE tag (tag fallback), and show no shortfall
  const genBig = await call('POST', '/api/questions/chapter-distribution', { token: teacher1, body: {
    subject: 'Physics', classes: '12', examType: 'NEET', chapterQuotas: { 'Current Electricity': 25, 'Atoms': 20 },
    typeAllocations: { mcq: 45 }, difficultyDistribution: { easy: 30, medium: 50, hard: 20 } } });
  ok(genBig.status === 200 && genBig.data.total === 45 && genBig.data.complete, 'AutoFetch: NEET paper of 45 from two chapters is complete (exam-tag fallback)', JSON.stringify(genBig.data?.distributionReport).slice(0, 200));

  // ── commissioned exams: "delete all" removes them from the database for good
  const mkExam = (title) => call('POST', '/api/exams/commission', { token: admin, body: { title, examType: 'CET', classes: ['12'], duration_minutes: 180,
    subjectAssignments: ['Physics', 'Chemistry', 'Mathematics', 'Biology'].map(subject => ({ subject, teacherId: 'admin', teacherName: 'Admin', targetQuestions: 60, status: 'Pending' })) } });
  const ex1 = await mkExam('E2E Delete All A'); const ex2 = await mkExam('E2E Delete All B');
  ok(ex1.status === 200 && ex2.status === 200, 'commissioned exams: two exams created');
  const delAllNoAuth = await call('DELETE', '/api/exams/commissioned/all', { token: teacher1 });
  ok(delAllNoAuth.status === 403, 'delete all commissioned: a teacher is refused', String(delAllNoAuth.status));
  const delAll = await call('DELETE', '/api/exams/commissioned/all', { token: admin });
  ok(delAll.status === 200 && delAll.data.deleted >= 2, 'delete all commissioned: exams deleted', JSON.stringify(delAll.data));
  const afterAll = await call('GET', '/api/exams/commissioned', { token: admin });
  ok(afterAll.status === 200 && !afterAll.data.some(e => /E2E Delete All/.test(e.title)), 'delete all commissioned: nothing of them is left in the database');
  const againAll = await call('DELETE', '/api/exams/commissioned/all', { token: admin });
  ok(againAll.status === 200 && againAll.data.deleted === 0, 'delete all commissioned: running it again deletes nothing');

  // ── a commissioned exam's subject block is filled ONLY by a paper created from that block, never by a look-alike title
  const exNA = await call('POST', '/api/exams/commission', { token: admin, body: { title: 'E2E Block Rule', examType: 'CET', classes: ['12'], duration_minutes: 180,
    subjectAssignments: ['Physics', 'Chemistry'].map(subject => ({ subject, teacherId: 'admin', teacherName: 'Admin', targetQuestions: 60, status: 'Pending' })) } });
  const exId = exNA.data?.exam?._id || exNA.data?.exam?.id;
  const stray = await call('POST', '/api/papers', { token: admin, body: { title: 'E2E Block Rule - Physics practice', subject: 'Physics', examType: 'CET', classes: ['12'], questions: [], questionObjects: [], status: 'Draft' } });
  ok(stray.status === 200 || stray.status === 201, 'block rule: a paper whose title contains the exam name can be saved', String(stray.status));
  const lookCommissioned = async () => (await call('GET', '/api/exams/commissioned', { token: admin })).data.find(e => String(e._id || e.id) === String(exId));
  let blk = await lookCommissioned();
  ok(blk && blk.subjectAssignments.every(sa => !sa.submittedPaperId), 'block rule: that look-alike paper did NOT fill any subject block', JSON.stringify(blk?.subjectAssignments?.map(s => !!s.submittedPaperId)));
  const own = await call('POST', '/api/papers', { token: admin, body: { title: 'Physics block paper', subject: 'Physics', examType: 'CET', classes: ['12'], examId: exId, questions: [], questionObjects: [], status: 'Draft' } });
  ok(own.status === 200 || own.status === 201, 'block rule: a paper created from the Physics block is saved', String(own.status));
  blk = await lookCommissioned();
  const phy = blk?.subjectAssignments?.find(s => s.subject === 'Physics'); const chem = blk?.subjectAssignments?.find(s => s.subject === 'Chemistry');
  ok(!!phy?.submittedPaperId && !chem?.submittedPaperId, 'block rule: only the Physics block is filled, Chemistry stays empty');
  await call('DELETE', '/api/exams/commissioned/all', { token: admin });

  // ── the commissioned-exam flow end to end: blocks -> papers saved from each block -> merge -> merged paper sits under the exam type
  const flowEx = await call('POST', '/api/exams/commission', { token: admin, body: { title: 'E2E NEET Flow', examType: 'NEET', classes: ['12'], duration_minutes: 180,
    subjectAssignments: ['Physics', 'Chemistry'].map(subject => ({ subject, teacherId: 'admin', teacherName: 'Admin', targetQuestions: 45, status: 'Pending' })) } });
  const flowId = flowEx.data?.exam?._id || flowEx.data?.exam?.id;
  const qs3 = (subject) => Array.from({ length: 3 }, (_, i) => ({ _id: `${subject}${i}`, id: `${subject}${i}`, type: 'MCQ', subject, chapter: 'X', marks: 4, questionText: `${subject} question ${i}?`, options: ['A', 'B', 'C', 'D'], correct_option: 'B', answer: 'B' }));
  const flowPhy = await call('POST', '/api/papers', { token: admin, body: { title: 'E2E NEET Flow - Physics', subject: 'Physics', examType: 'NEET', classes: ['12'], examId: flowId, questions: qs3('Physics'), questionObjects: qs3('Physics'), status: 'Draft' } });
  ok(flowPhy.status === 200 || flowPhy.status === 201, 'flow: Physics paper saved from its block', String(flowPhy.status));
  // closing the laptop = a brand new request later: the saved paper and its link are still there
  let flowNow = (await call('GET', '/api/exams/commissioned', { token: admin })).data.find(e => String(e._id || e.id) === String(flowId));
  ok(!!flowNow?.subjectAssignments?.find(s => s.subject === 'Physics')?.submittedPaperId && !flowNow?.subjectAssignments?.find(s => s.subject === 'Chemistry')?.submittedPaperId, 'flow: the saved Physics paper is still linked later, Chemistry still empty');
  const flowChem = await call('POST', '/api/papers', { token: teacher2, body: { title: 'E2E NEET Flow - Chemistry', subject: 'Chemistry', examType: 'NEET', classes: ['12'], examId: flowId, questions: qs3('Chemistry'), questionObjects: qs3('Chemistry'), status: 'Draft' } });
  ok(flowChem.status === 200 || flowChem.status === 201, 'flow: another teacher saves the Chemistry paper from its block', String(flowChem.status));
  flowNow = (await call('GET', '/api/exams/commissioned', { token: admin })).data.find(e => String(e._id || e.id) === String(flowId));
  const readyIds = (flowNow?.subjectAssignments || []).map(s => s.submittedPaperId && (s.submittedPaperId._id || s.submittedPaperId.id || s.submittedPaperId)).filter(Boolean);
  ok(readyIds.length === 2, 'flow: both subject blocks are filled', String(readyIds.length));
  const flowMerge = await call('POST', '/api/exams/merge', { token: admin, body: { title: 'E2E NEET Flow - Grand Assessment', examType: 'NEET', paperIds: readyIds, duration_minutes: 180 } });
  ok(flowMerge.status === 201 && flowMerge.data.paper?.examType === 'NEET' && /Grand Assessment/.test(flowMerge.data.paper?.title || ''), 'flow: merged paper is saved with the exam type NEET', JSON.stringify({ s: flowMerge.status, t: flowMerge.data?.paper?.examType }));
  const allPapersNow = await call('GET', '/api/papers/admin/all', { token: admin });
  ok(Array.isArray(allPapersNow.data) && allPapersNow.data.some(p => /E2E NEET Flow - Grand/.test(p.title) && /NEET/i.test(p.examType || p.exam_type || '')), 'flow: the merged paper is listed in Saved Papers under NEET');
  await call('DELETE', '/api/exams/commissioned/all', { token: admin });

  // ── wizard drafts: unfinished work survives a closed laptop, and is private to its owner
  const draftBody = { state: { currentStep: 4, selectedChapters: ['Atoms', 'Current Electricity'], chapterQuotas: { Atoms: 20 } }, meta: { title: 'NEET Physics', step: 4, resumeUrl: '/teacher/create-paper' } };
  ok((await call('PUT', '/api/drafts/free', { token: teacher1, body: draftBody })).status === 200, 'drafts: a teacher saves an unfinished paper');
  const dGet = await call('GET', '/api/drafts/free', { token: teacher1 });
  ok(dGet.status === 200 && dGet.data.state.currentStep === 4 && dGet.data.state.selectedChapters.length === 2, 'drafts: it comes back exactly as saved (a later request = laptop closed and reopened)');
  ok((await call('PUT', '/api/drafts/free', { token: teacher1, body: { state: { currentStep: 5 }, meta: draftBody.meta } })).status === 200 && (await call('GET', '/api/drafts/free', { token: teacher1 })).data.state.currentStep === 5, 'drafts: saving again updates the same draft (no copies)');
  ok((await call('GET', '/api/drafts/free', { token: teacher2 })).status === 404, 'drafts: another teacher cannot see it');
  const dList = await call('GET', '/api/drafts', { token: teacher1 });
  ok(dList.status === 200 && dList.data.length === 1 && dList.data[0].key === 'free' && dList.data[0].meta.title === 'NEET Physics', 'drafts: the list shows my draft with its summary');
  ok((await call('PUT', '/api/drafts/bad key!', { token: teacher1, body: draftBody })).status === 400, 'drafts: an invalid key is refused');
  ok((await call('PUT', '/api/drafts/free', { token: teacher1, body: { nope: 1 } })).status === 400, 'drafts: a body without state is refused');
  ok((await call('GET', '/api/drafts/free')).status === 401, 'drafts: sign-in is required');
  ok((await call('DELETE', '/api/drafts/free', { token: teacher1 })).status === 200 && (await call('GET', '/api/drafts/free', { token: teacher1 })).status === 404, 'drafts: deleting removes it');

  // ── maintenance mode: "updates going on" for everyone except admins, switchable without a restart
  ok((await call('GET', '/api/maintenance')).data.on === false, 'maintenance: off by default (public status)');
  const mOn = await call('PUT', '/api/admin/maintenance', { token: admin, body: { on: true, message: 'Updating the question bank.' } });
  ok(mOn.status === 200 && mOn.data.on === true, 'maintenance: admin can switch it on', JSON.stringify(mOn.data));
  const mTeacher = await call('GET', '/api/papers', { token: teacher1 });
  ok(mTeacher.status === 503 && mTeacher.data.maintenance === true && /Updating/.test(mTeacher.data.message), 'maintenance: a teacher gets the maintenance answer (503)', JSON.stringify(mTeacher.data));
  ok((await call('GET', '/api/papers', { token: admin })).status === 200, 'maintenance: an admin keeps working');
  ok((await call('GET', '/api/health')).status === 200, 'maintenance: health check still answers');
  ok((await call('GET', '/api/maintenance')).data.on === true, 'maintenance: public status shows it is on');
  ok((await call('POST', '/api/auth/login', { body: { email: 'hello@manchestertechnologies.in', password: 'local-test-admin-pass' } })).status === 200, 'maintenance: signing in still works');
  ok((await call('PUT', '/api/admin/maintenance', { token: teacher1, body: { on: false } })).status === 503, 'maintenance: a teacher cannot switch it off (and is not let through)');
  const mOff = await call('PUT', '/api/admin/maintenance', { token: admin, body: { on: false } });
  ok(mOff.status === 200 && mOff.data.on === false, 'maintenance: admin switches it off');
  ok((await call('GET', '/api/papers', { token: teacher1 })).status === 200, 'maintenance: teachers work again straight away');
  const mTimed = await call('PUT', '/api/admin/maintenance', { token: admin, body: { on: true, minutes: 30 } });
  ok(mTimed.data.on === true && !!mTimed.data.until, 'maintenance: a timed switch-on carries an end time', JSON.stringify(mTimed.data));
  await call('PUT', '/api/admin/maintenance', { token: admin, body: { on: false } });
  ok((await call('POST', '/api/client-log', { body: { kind: 'error', message: 'e2e probe', page: '/x' } })).status === 204, 'client-log: browser errors are accepted');

  // ── papers: save, ownership, update, export ──────────────────────────────
  const paperBody = (title, questions, extra = {}) => ({ title, subject: 'Physics', examType: 'NEET', classes: ['12'], questions: questions.map(q => q._id), questionObjects: questions, totalQuestions: questions.length, status: 'Draft', ...extra });
  const saved = await call('POST', '/api/papers', { token: teacher1, body: paperBody('E2E Physics Paper', qs.slice(0, 8), { metadata: { pqrsSeed: 'seed-e2e-1' } }) });
  ok(saved.status === 200 && saved.data._id, 'teacher: save paper', JSON.stringify(saved.data).slice(0, 200));
  const paperId = saved.data._id;
  ok((await call('GET', `/api/papers/${paperId}`, { token: teacher1 })).status === 200, 'owner can read the paper');
  ok((await call('GET', `/api/papers/${paperId}`, { token: teacher2 })).status === 404, 'another teacher gets 404 for it');
  ok((await call('PUT', `/api/papers/${paperId}`, { token: teacher2, body: { title: 'hijack' } })).status === 404, 'another teacher cannot update it');
  ok((await call('DELETE', `/api/papers/${paperId}`, { token: teacher2 })).status === 404, 'another teacher cannot delete it');
  ok((await call('GET', `/api/papers/${paperId}`, { token: admin })).status === 200, 'admin can read it');
  const list = await call('GET', '/api/papers', { token: teacher2 });
  ok(list.status === 200 && !list.data.some(p => String(p._id) === String(paperId)), "teacher2's list does not include teacher1's paper");
  const upd = await call('PUT', `/api/papers/${paperId}`, { token: teacher1, body: { title: 'E2E Physics Paper (edited)' } });
  ok(upd.status === 200 && upd.data.title.includes('edited'), 'owner can update the paper', upd.data?.msg);
  const word = await call('GET', `/api/papers/${paperId}/export-word`, { token: teacher1, raw: true });
  ok(word.status === 200 && word.buf.slice(0, 2).toString() === 'PK', 'Word export returns a .docx', `status ${word.status}`);
  const pdf = await call('GET', `/api/papers/${paperId}/export-pdf`, { token: teacher1, raw: true });
  ok(pdf.status === 200 && pdf.buf.slice(0, 4).toString() === '%PDF', 'PDF export returns a PDF', `status ${pdf.status}`);
  ok((await call('GET', `/api/papers/${paperId}/export-pdf`, { token: teacher2, raw: true })).status === 404, 'PDF export refused for another teacher');

  // ── image proxy ───────────────────────────────────────────────────────────
  ok((await call('GET', '/api/papers/proxy-image?url=' + encodeURIComponent('http://127.0.0.1:5070/api/health'), {})).status === 400, 'image proxy refuses an internal URL');

  // ── online exams are gone ─────────────────────────────────────────────────────
  ok((await call('POST', '/api/exams/from-paper', { token: admin, body: { paperId, title: 'E2E Exam', duration_minutes: 30 } })).status === 404, 'online exam from a paper: route is gone');
  ok((await call('GET', '/api/exams/lab-active')).status === 404, 'student lab portal: route is gone');

  // ── merge ───────────────────────────────────────────────────────────────────
  const p2 = await call('POST', '/api/papers', { token: teacher1, body: paperBody('E2E Paper B', qs.slice(8, 12)) });
  const merge = await call('POST', '/api/exams/merge', { token: admin, body: { title: 'E2E Merged', examType: 'NEET', paperIds: [p2.data._id, paperId] } });
  ok(merge.status === 201, 'merge: two papers', JSON.stringify(merge.data).slice(0, 200));
  ok(merge.data.exam.questions.length === 12 && merge.data.exam.sections.length === 1, 'merge: 12 questions, subject section counted', `q=${merge.data.exam?.questions?.length} sections=${merge.data.exam?.sections?.length}`);
  const cet = await call('POST', '/api/exams/merge', { token: admin, body: { title: 'E2E Merged CET', examType: 'CET', paperIds: [paperId] } });
  ok(cet.data.paper.total_marks === 8 || cet.data.paper.totalMarks === 8 || cet.data.exam.sections[0].markingRules.correct === 1, 'merge: CET marks follow the exam type', JSON.stringify(cet.data.exam?.sections?.[0]?.markingRules));

  // ── faculty management hardening, health, approval, read-only bank ────────────────────────────────
  {
    // faculty management hardening
    const weak = await call('POST', '/api/admin/teachers', { token: admin, body: { name: 'Weak Pw', email: 'weak@example.com', password: 'short', subject: 'Physics' } });
    ok(weak.status === 400 && /8 characters/.test(weak.data.msg), 'faculty: a short password is refused');
    const badMail = await call('POST', '/api/admin/teachers', { token: admin, body: { name: 'Bad Mail', email: 'not-an-email', password: 'longenough1', subject: 'Physics' } });
    ok(badMail.status === 400, 'faculty: an invalid e-mail is refused');
    const badSubject = await call('POST', '/api/admin/teachers', { token: admin, body: { name: 'Bad Sub', email: 'sub@example.com', password: 'longenough1', subject: 'Astrology' } });
    ok(badSubject.status === 400, 'faculty: an unknown department is refused');
    const made = await call('POST', '/api/admin/teachers', { token: admin, body: { name: 'New Faculty', email: 'newfaculty@example.com', password: 'longenough1', subject: 'maths' } });
    ok(made.status === 200 && made.data.subject === 'Mathematics', 'faculty: created, "maths" stored as Mathematics', JSON.stringify(made.data).slice(0, 160));
    const pw = await call('PUT', `/api/admin/teachers/${made.data.id}/password`, { token: admin, body: { newPassword: 'anotherlong1' } });
    ok(pw.status === 200, 'faculty: password reset works');
    ok((await call('PUT', '/api/admin/teachers/999999/password', { token: admin, body: { newPassword: 'anotherlong1' } })).status === 404, 'faculty: password reset of an unknown id is a 404, not a fake success');
    ok((await call('POST', '/api/auth/login', { body: { email: 'newfaculty@example.com', password: 'anotherlong1' } })).status === 200, 'faculty: can sign in with the reset password');
    const delUnknown = await call('DELETE', '/api/admin/teachers/999999', { token: admin });
    ok(delUnknown.status === 404, 'faculty: deleting an unknown id is a 404');
    const adminRow = await call('GET', '/api/auth/me', { token: admin });
    ok((await call('DELETE', `/api/admin/teachers/${adminRow.data.user.id}`, { token: admin })).status === 404, 'faculty: the administrator account cannot be deleted from the faculty screen');
    ok((await call('DELETE', `/api/admin/teachers/${made.data.id}`, { token: admin })).status === 200, 'faculty: delete works');
    ok((await call('POST', '/api/auth/login', { body: { email: 'newfaculty@example.com', password: 'anotherlong1' } })).status === 400, 'faculty: a deleted account can no longer sign in');

    // health
    const health = await call('GET', '/api/health');
    ok(health.status === 200 && health.data.db === 'ok', 'health: reports the database as ok');

    // approval workflow
    const pap = await call('POST', '/api/papers', { token: teacher1, body: paperBody('Approval Paper', qs.slice(0, 4)) });
    const pid = pap.data._id;
    const appr = await call('PUT', `/api/papers/admin/${pid}/status`, { token: admin, body: { status: 'Approved' } });
    ok(appr.status === 200 && appr.data.status === 'Approved', 'approval: admin can approve a paper');
    ok((await call('PUT', `/api/papers/admin/${pid}/status`, { token: teacher1, body: { status: 'Approved' } })).status === 403, 'approval: a teacher cannot approve');
    ok((await call('PUT', `/api/papers/admin/${pid}/status`, { token: admin, body: { status: 'Whatever' } })).status === 400, 'approval: an invalid status is refused');
    await call('DELETE', `/api/papers/${pid}`, { token: teacher1 });

    // the shared question banks are read-only: every route that wrote to them is gone
    for (const [m, u] of [['POST', '/api/questions'], ['POST', '/api/questions/bulk-import'], ['POST', '/api/questions/update/x'], ['POST', '/api/questions/x/fix'], ['DELETE', '/api/questions/x'], ['POST', '/api/questions/x/generate-variant'], ['POST', '/api/questions/convert-numerical/x']]) {
      const r = await call(m, u, { token: admin, body: { question: 'x' } });
      ok(r.status === 404, `question bank is read-only: ${m} ${u} is gone`, String(r.status));
    }


    // plain-text 500s are gone: an unknown route is JSON
    const nf = await call('GET', '/api/does-not-exist', { token: admin });
    ok(nf.status === 404 && nf.data && nf.data.msg, 'unknown routes answer with a JSON message');
  }

  // ── cleanup of the draft ───────────────────────────────────────────────────
  ok((await call('DELETE', `/api/papers/${p2.data._id}`, { token: teacher1 })).status === 200, 'owner can delete own paper');

  // ── sign-up, free paper, buying a subject ───────────────────────────────────
  const crypto = require('crypto');
  const mail = 'new.teacher@example.com';
  ok((await call('POST', '/api/account/signup/start', { body: { name: 'New Teacher', email: mail } })).status === 400, 'sign-up: the subject must be chosen');
  const s1 = await call('POST', '/api/account/signup/start', { body: { name: 'New Teacher', email: mail, phone: '9876543210', subject: 'Physics' } });
  ok(s1.status === 200 && /^\d{6}$/.test(s1.data.devCode || ''), 'sign-up: a 6-digit code is made', JSON.stringify(s1.data));
  ok((await call('POST', '/api/account/signup/start', { body: { name: 'New Teacher', email: mail, subject: 'Physics' } })).status === 429, 'sign-up: a second code within a minute is refused');
  ok((await call('POST', '/api/account/signup/start', { body: { name: 'X', email: 'physics@gmail.com', subject: 'Physics' } })).status === 409, 'sign-up: an email that has an account is refused');
  ok((await call('POST', '/api/account/signup/verify', { body: { email: mail, code: '000000' === s1.data.devCode ? '111111' : '000000', password: 'teacher-pass-1' } })).status === 400, 'sign-up: a wrong code is refused');
  ok((await call('POST', '/api/account/signup/verify', { body: { email: mail, code: s1.data.devCode, password: 'short' } })).status === 400, 'sign-up: a short password is refused');
  const s2 = await call('POST', '/api/account/signup/verify', { body: { email: mail, code: s1.data.devCode, password: 'teacher-pass-1' } });
  ok(s2.status === 200 && s2.data.token && s2.data.user.role === 'teacher' && s2.data.user.subject === 'Physics', 'sign-up: the right code creates a Physics teacher and signs in', JSON.stringify(s2.data).slice(0, 160));
  ok((await call('POST', '/api/account/signup/verify', { body: { email: mail, code: s1.data.devCode, password: 'teacher-pass-1' } })).status === 400, 'sign-up: a code works only once');
  ok((await call('POST', '/api/auth/login', { body: { email: mail, password: 'teacher-pass-1' } })).status === 200, 'sign-up: the new teacher can sign in');
  const nt = s2.data.token;
  let plan = await call('GET', '/api/account/plan', { token: nt });
  ok(plan.status === 200 && plan.data.freePapersLeft === 1 && plan.data.covered.length === 0 && plan.data.priceInr === 199 && plan.data.accountSubject === 'Physics', 'plan: a new teacher has 1 free paper, subject Physics, nothing bought', JSON.stringify(plan.data));
  const mixed = { title: 'Full NEET', examType: 'NEET', subject: 'Physics, Chemistry, Botany, Zoology', sections: ['Physics', 'Chemistry', 'Botany', 'Zoology'].map(s => ({ subject: s, questions: [] })), questions: [], silent: true };
  const other = await call('POST', '/api/papers', { token: nt, body: mixed });
  ok(other.status === 400 && other.data.code === 'ONE_SUBJECT', 'one subject: a paper with several subjects is refused, even the free one', JSON.stringify(other.data));
  ok((await call('POST', '/api/papers', { token: nt, body: { ...mixed, subject: 'Chemistry', sections: [{ subject: 'Chemistry', questions: [] }] } })).status === 403, 'one subject: a paper in another subject is refused');
  ok((await call('GET', '/api/account/plan', { token: nt })).data.freePapersLeft === 1, 'one subject: the refused paper did not use the free paper');
  const neet = { title: 'Free NEET Physics', examType: 'NEET', subject: 'Physics', sections: [{ subject: 'Physics', questions: [] }], questions: [], silent: true };
  const fp = await call('POST', '/api/papers', { token: nt, body: neet });
  ok(fp.status === 200 && fp.data.metadata && fp.data.metadata.planFree === true, 'plan: the free paper (NEET Physics)', JSON.stringify(fp.data).slice(0, 160));
  const p402 = await call('POST', '/api/papers', { token: nt, body: { ...neet, title: 'Second' } });
  ok(p402.status === 402 && p402.data.code === 'PLAN_REQUIRED' && p402.data.missing.join() === 'Physics', 'plan: a second paper needs Physics bought', JSON.stringify(p402.data));
  const freeEdit = await call('PUT', `/api/papers/${fp.data._id}`, { token: nt, body: { ...neet, sections: [{ subject: 'Physics', questions: ['00000000-0000-0000-0000-000000000001'] }], silent: true } });
  ok(freeEdit.status === 200, 'plan: the free paper\'s questions can be chosen', String(freeEdit.status));
  ok((await call('PUT', `/api/papers/${fp.data._id}`, { token: nt, body: { ...neet, sections: [{ subject: 'Physics', questions: ['00000000-0000-0000-0000-000000000001'] }, { subject: 'Chemistry', questions: ['00000000-0000-0000-0000-000000000002'] }], silent: true } })).status === 403, 'one subject: Chemistry questions cannot be added to a paper');
  ok((await call('POST', '/api/account/plan/order', { token: nt, body: { subject: 'Chemistry' } })).status === 403, 'one subject: another subject cannot be bought');
  ok((await call('POST', '/api/account/subject', { token: nt, body: { subject: 'Chemistry' } })).status === 409, 'one subject: a teacher cannot change their own subject');
  ok((await call('POST', '/api/account/plan/order', { token: nt, body: { subject: 'English' } })).status === 400, 'buy: an unknown subject is refused');
  const order = await call('POST', '/api/account/plan/order', { token: nt, body: { subject: 'Physics' } });
  ok(order.status === 200 && order.data.amount === 19900 && order.data.subject === 'Physics' && order.data.keyId, 'buy: an order of ₹199 for Physics', JSON.stringify(order.data).slice(0, 160));
  const forged = await call('POST', '/api/account/plan/verify', { token: nt, body: { razorpay_order_id: order.data.orderId, razorpay_payment_id: order.data.fake.paymentId, razorpay_signature: 'f'.repeat(64) } });
  ok(forged.status === 400, 'buy: a wrong payment signature is refused');
  ok((await call('GET', '/api/account/plan', { token: nt })).data.covered.length === 0, 'buy: nothing is added before the payment is confirmed');
  const someoneElse = await call('POST', '/api/account/plan/verify', { token: teacher2, body: { razorpay_order_id: order.data.orderId, razorpay_payment_id: order.data.fake.paymentId, razorpay_signature: order.data.fake.signature } });
  ok(someoneElse.status === 404, 'buy: another teacher cannot claim the payment', String(someoneElse.status));
  const paid = await call('POST', '/api/account/plan/verify', { token: nt, body: { razorpay_order_id: order.data.orderId, razorpay_payment_id: order.data.fake.paymentId, razorpay_signature: order.data.fake.signature } });
  ok(paid.status === 200 && paid.data.subject === 'Physics', 'buy: the confirmed payment adds Physics', JSON.stringify(paid.data));
  // Razorpay's webhook for the same payment must not add a second month
  const event = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: order.data.fake.paymentId, order_id: order.data.orderId } } } });
  const sig = crypto.createHmac('sha256', 'sandbox-webhook-secret').update(event).digest('hex');
  const wh = await fetch(B + '/api/account/razorpay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': sig }, body: event });
  ok(wh.status === 200, 'webhook: a signed notice is accepted', String(wh.status));
  const whBad = await fetch(B + '/api/account/razorpay/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'bad' }, body: event });
  ok(whBad.status === 400, 'webhook: an unsigned notice is refused', String(whBad.status));
  plan = await call('GET', '/api/account/plan', { token: nt });
  const ends = plan.data.subscriptions.find(s => s.subject === 'Physics')?.endsAt;
  const daysLeft = ends ? (Date.parse(ends) - Date.now()) / 86400000 : 0;
  ok(plan.data.covered.join() === 'Physics' && daysLeft > 29 && daysLeft <= 30.01, 'buy: Physics for one month (the webhook did not add another)', JSON.stringify(plan.data.subscriptions));
  const phyPaper = await call('POST', '/api/papers', { token: nt, body: { title: 'Physics test', examType: 'ASSIGNMENT', subject: 'Physics', sections: [{ subject: 'Physics', questions: [] }], questions: [], silent: true } });
  ok(phyPaper.status === 200, 'plan: Physics papers can now be made, as many as needed', String(phyPaper.status));
  ok((await call('POST', '/api/papers', { token: nt, body: { title: 'Chem', subject: 'Chemistry', sections: [{ subject: 'Chemistry', questions: [] }], silent: true } })).status === 403, 'one subject: Chemistry papers are refused');
  ok((await call('POST', '/api/papers', { token: teacher1, body: { title: 'Chem by Physics teacher', subject: 'Chemistry', sections: [{ subject: 'Chemistry', questions: [] }], silent: true } })).status === 403, 'one subject: an admin-created Physics teacher cannot make Chemistry papers');
  // the administrator gives all subjects (all-subject plans and the trial account)
  const accounts = await call('GET', '/api/admin/plans', { token: admin });
  const me = (accounts.data.accounts || []).find(a => a.email === mail);
  ok(accounts.status === 200 && me && me.signedUp && accounts.data.payments.some(p => p.email === mail && p.amount === 199), 'admin: the plans list shows the teacher and the ₹199 payment', JSON.stringify(accounts.data).slice(0, 200));
  ok((await call('GET', '/api/admin/plans', { token: nt })).status === 403, 'admin plans: a teacher is refused');
  ok((await call('POST', '/api/admin/plans/grant', { token: admin, body: { userId: me.id, subject: 'ALL', months: 0 } })).status === 200, 'admin: gives all subjects with no end date');
  ok((await call('GET', '/api/account/plan', { token: nt })).data.allAccessUntil === null, 'admin: "no end date" really has no end date');
  ok((await call('POST', '/api/papers', { token: nt, body: { title: 'Chem', subject: 'Chemistry', sections: [{ subject: 'Chemistry', questions: [] }], silent: true } })).status === 200, 'plan: with all subjects, Chemistry papers can be made');
  ok((await call('POST', '/api/papers', { token: nt, body: mixed })).status === 400, 'one subject: even with all subjects, a paper has one subject');
  ok((await call('POST', '/api/admin/plans/revoke', { token: admin, body: { userId: me.id, subject: 'ALL' } })).status === 200, 'admin: ends all-subject access');
  ok((await call('POST', '/api/papers', { token: nt, body: { title: 'Chem 2', subject: 'Chemistry', sections: [{ subject: 'Chemistry', questions: [] }], silent: true } })).status === 403, 'plan: after that, Chemistry is refused again');
  ok((await call('POST', '/api/admin/plans/grant', { token: admin, body: { userId: me.id, subject: 'Chemistry', months: 1 } })).status === 400, 'admin: cannot give a second subject');
  ok((await call('POST', '/api/admin/plans/subject', { token: admin, body: { userId: me.id, subject: 'Chemistry' } })).status === 200, 'admin: changes the teacher\'s subject');
  plan = await call('GET', '/api/account/plan', { token: nt });
  ok(plan.data.accountSubject === 'Chemistry' && plan.data.covered.join() === 'Chemistry', 'admin: the paid month moved to the new subject', JSON.stringify(plan.data.subscriptions));
  ok((await call('POST', '/api/papers', { token: nt, body: { title: 'Phy now', subject: 'Physics', sections: [{ subject: 'Physics', questions: [] }], silent: true } })).status === 403, 'admin: after the change, Physics is refused');
  ok((await call('POST', '/api/papers', { token: teacher1, body: { title: 'Assigned subject', subject: 'Physics', sections: [{ subject: 'Physics', questions: [] }], silent: true } })).status === 200, 'plan: a teacher the administrator created keeps their assigned subject');
  // forgot password
  const r1 = await call('POST', '/api/account/password/start', { body: { email: mail } });
  ok(r1.status === 200 && /^\d{6}$/.test(r1.data.devCode || ''), 'forgot password: a code is made');
  ok((await call('POST', '/api/account/password/start', { body: { email: 'nobody@example.com' } })).data.devCode === undefined, 'forgot password: an unknown email gets the same answer and no code');
  ok((await call('POST', '/api/account/password/reset', { body: { email: mail, code: r1.data.devCode, password: 'teacher-pass-2' } })).status === 200, 'forgot password: the code sets a new password');
  ok((await call('POST', '/api/auth/login', { body: { email: mail, password: 'teacher-pass-2' } })).status === 200, 'forgot password: the new password signs in');

  // ── rate limit ────────────────────────────────────────────────────────────────
  const burst = async (n, fn) => { const r = await Promise.all(Array.from({ length: n }, fn)); return r.reduce((m, x) => { m[x] = (m[x] || 0) + 1; return m; }, {}); };
  const general = await burst(350, async () => (await fetch(B + '/api/papers/proxy-image?url=x')).status);
  ok(general[429] > 0, 'the general per-address limit applies', JSON.stringify(general));

  // ── login lockout ───────────────────────────────────────────────────────────
  let last;
  for (let i = 0; i < 11; i++) last = await call('POST', '/api/auth/login', { body: { email: 'biology@gmail.com', password: 'wrong' + i } });
  ok(last.status === 429, 'login lockout after repeated failures', String(last.status));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('SCRIPT ERROR', e); process.exit(2); });
