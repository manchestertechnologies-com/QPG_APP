/**
 * Teacher accounts and subject plans.
 *
 *   POST /api/account/signup/start      { name, email, phone }        emails a 6-digit code
 *   POST /api/account/signup/verify     { email, code, password }     creates the teacher account and signs in
 *   POST /api/account/password/start    { email }                     emails a code (always answers the same way)
 *   POST /api/account/password/reset    { email, code, password }
 *   GET  /api/account/plan                                             what the teacher may use, price, free papers
 *   POST /api/account/plan/order        { subject }                    starts a Razorpay payment for one subject-month
 *   POST /api/account/plan/verify       { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 *   POST /api/account/razorpay/webhook  Razorpay's server-to-server notice (raw body, signed)
 */
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const auth = require('../middleware/auth');
const { codeLimiter } = require('../middleware/rateLimiter');
const plans = require('../services/plans');
const mailer = require('../services/mailer');
const { coveredSubjects, planSubject } = require('../services/planRules');

const router = express.Router();
const pool = () => require('../config/postgres');

const ADMIN_EMAIL = 'hello@manchestertechnologies.in';
const COOKIE_NAME = 'auth_token';
const COOKIE_OPTIONS = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 10 * 60 * 60 * 1000,
    path: '/'
};

const cleanEmail = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 200;
const passwordProblem = (p) => (typeof p !== 'string' || p.trim().length < 8 ? 'Use a password of at least 8 characters.' : null);
// Local testing only: the sandbox can read the code from the answer instead of an inbox. Never in production.
const echoCode = () => process.env.NODE_ENV !== 'production' && process.env.OTP_DEV_ECHO === '1';

function signIn(res, user) {
    const payload = { id: String(user.id), role: user.role, subject: user.subject || null };
    const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '10h' });
    res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);
    return { token, user: { id: String(user.id), name: user.name, email: user.email, role: user.role, subject: user.subject || null } };
}

async function sendCodeOrSay(res, email, purpose, name, extra = {}) {
    const made = await plans.newCode(email, purpose, extra);
    if (made.wait) return res.status(429).json({ msg: `Please wait ${made.wait} seconds before asking for another code.`, wait: made.wait });
    let sent = false;
    try { sent = await mailer.sendCode(email, made.code, purpose === 'reset' ? 'reset' : 'signup', name); } catch (e) {
        console.error('[ACCOUNT] code email failed:', e.message);
    }
    if (!sent && !echoCode()) {
        await plans.dropCode(email, purpose).catch(() => {}); // the teacher may try again straight away
        return res.status(503).json({ msg: 'We could not send the email just now. Please try again in a minute, or contact us at hello@manchestertechnologies.in.' });
    }
    return res.json({ msg: `We sent a 6-digit code to ${email}. It works for 10 minutes.`, ...(echoCode() ? { devCode: made.code } : {}) });
}

// ── sign-up ─────────────────────────────────────────────────────────────────

router.post('/signup/start', codeLimiter, async (req, res) => {
    try {
        const email = cleanEmail(req.body && req.body.email);
        const name = String((req.body && req.body.name) || '').trim().slice(0, 120);
        const phone = String((req.body && req.body.phone) || '').replace(/[^\d+]/g, '').slice(0, 15);
        const subject = planSubject(req.body && req.body.subject);
        if (!name) return res.status(400).json({ msg: 'Please enter your name.' });
        if (!emailOk(email)) return res.status(400).json({ msg: 'Please enter a valid email address.' });
        if (phone && phone.replace(/\D/g, '').length < 10) return res.status(400).json({ msg: 'Please enter a valid mobile number.' });
        if (email === ADMIN_EMAIL) return res.status(400).json({ msg: 'This email cannot be used for a teacher account.' });
        if (!subject) return res.status(400).json({ msg: 'Choose your subject: Physics, Chemistry, Mathematics or Biology.' });
        await plans.ensureTables();
        const exists = (await pool().query('SELECT 1 FROM manchester_qpg.users WHERE LOWER(TRIM(email)) = $1', [email])).rowCount > 0;
        if (exists) return res.status(409).json({ msg: 'An account with this email already exists. Please sign in, or use "Forgot password".' });
        return await sendCodeOrSay(res, email, 'signup', name, { name, phone, subject });
    } catch (err) {
        console.error('[ACCOUNT] signup/start:', err.message);
        return res.status(500).json({ msg: 'Something went wrong. Please try again.' });
    }
});

