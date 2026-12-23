const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const pool = require('../config/postgres');
const auth = require('../middleware/auth');
const checkRole = require('../middleware/role');
const supabaseQuestions = require('../services/supabaseQuestions');
const maintenance = require('../services/maintenance');

// ─────────────────────────────────────────────────────────────────────────────
// @route   GET /api/admin
// @desc    Admin panel status / dashboard stats
// @access  Admin
// ─────────────────────────────────────────────────────────────────────────────
router.get('/', [auth, checkRole(['admin'])], async (req, res) => {
    res.json({ msg: 'Admin portal accessible', role: req.user.role });
});

// ───────────────────────────────────────
// @route   GET/PUT /api/admin/question-repeat
// @desc    When a question may be used again in another paper: { days: 'any' | 30 | 60 | 90 | 120 | 'never' }
router.get('/question-repeat', [auth, checkRole(['admin'])], async (req, res) => {
    res.json(await require('../services/questionRepeat').getRule({ force: true }));
});
router.put('/question-repeat', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        res.json(await require('../services/questionRepeat').setRule(req.body && req.body.days));
    } catch (err) {
        console.error('[QUESTION REPEAT]', err.message);
        res.status(500).json({ msg: 'Could not save the setting. Please try again.' });
    }
});

// @route   GET/PUT /api/admin/maintenance
// @desc    Read / switch maintenance mode ("updates going on" screen for everyone except admins)
// @access  Admin
// ───────────────────────────────────────
router.get('/maintenance', [auth, checkRole(['admin'])], async (req, res) => {
    res.json(await maintenance.getState({ force: true }));
});
router.put('/maintenance', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const { on, message, minutes } = req.body || {};
        if (typeof on !== 'boolean') return res.status(400).json({ msg: 'Send {"on": true|false}.' });
        const state = await maintenance.setState({ on, message, minutes });
        console.log(`[MAINTENANCE] ${on ? 'ON' : 'OFF'} by admin ${req.user.id}${state.until ? ` until ${state.until}` : ''}`);
        res.json(state);
    } catch (err) {
        console.error('Maintenance switch error:', err.message);
        res.status(500).json({ msg: 'Could not change maintenance mode. Nothing was changed.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   POST /api/admin/teachers
// @desc    Create a teacher
// @access  Admin
// ─────────────────────────────────────────────────────────────────────────────
router.post('/teachers', [auth, checkRole(['admin'])], async (req, res) => {
    const { name, email, password, subject } = req.body;

    if (!name || !email || !password) {
        return res.status(400).json({ msg: 'Name, email and password are required.' });
    }
    if (typeof password !== 'string' || password.length < 8) {
        return res.status(400).json({ msg: 'Password must be at least 8 characters.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
        return res.status(400).json({ msg: 'Please enter a valid e-mail address.' });
    }

    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    // Standardize Maths to Mathematics
    let cleanSubject = (subject || '').trim();
    if (cleanSubject.toLowerCase() === 'maths') {
        cleanSubject = 'Mathematics';
    }
    const ALLOWED_SUBJECTS = ['Physics', 'Chemistry', 'Botany', 'Zoology', 'Biology', 'Mathematics', 'Computer Science', 'Kannada', 'English', 'Hindi'];
    if (!ALLOWED_SUBJECTS.some(x => x.toLowerCase() === cleanSubject.toLowerCase())) {
        return res.status(400).json({ msg: 'Please choose a valid academic department.' });
    }
    cleanSubject = ALLOWED_SUBJECTS.find(x => x.toLowerCase() === cleanSubject.toLowerCase());

    try {
        // 1. Check if user already exists in PostgreSQL
        const existingPg = await pool.query('SELECT id FROM manchester_qpg.users WHERE email = $1', [cleanEmail]);
        if (existingPg.rows.length > 0) {
            return res.status(400).json({ msg: 'Teacher already exists with this email.' });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        // 2. Insert into PostgreSQL (Primary Source of Truth)
        const insertRes = await pool.query(`
            INSERT INTO manchester_qpg.users (name, email, password, role, subject)
            VALUES ($1, $2, $3, 'teacher', $4)
            RETURNING id, name, email, role, subject, created_at
        `, [cleanName, cleanEmail, hashedPassword, cleanSubject]);

        const row = insertRes.rows[0];
        const teacherData = {
            _id: row.id.toString(),
            id: row.id,
            name: row.name,
            email: row.email,
            role: row.role,
            subject: row.subject,
            createdAt: row.created_at,
            created_at: row.created_at
        };

        console.log(`[ADMIN] Teacher successfully created: ${cleanName} <${cleanEmail}> [${cleanSubject}]`);
        return res.json(teacherData);

    } catch (err) {
        console.error('[ADMIN] Create teacher error:', err.message);
        return res.status(500).json({ msg: 'Server error creating teacher. Please try again; if it keeps happening, tell the administrator.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   GET /api/admin/teachers
// @desc    Get all teachers
// @access  Admin
// ─────────────────────────────────────────────────────────────────────────────
router.get('/teachers', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const teachersMap = new Map(); // email -> teacher object

        // 1. Fetch from PostgreSQL (Primary)
        try {
            const pgRes = await pool.query(`
                SELECT id, name, email, role, subject, created_at
                FROM manchester_qpg.users
                WHERE role = 'teacher'
                ORDER BY created_at DESC
            `);

            for (const r of pgRes.rows) {
                teachersMap.set(r.email.toLowerCase(), {
                    _id: r.id.toString(),
                    id: r.id,
                    name: r.name,
                    email: r.email,
                    role: r.role,
                    subject: r.subject || '',
                    createdAt: r.created_at,
                    created_at: r.created_at
                });
            }
        } catch (pgErr) {
            console.error('[ADMIN] PostgreSQL teachers fetch error:', pgErr.message);
        }

        const teachersList = Array.from(teachersMap.values());
        console.log(`[ADMIN] Total active faculty found: ${teachersList.length}`);
        return res.json(teachersList);

    } catch (err) {
        console.error('[ADMIN] Error in GET /teachers:', err.message);
        return res.status(500).json({ msg: 'Server error fetching teachers.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   DELETE /api/admin/teachers/:id
// @desc    Delete a teacher
// @access  Admin
// ─────────────────────────────────────────────────────────────────────────────
router.delete('/teachers/:id', [auth, checkRole(['admin'])], async (req, res) => {
    const teacherId = String(req.params.id);

    try {
        // Only faculty accounts can be removed here: an administrator account must never be deleted from this screen.
        const result = await pool.query(
            "DELETE FROM manchester_qpg.users WHERE id::text = $1 AND role = 'teacher' RETURNING email",
            [teacherId]
        );
        if (result.rowCount === 0) {
            return res.status(404).json({ msg: 'Faculty account not found.' });
        }
        console.log(`[ADMIN] Faculty account removed: ${result.rows[0].email}`);
        return res.json({ msg: 'Teacher deleted successfully.' });
    } catch (err) {
        console.error('[ADMIN] Error deleting teacher:', err.message);
        return res.status(500).json({ msg: 'Server error deleting teacher.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   PUT /api/admin/teachers/:id/password
// @desc    Reset/Update teacher password
// @access  Admin
// ─────────────────────────────────────────────────────────────────────────────
router.put('/teachers/:id/password', [auth, checkRole(['admin'])], async (req, res) => {
    const teacherId = String(req.params.id);
    const { newPassword } = req.body || {};

    if (!newPassword || typeof newPassword !== 'string' || newPassword.trim().length < 8) {
        return res.status(400).json({ msg: 'Password must be at least 8 characters.' });
    }

    try {
        const hashedPassword = await bcrypt.hash(newPassword.trim(), 10);
        const result = await pool.query(
            "UPDATE manchester_qpg.users SET password = $1 WHERE id::text = $2 AND role = 'teacher' RETURNING email",
            [hashedPassword, teacherId]
        );
        if (result.rowCount === 0) {
            return res.status(404).json({ msg: 'Faculty account not found.' });
        }
        console.log(`[ADMIN] Password reset for faculty ${result.rows[0].email}`);
        return res.json({ msg: 'Password updated successfully.' });
    } catch (err) {
        console.error('[ADMIN] Error updating password:', err.message);
        return res.status(500).json({ msg: 'Server error updating password.' });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// @route   GET /api/admin/questions-daily-stats
// @desc    Redacted for strict institutional metric privacy
// @access  Admin
// ─────────────────────────────────────────────────────────────────────────────
router.get('/questions-daily-stats', [auth, checkRole(['admin'])], async (req, res) => {
    return res.json({
        totalQuestions: null,
        addedToday: null,
        subjectsToday: {},
        databases: [],
        dailyTimeline: []
    });
});

// ─────────────────────────────────────────────────────────────────────────────
// Plans: teachers' subjects, all-subject access and payments
//   GET  /api/admin/plans                          teachers with their subjects, and paid payments
//   POST /api/admin/plans/grant   { userId, subject, months }   adds months to a subject ("ALL" = all-subject access)
//   POST /api/admin/plans/revoke  { userId, subject }           ends a subject now ("ALL" = ends all-subject access)
//   POST /api/admin/plans/subject { userId, subject }           changes the one subject of a teacher's account
// ─────────────────────────────────────────────────────────────────────────────
const plans = require('../services/plans');
const { planSubject } = require('../services/planRules');

router.get('/plans', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        res.json({ ...(await plans.listAccounts()), settings: plans.settings() });
    } catch (err) {
        console.error('[ADMIN] plans:', err.message);
        res.status(500).json({ msg: 'Could not read the plans.' });
    }
});

router.post('/plans/grant', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const { userId, subject } = req.body || {};
        const raw = Number(req.body && req.body.months);
        const months = Number.isFinite(raw) ? Math.min(Math.max(Math.round(raw), 0), 120) : 1; // 0 = no end date (all subjects only)
        if (!userId) return res.status(400).json({ msg: 'Choose a teacher.' });
        const teacher = (await pool.query("SELECT subject FROM manchester_qpg.users WHERE id::text = $1 AND role = 'teacher'", [String(userId)])).rows[0];
        if (!teacher) return res.status(404).json({ msg: 'Teacher not found.' });
        if (String(subject).toUpperCase() === 'ALL') {
            const until = months > 0 ? new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000).toISOString() : null; // 0 = no end
            await plans.setAllAccess(userId, true, until);
            return res.json({ msg: until ? `All subjects until ${until.slice(0, 10)}.` : 'All subjects, no end date.' });
        }
        if (!planSubject(subject)) return res.status(400).json({ msg: 'Choose Physics, Chemistry, Mathematics, Biology or all subjects.' });
        // one account, one subject: a teacher without a subject gets this one; another subject is refused
        const own = planSubject(teacher.subject);
        if (own && own !== planSubject(subject)) return res.status(400).json({ msg: `This teacher's subject is ${own}. Use "Change subject" first.` });
        if (!own) await pool.query('UPDATE manchester_qpg.users SET subject = $2 WHERE id::text = $1', [String(userId), planSubject(subject)]);
        const ends = await plans.grantSubject(userId, subject, { days: (months || 1) * 30, source: 'admin', createdBy: 'admin' });
        return res.json({ msg: `${planSubject(subject)} until ${ends.toISOString().slice(0, 10)}.` });
    } catch (err) {
        console.error('[ADMIN] plans/grant:', err.message);
        res.status(500).json({ msg: 'Could not give the subject.' });
    }
});

// ── email (sign-up and password codes) ──────────────────────────────────────
//   GET  /api/admin/email/status   checks the SMTP login without sending
//   POST /api/admin/email/test     { to }  sends a test email (default: the administrator's address)
const mailer = require('../services/mailer');

router.get('/email/status', [auth, checkRole(['admin'])], async (req, res) => {
    res.json({ configured: mailer.configured(), ...(await mailer.verify()) });
});

router.post('/email/test', [auth, checkRole(['admin'])], async (req, res) => {
    const to = String((req.body && req.body.to) || 'hello@manchestertechnologies.in').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(400).json({ msg: 'Enter a valid email address.' });
    try {
        await mailer.sendTest(to);
        res.json({ msg: `Test email sent to ${to}. Check the inbox (and spam) in a minute.` });
    } catch (e) {
        console.error('[ADMIN] test email:', e.message);
        const check = await mailer.verify();
        res.status(502).json({ msg: check.ok ? `The email could not be sent: ${e.message}` : check.error });
    }
});

router.post('/plans/subject', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const { userId } = req.body || {};
        const subject = planSubject(req.body && req.body.subject);
        if (!userId || !subject) return res.status(400).json({ msg: 'Choose a teacher and Physics, Chemistry, Mathematics or Biology.' });
        const r = await pool.query("UPDATE manchester_qpg.users SET subject = $2 WHERE id::text = $1 AND role = 'teacher'", [String(userId), subject]);
        if (!r.rowCount) return res.status(404).json({ msg: 'Teacher not found.' });
        // time already paid for moves to the new subject
        await plans.ensureTables();
        await pool.query('UPDATE manchester_qpg.subscriptions SET subject = $2 WHERE user_id::text = $1 AND ends_at > now()', [String(userId), subject]);
        return res.json({ msg: `Subject changed to ${subject}. Time already paid for moves with it.` });
    } catch (err) {
        console.error('[ADMIN] plans/subject:', err.message);
        res.status(500).json({ msg: 'Could not change the subject.' });
    }
});

router.post('/plans/revoke', [auth, checkRole(['admin'])], async (req, res) => {
    try {
        const { userId, subject } = req.body || {};
        if (!userId) return res.status(400).json({ msg: 'Choose a teacher.' });
        if (String(subject).toUpperCase() === 'ALL') await plans.setAllAccess(userId, false);
        else if (planSubject(subject)) await plans.revokeSubject(userId, subject);
        else return res.status(400).json({ msg: 'Choose a subject.' });
        return res.json({ msg: 'Done.' });
    } catch (err) {
        console.error('[ADMIN] plans/revoke:', err.message);
        res.status(500).json({ msg: 'Could not remove the subject.' });
    }
});

module.exports = router;
