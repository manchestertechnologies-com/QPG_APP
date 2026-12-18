const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const checkRole = require('../middleware/role');
const supabaseQuestions = require('../services/supabaseQuestions');
const { sameSubjectArea } = require('../services/accessRules');


// @route   GET /api/questions
// @desc    Get questions filtered by subject, chapter, type, class from Supabase
// @access  Teacher / Admin
router.get('/', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    try {
        const { classes, chapter, concept, type, subject, search, level, usage, source, examType, exam } = req.query;
        let filters = {};
        if (examType) filters.examType = examType;
        if (exam) filters.exam = exam;

        // Subject-level access control — teachers can access their own subject or mixed subjects for paper generation
        if (req.user.role === 'teacher') {
            if (subject && subject !== 'all') {
                filters.subject = subject;
            } else {
                filters.subject = req.user.subject;
            }
        } else if (subject) {
            filters.subject = subject;
        }

        const classParam = req.query.class || classes;
        if (classParam && classParam !== 'Both' && classParam !== 'all') {
            filters.classes = classParam;
        }
        if (chapter) filters.chapter = chapter;
        if (concept) filters.concept = concept;
        if (type) filters.type = type;
        if (search) filters.search = search;
        if (level) filters.level = level;
        if (usage) filters.usage = usage;
        if (source) filters.source = source;
        if (req.query.excludeIds) filters.excludeIds = req.query.excludeIds;

        // Pagination
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.max(1, Math.min(20000, parseInt(req.query.limit) || (req.query.paginated === 'true' ? 50 : 100)));

        const result = await supabaseQuestions.getQuestions(filters, page, limit);

        // Questions that cannot print correctly (broken maths, identical options, a key that matches nothing ...) are not offered
        // for papers. Only the Question Bank's "needs fixing" screens ask for them (includeProblems=true) so they can be corrected.
        if (req.query.includeProblems !== 'true' && Array.isArray(result.questions)) {
            result.questions = result.questions.filter(q => !q.keyProblem);
        }

        res.setHeader('X-Total-Count', result.pagination.total);
        res.setHeader('X-Total-Pages', result.pagination.pages);

        if (req.query.paginated === 'true') {
            return res.json(result);
        }

        // Return array by default for backward compatibility with frontend components expecting res.data array
        return res.json(result.questions);
    } catch (err) {
        console.error('[QUESTIONS GET] error:', err.message);
        res.status(500).json({ msg: 'Server error fetching questions from Supabase.' });
    }
});

// @route   POST /api/questions/chapter-distribution
// @desc    Auto-assemble questions adhering strictly to per-chapter quotas & difficulty distribution
// @access  Teacher / Admin
router.post('/chapter-distribution', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    try {
        const { classes, chapterQuotas, typeAllocations, difficultyDistribution, sources, concepts, subject: reqSub, examType, exam, excludeIds, seed } = req.body;
        const subject = reqSub || (req.user.role === 'teacher' ? req.user.subject : '');

        if (!subject) {
            return res.status(400).json({ msg: 'subject is required.' });
        }
        if (!chapterQuotas || typeof chapterQuotas !== 'object' || Array.isArray(chapterQuotas)) {
            return res.status(400).json({ msg: 'chapterQuotas object is required.' });
        }
        const validQuotas = {};
        for (const [chapter, qty] of Object.entries(chapterQuotas)) {
            const n = parseInt(qty, 10);
            if (chapter && Number.isFinite(n) && n > 0) validQuotas[chapter] = Math.min(n, 500);
        }
        if (Object.keys(validQuotas).length === 0) {
            return res.status(400).json({ msg: 'Select at least one chapter and request at least one question from it.' });
        }

        const result = await supabaseQuestions.getQuestionsWithChapterQuotas({
            subject,
            classes: classes || req.body.class || 'Both',
            chapterQuotas: validQuotas,
            typeAllocations: typeAllocations && typeof typeAllocations === 'object' ? typeAllocations : null,
            difficultyDistribution: difficultyDistribution && typeof difficultyDistribution === 'object' ? difficultyDistribution : null,
            sources: Array.isArray(sources) && sources.length > 0 ? sources : ['subject', 'qbp_control'],
            concepts: Array.isArray(concepts) ? concepts : [],
            examType: examType || exam || 'CET',
            excludeIds: Array.isArray(excludeIds) ? excludeIds : [],
            seed
        });

        res.json(result);
    } catch (err) {
        console.error('[QUESTIONS CHAPTER-DISTRIBUTION] error:', err.message);
        res.status(500).json({ msg: 'Server error generating chapter-distributed questions.' });
    }
});