router.post('/signup/verify', codeLimiter, async (req, res) => {
    try {
        const email = cleanEmail(req.body && req.body.email);
        const password = req.body && req.body.password;
        const bad = passwordProblem(password);
        if (!emailOk(email)) return res.status(400).json({ msg: 'Please enter a valid email address.' });
        if (bad) return res.status(400).json({ msg: bad });
        if (!process.env.JWT_SECRET) return res.status(503).json({ msg: 'Sign-up is not set up on the server yet.' });
        const check = await plans.checkCode(email, 'signup', req.body && req.body.code);
        if (!check.ok) return res.status(400).json({ msg: check.msg });
        const hash = await bcrypt.hash(password.trim(), 10);
        const name = String(check.payload.name || email.split('@')[0]).slice(0, 120);
        let row;
        try {
            row = (await pool().query(
                `INSERT INTO manchester_qpg.users (name, email, password, role, phone, subject, email_verified, signed_up)
                 VALUES ($1, $2, $3, 'teacher', $4, $5, true, true) RETURNING id, name, email, role, subject`,
                [name, email, hash, check.payload.phone || null, planSubject(check.payload.subject)])).rows[0];
        } catch (e) {
            if (/duplicate|unique/i.test(e.message)) return res.status(409).json({ msg: 'An account with this email already exists. Please sign in.' });
            throw e;
        }
        return res.json(signIn(res, row));
    } catch (err) {
        console.error('[ACCOUNT] signup/verify:', err.message);
        return res.status(500).json({ msg: 'Something went wrong. Please try again.' });
    }
});

// ── forgot password ─────────────────────────────────────────────────────────

router.post('/password/start', codeLimiter, async (req, res) => {
    try {
        const email = cleanEmail(req.body && req.body.email);
        if (!emailOk(email)) return res.status(400).json({ msg: 'Please enter a valid email address.' });
        await plans.ensureTables();
        const user = (await pool().query("SELECT name FROM manchester_qpg.users WHERE LOWER(TRIM(email)) = $1 AND role = 'teacher'", [email])).rows[0];
        // The same answer whether or not the account exists, so the form cannot be used to find out who has one.
        if (!user) return res.json({ msg: `If ${email} has an account, we sent it a 6-digit code.` });
        return await sendCodeOrSay(res, email, 'reset', user.name);
    } catch (err) {
        console.error('[ACCOUNT] password/start:', err.message);
        return res.status(500).json({ msg: 'Something went wrong. Please try again.' });
    }
});

router.post('/password/reset', codeLimiter, async (req, res) => {
    try {
        const email = cleanEmail(req.body && req.body.email);
        const password = req.body && req.body.password;
        const bad = passwordProblem(password);
        if (bad) return res.status(400).json({ msg: bad });
        const check = await plans.checkCode(email, 'reset', req.body && req.body.code);
        if (!check.ok) return res.status(400).json({ msg: check.msg });
        const hash = await bcrypt.hash(password.trim(), 10);
        await pool().query("UPDATE manchester_qpg.users SET password = $2, email_verified = true WHERE LOWER(TRIM(email)) = $1 AND role = 'teacher'", [email, hash]);
        return res.json({ msg: 'Your password is changed. Please sign in.' });
    } catch (err) {
        console.error('[ACCOUNT] password/reset:', err.message);
        return res.status(500).json({ msg: 'Something went wrong. Please try again.' });
    }
});

// ── plan ────────────────────────────────────────────────────────────────────

router.get('/plan', auth, async (req, res) => {
    try {
        const cfg = plans.settings();
        const base = { subjects: plans.SUBJECTS, priceInr: cfg.priceInr, days: cfg.days, freePapers: cfg.freePapers, paymentsReady: cfg.paymentsReady, keyId: cfg.razorpayKeyId || null };
        if (req.user.role === 'admin') return res.json({ ...base, role: 'admin', unlimited: true, covered: plans.SUBJECTS, subscriptions: [], freePapersLeft: 0 });
        const access = await plans.getAccess(req.user.id);
        if (!access) return res.status(404).json({ msg: 'Account not found.' });
        const covered = coveredSubjects(access);
        return res.json({
            ...base,
            role: req.user.role,
            unlimited: access.allAccess && (!access.allAccessUntil || new Date(access.allAccessUntil) > new Date()),
            allAccessUntil: access.allAccessUntil,
            assignedSubject: access.assignedSubject,
            accountSubject: planSubject(access.accountSubject),
            covered,
            subscriptions: access.subscriptions,
            freePapersUsed: access.freePapersUsed,
            freePapersLeft: Math.max(0, cfg.freePapers - access.freePapersUsed),
        });
    } catch (err) {
        console.error('[ACCOUNT] plan:', err.message);
        return res.status(500).json({ msg: 'Could not read your plan.' });
    }
});

