const express = require('express');
const router = express.Router();
const storage = require('../services/postgresStorage');
const auth = require('../middleware/auth');
const checkRole = require('../middleware/role');
const { createNotification } = require('./notifications');
const cbt = require('../services/cbtScoring');


const supabaseQuestions = require('../services/supabaseQuestions');


// ─────────────────────────────────────────────────────────────────
// ADMIN: Commission a new Exam Assignment to Faculty
// POST /api/exams/commission
// ─────────────────────────────────────────────────────────────────
router.post('/commission', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const { title, examType, classes, subjectAssignments, instructions, duration_minutes } = req.body;
        if (!title) return res.status(400).json({ msg: 'Exam title is required.' });

        const newExam = await storage.createExam({
            title,
            examType: ['JEE', 'NEET', 'CET'].includes(examType) ? examType : 'CET',
            classes: Array.isArray(classes) ? classes : [classes || '12'],
            subjectAssignments: subjectAssignments || [],
            instructions: instructions || '',
            duration_minutes: duration_minutes || 180,
            status: 'draft',
            createdBy: req.user.id
        });

        // Dispatch notifications to assigned teachers in PostgreSQL
        if (Array.isArray(subjectAssignments)) {
            for (const sa of subjectAssignments) {
                if (sa.teacherId) {
                    try {
                        await createNotification({
                            recipient_role: 'teacher',
                            recipient_id: String(sa.teacherId),
                            sender_id: req.user.id,
                            sender_name: req.user.name || 'Admin Office',
                            type: 'exam_assignment',
                            title: `New Paper Assignment: ${title}`,
                            message: `Admin assigned you to compile ${sa.targetQuestions || 60} ${sa.subject} questions for ${title} (${examType || 'CET'}).`,
                            metadata: {
                                examId: newExam._id,
                                examTitle: title,
                                subject: sa.subject,
                                targetQuestions: sa.targetQuestions || 60,
                                examType: examType || 'CET',
                                classes: classes || ['12']
                            }
                        });
                    } catch (notifErr) {
                        console.error('Teacher notification error:', notifErr.message);
                    }
                }
            }
        }

        res.json({ msg: 'Exam successfully commissioned and dispatched to teachers', exam: newExam });
    } catch (err) {
        console.error('Commission Error:', err);
        res.status(500).json({ msg: 'Server error commissioning exam. Please try again; if it keeps happening, tell the administrator.' });
    }
});

// ─────────────────────────────────────────────────────────────────
// ADMIN: Get all commissioned exams with real-time per-subject status & full question hydration
// GET /api/exams/commissioned
// ─────────────────────────────────────────────────────────────────
router.get('/commissioned', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const exams = await storage.getExams();
        const allPapers = await storage.getPapers();

        const enrichedExams = await Promise.all(exams.map(async (exam) => {
            let allExamQuestions = [];

            if (Array.isArray(exam.subjectAssignments)) {
                for (const sa of exam.subjectAssignments) {
                    let paper = null;
                    if (sa.submittedPaperId) {
                        paper = allPapers.find(p => String(p._id || p.id) === String(sa.submittedPaperId));
                    }
                    if (!paper) {
                        // Only a paper created from this exam's subject block (examId) fills the block - never a title look-alike.
                        paper = allPapers.find(p =>
                            p.examId && String(p.examId) === String(exam._id || exam.id) && !p.isMerged &&
                            (p.subject || '').toLowerCase().includes((sa.subject || '').toLowerCase())
                        );
                    }

                    if (paper && Array.isArray(paper.questions) && paper.questions.length > 0) {
                        let resolvedQuestions = [];
                        if (typeof paper.questions[0] === 'string') {
                            try {
                                resolvedQuestions = await supabaseQuestions.getQuestionsByIds(paper.questions);
                            } catch (e) {
                                resolvedQuestions = paper.questionObjects || [];
                            }
                        } else {
                            resolvedQuestions = paper.questions;
                        }

                        sa.submittedPaperId = { ...paper, questions: resolvedQuestions };
                        sa.questionsCount = resolvedQuestions.length;
                        sa.status = resolvedQuestions.length >= (sa.targetQuestions || 60) ? 'Completed' : 'In Progress';

                        resolvedQuestions.forEach(q => {
                            if (!q.subject) q.subject = sa.subject;
                            allExamQuestions.push(q);
                        });
                    } else if (paper && Array.isArray(paper.questionObjects) && paper.questionObjects.length > 0) {
                        sa.submittedPaperId = paper;
                        sa.questionsCount = paper.questionObjects.length;
                        sa.status = paper.questionObjects.length >= (sa.targetQuestions || 60) ? 'Completed' : 'In Progress';
                        paper.questionObjects.forEach(q => {
                            if (!q.subject) q.subject = sa.subject;
                            allExamQuestions.push(q);
                        });
                    } else {
                        sa.questionsCount = 0;
                    }
                }
            }

            if (Array.isArray(exam.questions) && exam.questions.length > 0) {
                exam.questions.forEach(q => allExamQuestions.push(q));
            }

            exam.allQuestions = allExamQuestions;
            exam.totalQuestionsAdded = allExamQuestions.length;
            return exam;
        }));

        res.json(enrichedExams);
    } catch (err) {
        console.error('Fetch Commissioned Error:', err);
        res.status(500).json({ msg: 'Server error fetching commissioned exams. Please try again; if it keeps happening, tell the administrator.' });
    }
});