// @route   GET /api/questions/repeat-rule
// @desc    When a question may be used again in another paper (set by the admin on the System page)
// @access  Teacher / Admin
router.get('/repeat-rule', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    res.json(await require('../services/questionRepeat').getRule());
});

// @route   POST /api/questions/by-ids
// @desc    The questions with these ids (the simple paper flow loads a paper's questions with this, and only the ones the
//          screen does not have yet). Unknown ids are left out.
// @access  Teacher / Admin
router.post('/by-ids', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    try {
        const ids = [...new Set((Array.isArray(req.body && req.body.ids) ? req.body.ids : []).map(String).filter(Boolean))].slice(0, 1000);
        if (!ids.length) return res.json({ questions: [] });
        const questions = await supabaseQuestions.getQuestionsByIds(ids);
        res.json({ questions: questions || [] });
    } catch (err) {
        console.error('[QUESTIONS BY-IDS] error:', err.message);
        res.status(500).json({ msg: 'Could not load the questions. Please try again.' });
    }
});

// @route   POST /api/questions/auto-pick
// @desc    Simple paper flow: fill one subject with `count` fresh questions from the chosen chapters / concepts.
//          Never repeats a question already in the paper (by id or by text), prefers questions used in fewer earlier
//          papers, spreads over the chapters, and puts `numericalCount` numerical questions last (JEE).
// @access  Teacher / Admin
router.post('/auto-pick', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    try {
        const { pickQuestions } = require('../services/autoPick');
        const b = req.body || {};
        const subject = String(b.subject || '').trim();
        if (!subject) return res.status(400).json({ msg: 'subject is required.' });
        const count = Math.min(200, Math.max(0, parseInt(b.count, 10) || 0));
        const numericalCount = Math.min(count, Math.max(0, parseInt(b.numericalCount, 10) || 0));
        if (count === 0) return res.json({ questions: [], requested: 0, delivered: 0, shortNumerical: 0, shortOther: 0 });

        const chapters = (Array.isArray(b.chapters) ? b.chapters : []).map(String).filter(Boolean).slice(0, 80);
        const concepts = (Array.isArray(b.concepts) ? b.concepts : []).map(String).filter(Boolean).slice(0, 200);
        const excludeIds = (Array.isArray(b.excludeIds) ? b.excludeIds : []).map(String).filter(Boolean).slice(0, 2000);
        const excludeKeys = (Array.isArray(b.excludeKeys) ? b.excludeKeys : []).map(String).filter(Boolean).slice(0, 2000);
        const klass = ['11', '12'].includes(String(b.classLevel)) ? String(b.classLevel) : null;
        const examType = String(b.examType || '').toUpperCase();
        const levels = (Array.isArray(b.levels) ? b.levels : []).map(l => String(l).toLowerCase()).filter(l => ['easy', 'medium', 'hard'].includes(l));

        // chapterConcepts {chapter: [concepts]}: the concepts ticked in each chapter; a chosen chapter with none ticked gives
        // questions of the whole chapter. Without it, `concepts` applies to every chapter (older screens).
        const chapterConcepts = {};
        if (b.chapterConcepts && typeof b.chapterConcepts === 'object') {
            for (const [ch, list] of Object.entries(b.chapterConcepts).slice(0, 80)) {
                const names = (Array.isArray(list) ? list : []).map(String).filter(Boolean).slice(0, 200);
                if (names.length) chapterConcepts[String(ch)] = names;
            }
        }
        const byChapter = Object.keys(chapterConcepts).length > 0;
        const base = { subject, classes: klass, strictClass: Boolean(klass), randomOrder: true, excludeIds };
        if (concepts.length && !byChapter) base.concept = concepts;
        if (levels.length) base.level = levels;
        const examTag = examType === 'JEE' || examType === 'NEET' ? examType : 'ANY';

        // One random sample per chapter, so a small chapter is not crowded out by a big one.
        const chapterList = chapters.length ? chapters : [null];
        const perChapter = Math.min(400, Math.max(40, Math.ceil(count / chapterList.length) * 10));
        const failed = [];
        const fetchSet = async (extra, size) => {
            const all = [];
            for (let i = 0; i < chapterList.length; i += 4) {
                const part = await Promise.all(chapterList.slice(i, i + 4).map(async ch => {
                    const filters = { ...base, ...extra };
                    if (ch) filters.chapter = [ch];
                    if (ch && chapterConcepts[ch]) filters.concept = chapterConcepts[ch];
                    const r = await supabaseQuestions.getQuestions(filters, 1, size);
                    if (r.dbError && ch) failed.push(ch);
                    return r.questions || [];
                }));
                part.forEach(list => all.push(...list));
            }
            return all;
        };

        // Types and difficulty levels asked for by number.
        const { TYPES, LEVELS } = require('../services/autoPick');
        const TYPE_FILTER = { MCQ: 'mcq', STATEMENT_BASED: 'statement', ASSERTION_REASON: 'assertion', MATCH_FOLLOWING: 'match', DIAGRAM_BASED: 'diagram' };
        const typeCounts = {};
        const levelCounts = {};
        const tc = b.typeCounts && typeof b.typeCounts === 'object' ? b.typeCounts : {};
        const lc = b.levelCounts && typeof b.levelCounts === 'object' ? b.levelCounts : {};
        for (const t of TYPES) { const n = Math.max(0, parseInt(tc[t], 10) || 0); if (n) typeCounts[t] = Math.min(count, n); }
        for (const l of LEVELS) { const n = Math.max(0, parseInt(lc[l], 10) || 0); if (n) levelCounts[l] = Math.min(count, n); }

        // Every sample is fetched at the same time: the general one, the numericals, and one per rare type / level asked for
        // (normal MCQs and medium questions are most of the bank, so the general sample already has plenty of them).
        const extraSize = (n) => Math.min(200, Math.max(30, Math.ceil(n / chapterList.length) * 10));
        const jobs = [fetchSet({ examType: examTag }, perChapter)];
        if (numericalCount > 0) jobs.push(fetchSet({ examType: 'ANY', type: 'numerical' }, Math.min(200, Math.max(30, numericalCount * 10))));
        for (const [t, n] of Object.entries(typeCounts)) if (t !== 'MCQ') jobs.push(fetchSet({ examType: 'ANY', type: TYPE_FILTER[t] }, extraSize(n)));
        for (const [l, n] of Object.entries(levelCounts)) if (l !== 'medium') jobs.push(fetchSet({ examType: 'ANY', level: [l] }, extraSize(n)));
        let candidates = (await Promise.all(jobs)).flat();
        // Not enough questions carry this exam's tag: widen to the whole JEE + NEET bank (preferred ones stay first).
        if (examTag !== 'ANY' && candidates.filter(q => !q.keyProblem).length < count * 2) {
            candidates = candidates.concat(await fetchSet({ examType: 'ANY' }, perChapter));
        }
        // a chapter filter on the database can widen for unknown biology chapter names; keep only the chosen chapters
        if (chapters.length) {
            const { canonicalizeChapter } = require('../config/subjectDatabases');
            const wanted = new Set(chapters.map(c => canonicalizeChapter(c).toLowerCase()));
            candidates = candidates.filter(q => wanted.has(String(q.chapter || '').toLowerCase()));
        }
        // only the exact concepts ticked (in the chapters where some were ticked)
        const conceptOk = (() => {
            const low = (x) => String(x || '').trim().toLowerCase();
            if (byChapter) {
                const { canonicalizeChapter } = require('../config/subjectDatabases');
                const map = new Map(Object.entries(chapterConcepts).map(([ch, list]) => [low(canonicalizeChapter(ch)), new Set(list.map(low))]));
                return (q) => { const set = map.get(low(q.chapter)); return !set || set.has(low(q.concept)); };
            }
            if (concepts.length) { const set = new Set(concepts.map(low)); return (q) => set.has(low(q.concept)); }
            return null;
        })();
        if (conceptOk) candidates = candidates.filter(conceptOk);

        // the college's repeat rule: questions used in another paper too recently (or ever, for "never") are left out
        const repeat = require('../services/questionRepeat');
        const rule = await repeat.getRule();
        const blocked = await repeat.blockedIds([...new Set(candidates.map(q => String(q._id || q.id)))], { paperId: b.paperId || null, rule });
        const beforeRule = candidates.length;
        if (blocked.size) candidates = candidates.filter(q => !blocked.has(String(q._id || q.id)));
        const leftOutByRule = beforeRule - candidates.length;

        const { canonicalizeChapter: canon } = require('../config/subjectDatabases');
        const result = pickQuestions({ candidates, count, numericalCount, chapters: chapters.map(c => canon(c)), excludeIds, excludeKeys, typeCounts, levelCounts });
        if (failed.length) result.warning = `Could not reach the question database for: ${[...new Set(failed)].join(', ')}. Please try again.`;
        result.repeatRule = rule.days;
        result.leftOutByRule = leftOutByRule;
        res.json(result);
    } catch (err) {
        console.error('[QUESTIONS AUTO-PICK] error:', err.message);
        res.status(500).json({ msg: 'Could not pick questions right now. Please try again.' });
    }
});