/** A teacher who has no subject yet (accounts made before subjects were asked at sign-up) chooses it once. */
router.post('/subject', auth, async (req, res) => {
    try {
        if (req.user.role !== 'teacher') return res.status(403).json({ msg: 'Only teacher accounts have a subject.' });
        const subject = planSubject(req.body && req.body.subject);
        if (!subject) return res.status(400).json({ msg: 'Choose Physics, Chemistry, Mathematics or Biology.' });
        const r = await pool().query(
            "UPDATE manchester_qpg.users SET subject = $2 WHERE id::text = $1 AND (subject IS NULL OR subject = '') RETURNING id, name, email, role, subject",
            [String(req.user.id), subject]);
        if (!r.rowCount) return res.status(409).json({ msg: 'Your account already has a subject. To change it, contact us.' });
        return res.json(signIn(res, r.rows[0]));
    } catch (err) {
        console.error('[ACCOUNT] subject:', err.message);
        return res.status(500).json({ msg: 'Something went wrong. Please try again.' });
    }
});

router.post('/plan/order', auth, async (req, res) => {
    try {
        if (req.user.role !== 'teacher') return res.status(403).json({ msg: 'Only teacher accounts buy subjects.' });
        const access = await plans.getAccess(req.user.id);
        const own = planSubject(access && access.accountSubject);
        if (!own) return res.status(409).json({ msg: 'Choose your subject first.' });
        const want = planSubject(req.body && req.body.subject);
        if (want && want !== own) return res.status(403).json({ msg: `Your account is for ${own}. One account has one subject.` });
        const order = await plans.createOrder(req.user.id, req.body && req.body.subject);
        const me = (await pool().query('SELECT name, email, phone FROM manchester_qpg.users WHERE id::text = $1', [String(req.user.id)])).rows[0] || {};
        return res.json({ ...order, prefill: { name: me.name || '', email: me.email || '', contact: me.phone || '' } });
    } catch (err) {
        return res.status(err.status || 500).json({ msg: err.status ? err.message : 'The payment could not be started. Please try again.' });
    }
});

router.post('/plan/verify', auth, async (req, res) => {
    try {
        const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
        if (!plans.checkoutSignatureOk(orderId, paymentId, signature)) return res.status(400).json({ msg: 'We could not confirm this payment. If money was taken, contact us with the payment ID.' });
        const done = await plans.markPaid(orderId, paymentId, req.user.id);
        if (!done) return res.status(404).json({ msg: 'This payment is not on your account.' });
        return res.json({ msg: `${done.subject} is active until ${new Date(done.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`, ...done });
    } catch (err) {
        console.error('[ACCOUNT] plan/verify:', err.message);
        return res.status(500).json({ msg: 'We could not confirm this payment yet. If money was taken, it will be added automatically shortly.' });
    }
});

/** Mounted with express.raw() in index.js, before the JSON parser, so the signature is checked on the exact bytes. */
async function razorpayWebhook(req, res) {
    try {
        const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
        if (!plans.webhookSignatureOk(raw, req.header('x-razorpay-signature'))) return res.status(400).json({ msg: 'Bad signature.' });
        const event = JSON.parse(raw.toString('utf8') || '{}');
        if (event.event === 'payment.captured' || event.event === 'order.paid') {
            const p = event.payload && event.payload.payment && event.payload.payment.entity;
            if (p && p.order_id) await plans.markPaid(p.order_id, p.id, null);
        }
        return res.json({ ok: true });
    } catch (err) {
        console.error('[ACCOUNT] razorpay webhook:', err.message);
        return res.status(500).json({ msg: 'error' });
    }
}

module.exports = router;
module.exports.razorpayWebhook = razorpayWebhook;