// ─────────────────────────────────────────────────────────────────
// ADMIN: Merge 3 or 4 papers into one OnlineExam
// POST /api/exams/merge
// ─────────────────────────────────────────────────────────────────
router.post('/merge', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const { title, examType, paperIds, instructions, start_time, end_time, duration_minutes, allowedStudents } = req.body;

        if (!paperIds || paperIds.length === 0) {
            return res.status(400).json({ msg: `At least 1 paper must be selected to merge.` });
        }

        const allPapers = await storage.getPapers();
        let papers = paperIds.map(id => allPapers.find(p => String(p._id || p.id) === String(id))).filter(Boolean);

        if (papers.length !== paperIds.length) {
            for (const id of paperIds) {
                if (!papers.some(p => String(p._id || p.id) === String(id))) {
                    try {
                        const fetched = await storage.getPaperById(id);
                        if (fetched) papers.push(fetched);
                    } catch (e) {}
                }
            }
            // Subject order is the order the admin selected, not the order the papers happened to be found in.
            const rank = new Map(paperIds.map((id, i) => [String(id), i]));
            papers.sort((a, b) => (rank.get(String(a._id || a.id)) ?? 1e9) - (rank.get(String(b._id || b.id)) ?? 1e9));
        }
        const missingPapers = paperIds.filter(id => !papers.some(p => String(p._id || p.id) === String(id)));

        if (papers.length === 0) {
            return res.status(404).json({ msg: `None of the requested subject papers were found to merge.` });
        }

        // Merge questions from all papers preserving subject sections
        const seen = new Set();
        const mergedQuestions = [];
        const sectionsMap = {};
        let duplicatesSkipped = 0;
        // Marks follow the exam type, the same rule the CBT scoring uses (CET/KCET +1/0, others +4/-1). The merge used
        // to hard-code 4 marks and -1 for every exam, so a merged CET paper printed 4 marks per question while the
        // online exam scored 1.
        const scheme = cbt.markingScheme({ examType: examType || 'CET' });

        for (const paper of papers) {
            let availableQuestions = [...(paper.questionObjects && paper.questionObjects.length > 0 ? paper.questionObjects : (paper.questions || []))];
            if (availableQuestions.length > 0 && typeof availableQuestions[0] === 'string') {
                try {
                    availableQuestions = await supabaseQuestions.getQuestionsByIds(availableQuestions);
                } catch (e) {
                    availableQuestions = paper.questionObjects || [];
                }
            }

            const defSecName = `${paper.subject || 'Subject'} - Section A`;
            if (!sectionsMap[defSecName]) {
                // counts are filled in after duplicates are removed (they used to be taken before, so they were wrong)
                sectionsMap[defSecName] = {
                    sectionName: defSecName,
                    numQuestions: 0,
                    allowedToAnswer: 0,
                    markingRules: { correct: scheme.correct, incorrect: scheme.incorrect, unattempted: scheme.unattempted }
                };
            }

            for (const q of availableQuestions) {
                const qid = String(q._id || q.id || Math.random());
                if (seen.has(qid)) { duplicatesSkipped++; continue; }
                {
                    seen.add(qid);
                    sectionsMap[defSecName].numQuestions++;
                    sectionsMap[defSecName].allowedToAnswer++;
                    mergedQuestions.push({
                        ...q,
                        questionId: qid,
                        _id: qid,
                        subject: q.subject || paper.subject || 'General',
                        chapter: q.chapter || '',
                        concept: q.concept || '',
                        questionText: q.questionText || q.question || '',
                        options: q.options || [],
                        answer: q.answer || '',
                        solution: q.solution || q.explanation || '',
                        imageUrl: q.imageUrl || q.diagramUrl || null,
                        marks: scheme.correct,
                        type: q.type || 'MCQ',
                        sectionName: defSecName,
                        questionTextTranslation: q.questionTextTranslation || '',
                        optionsTranslation: q.optionsTranslation || []
                    });
                }
            }
        }

        const effectiveExamType = examType || 'CET';
        const getDefaultInstructions = (type) => `This is a composite ${type} Examination containing ${papers.length} merged subject sections (${mergedQuestions.length} total questions). Read each question carefully before answering.`;

        // 1. Create Merged Online Exam
        const exam = await storage.createExam({
            title: title || `Merged ${effectiveExamType} Grand Exam`,
            examType: effectiveExamType,
            sourcePapers: paperIds,
            questions: mergedQuestions,
            sections: Object.values(sectionsMap),
            instructions: instructions || getDefaultInstructions(effectiveExamType),
            start_time: start_time || null,
            end_time: end_time || null,
            duration_minutes: duration_minutes || 180,
            status: start_time ? 'scheduled' : 'draft',
            shuffleQuestions: req.body.shuffleQuestions || false,
            examMode: req.body.examMode || 'ONLINE',
            allowedStudents: Array.isArray(allowedStudents) ? allowedStudents : [],
            createdBy: req.user.id
        });

        // 2. Create Merged Question Paper (Printable A4 QP with PQRS & Answer Key support)
        const mergedSubjectTitle = papers.map(p => p.subject).filter(Boolean).join(' • ') || 'Multi-Subject Composite';
        const mergedPaper = await storage.savePaper({
            title: title || `Merged ${effectiveExamType} Grand Assessment`,
            subject: mergedSubjectTitle,
            examType: effectiveExamType,
            classLevel: papers[0]?.classLevel || papers[0]?.class_level || '12',
            // every class that any source paper belongs to (it used to take only the first paper's)
            classes: [...new Set(papers.flatMap(p => (Array.isArray(p.classes) && p.classes.length ? p.classes : [p.classLevel || p.class_level || '12']).map(String)))],
            durationMinutes: duration_minutes || 180,
            duration: `${duration_minutes || 180} Minutes`,
            totalMarks: mergedQuestions.length * scheme.correct,
            questions: mergedQuestions,
            questionObjects: mergedQuestions,
            instructions: instructions || getDefaultInstructions(effectiveExamType),
            status: 'Approved',
            isMerged: true,
            sourcePapers: paperIds,
            examId: exam?._id || exam?.id || null,
            teacherId: req.user.id,
            createdBy: req.user.id
        });

        res.status(201).json({
            msg: 'Exam and Merged Question Paper created successfully!',
            exam,
            paper: mergedPaper,
            // what the merge did not include, so it is never silent
            warnings: [
                ...(missingPapers.length ? [`${missingPapers.length} selected paper(s) were not found and were skipped.`] : []),
                ...(duplicatesSkipped ? [`${duplicatesSkipped} duplicate question(s) appeared in more than one paper and were included once.`] : [])
            ]
        });
    } catch (err) {
        console.error('Merge error:', err.message);
        res.status(500).json({ msg: 'Server Error. Please try again; if it keeps happening, tell the administrator.' });
    }
});