// @route   GET /api/questions/meta
// @desc    Get metadata (total count, distinct chapters, distinct topics) for subject & class
// @access  Teacher / Admin
router.get('/meta', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    try {
        const subject = req.query.subject || (req.user.role === 'teacher' ? req.user.subject : '');
        const klass = req.query.class || req.query.classes || null;
        const meta = await supabaseQuestions.getSubjectMetadata(subject, klass);
        // Metric privacy: omit overall question count
        const sanitized = {
            chapters: meta.chapters || [],
            concepts: meta.concepts || []
        };
        res.json(sanitized);
    } catch (err) {
        console.error('[QUESTIONS META] error:', err.message);
        res.status(500).json({ msg: 'Server error fetching metadata.' });
    }
});
// @route   GET /api/questions/daily-stats
// @desc    Redacted for strict institutional metric privacy
// @access  Teacher / Admin
router.get('/daily-stats', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    res.json({
        totalQuestions: null,
        addedToday: null,
        subjectsToday: {},
        databases: [],
        dailyTimeline: []
    });
});

// @route   GET /api/questions/:id
// @desc    Get a single question by ID from the question bank
// @access  Teacher / Admin
router.get('/:id', [auth, checkRole(['admin', 'teacher'])], async (req, res) => {
    try {
        const question = await supabaseQuestions.getQuestionById(req.params.id);
        if (!question) return res.status(404).json({ msg: 'Question not found.' });

        if (req.user.role !== 'admin' && !sameSubjectArea(question.subject, req.user.subject)) {
            return res.status(403).json({ msg: 'Access denied: this question belongs to a different subject.' });
        }

        res.json(question);
    } catch (err) {
        console.error(err.message);
        res.status(500).json({ msg: 'Server error fetching question.' });
    }
});

module.exports = router;