// ─────────────────────────────────────────────────
// ADMIN: Delete ALL commissioned exams (hard delete - nothing is kept in the database)
// DELETE /api/exams/commissioned/all[?deletePapers=1]
//   A "commissioned exam" is an online_exams row that carries subject assignments. Merged online (CBT) exams are NOT touched.
//   With deletePapers=1 the subject papers saved for those exams are deleted as well; without it they stay in Saved Papers.
// ─────────────────────────────────────────────────
router.delete('/commissioned/all', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const exams = (await storage.getExams()).filter(e => Array.isArray(e.subjectAssignments) && e.subjectAssignments.length > 0);
        let papersDeleted = 0;
        if (String(req.query.deletePapers || '') === '1' && exams.length) {
            const examIds = new Set(exams.map(e => String(e._id || e.id)));
            const wanted = new Set();
            exams.forEach(e => (e.subjectAssignments || []).forEach(sa => {
                const ref = sa.submittedPaperId && typeof sa.submittedPaperId === 'object' ? (sa.submittedPaperId._id || sa.submittedPaperId.id) : sa.submittedPaperId;
                if (ref) wanted.add(String(ref));
            }));
            const papers = await storage.getPapers();
            for (const p of papers) {
                const id = String(p._id || p.id);
                if (wanted.has(id) || (p.examId && examIds.has(String(p.examId)))) {
                    await storage.deletePaper(id);
                    papersDeleted += 1;
                }
            }
        }
        for (const e of exams) {
            const id = String(e._id || e.id);
            await storage.deleteExam(id);
        }
        res.json({ msg: `${exams.length} commissioned exam(s) deleted`, deleted: exams.length, papersDeleted });
    } catch (err) {
        console.error('Delete all commissioned error:', err.message);
        res.status(500).json({ msg: 'Server Error. Please try again; if it keeps happening, tell the administrator.' });
    }
});

// ─────────────────────────────────────────────────────────────────
// ADMIN: Delete exam
// DELETE /api/exams/:id
// ─────────────────────────────────────────────────────────────────
router.delete('/:id', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        await storage.deleteExam(req.params.id);
        res.json({ msg: 'Exam deleted successfully' });
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ msg: 'Server Error. Please try again; if it keeps happening, tell the administrator.' });
    }
});

// Seeded shuffle helper for deterministic question order
const seededShuffle = (arr, seed) => {
    let m = arr.length, t, i;
    let seedNum = 0;
    for (let charIdx = 0; charIdx < seed.length; charIdx++) {
        seedNum += seed.charCodeAt(charIdx);
    }
    const random = () => {
        let x = Math.sin(seedNum++) * 10000;
        return x - Math.floor(x);
    };
    const shuffled = [...arr];
    while (m) {
        i = Math.floor(random() * m--);
        t = shuffled[m];
        shuffled[m] = shuffled[i];
        shuffled[i] = t;
    }
    return shuffled;
};

module.exports = router;
