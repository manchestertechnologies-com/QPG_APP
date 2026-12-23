/**
 * Accounts and subject plans, kept in this site's own database (schema manchester_qpg):
 *  - sign-up and password codes (otps),
 *  - subjects a teacher has bought or been given (subscriptions),
 *  - Razorpay payments (payments),
 *  - per-account flags on users: all-subject access, free papers used, email verified.
 * The tables are created on first use, so an existing database needs no manual step.
 */
const crypto = require('crypto');
const pool = () => require('../config/postgres');
const { SUBJECTS, planSubject, extendedEnd } = require('./planRules');

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const settings = () => ({
    priceInr: num(process.env.PLAN_PRICE_INR, 199),
    days: num(process.env.PLAN_DAYS, 30),
    freePapers: process.env.FREE_PAPERS === undefined || process.env.FREE_PAPERS === '' ? 1 : Math.max(0, Number(process.env.FREE_PAPERS) || 0),
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
    paymentsReady: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
});

/** Tables and columns for accounts and plans (idempotent; also run by scripts/init_db.js). */
const PLAN_SCHEMA_SQL = `
        CREATE SCHEMA IF NOT EXISTS manchester_qpg;
        ALTER TABLE manchester_qpg.users ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false;
        ALTER TABLE manchester_qpg.users ADD COLUMN IF NOT EXISTS all_access boolean NOT NULL DEFAULT false;
        ALTER TABLE manchester_qpg.users ADD COLUMN IF NOT EXISTS all_access_until timestamptz;
        ALTER TABLE manchester_qpg.users ADD COLUMN IF NOT EXISTS free_papers_used integer NOT NULL DEFAULT 0;
        ALTER TABLE manchester_qpg.users ADD COLUMN IF NOT EXISTS signed_up boolean NOT NULL DEFAULT false;
        CREATE TABLE IF NOT EXISTS manchester_qpg.otps (
            id serial PRIMARY KEY,
            email text NOT NULL,
            purpose text NOT NULL,
            code_hash text NOT NULL,
            payload jsonb NOT NULL DEFAULT '{}'::jsonb,
            attempts integer NOT NULL DEFAULT 0,
            expires_at timestamptz NOT NULL,
            used_at timestamptz,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_otps_email ON manchester_qpg.otps (email, purpose);
        CREATE TABLE IF NOT EXISTS manchester_qpg.payments (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES manchester_qpg.users(id) ON DELETE CASCADE,
            subject text NOT NULL,
            amount_paise integer NOT NULL,
            currency text NOT NULL DEFAULT 'INR',
            razorpay_order_id text UNIQUE NOT NULL,
            razorpay_payment_id text UNIQUE,
            status text NOT NULL DEFAULT 'created',
            created_at timestamptz NOT NULL DEFAULT now(),
            paid_at timestamptz
        );
        CREATE TABLE IF NOT EXISTS manchester_qpg.subscriptions (
            id serial PRIMARY KEY,
            user_id integer NOT NULL REFERENCES manchester_qpg.users(id) ON DELETE CASCADE,
            subject text NOT NULL,
            starts_at timestamptz NOT NULL DEFAULT now(),
            ends_at timestamptz NOT NULL,
            source text NOT NULL DEFAULT 'razorpay',
            payment_id integer REFERENCES manchester_qpg.payments(id) ON DELETE SET NULL,
            created_by text,
            created_at timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON manchester_qpg.subscriptions (user_id);
    `;

let ready = false;
async function ensureTables() {
    if (ready) return;
    await pool().query(PLAN_SCHEMA_SQL);
    ready = true;
}

// ── access ──────────────────────────────────────────────────────────────────

/** What an account may use: { allAccess, allAccessUntil, assignedSubject, subscriptions, freePapersUsed }. */
async function getAccess(userId) {
    await ensureTables();
    const u = (await pool().query(
        'SELECT id, subject, all_access, all_access_until, free_papers_used, signed_up FROM manchester_qpg.users WHERE id::text = $1', [String(userId)])).rows[0];
    if (!u) return null;
    const subs = (await pool().query(
        `SELECT subject, max(ends_at) AS ends_at FROM manchester_qpg.subscriptions WHERE user_id = $1 GROUP BY subject`, [u.id])).rows;
    return {
        allAccess: Boolean(u.all_access),
        allAccessUntil: u.all_access_until,
        accountSubject: u.subject || null, // the one subject this account works in
        assignedSubject: u.signed_up ? null : (u.subject || null), // admin-created teachers use their subject without paying
        subscriptions: subs.map(s => ({ subject: s.subject, endsAt: s.ends_at })),
        freePapersUsed: Number(u.free_papers_used) || 0,
    };
}

/** Uses one free paper. False when none is left (checked in the same statement, so two tabs cannot both use the last). */
async function useFreePaper(userId) {
    await ensureTables();
    const r = await pool().query(
        'UPDATE manchester_qpg.users SET free_papers_used = free_papers_used + 1 WHERE id::text = $1 AND free_papers_used < $2 RETURNING free_papers_used',
        [String(userId), settings().freePapers]);
    return r.rowCount > 0;
}

/** Adds days to a subject (a purchase, or an administrator's grant). */
async function grantSubject(userId, subject, { days, source, paymentId = null, createdBy = null }) {
    await ensureTables();
    const s = planSubject(subject);
    if (!s) throw new Error('Unknown subject.');
    const cur = (await pool().query('SELECT max(ends_at) AS e FROM manchester_qpg.subscriptions WHERE user_id = $1 AND subject = $2', [Number(userId), s])).rows[0];
    const ends = extendedEnd(cur && cur.e, days);
    await pool().query(
        'INSERT INTO manchester_qpg.subscriptions (user_id, subject, ends_at, source, payment_id, created_by) VALUES ($1, $2, $3, $4, $5, $6)',
        [Number(userId), s, ends.toISOString(), source, paymentId, createdBy]);
    return ends;
}

/** Ends a subject now (administrator). */
async function revokeSubject(userId, subject) {
    await ensureTables();
    await pool().query('UPDATE manchester_qpg.subscriptions SET ends_at = now() WHERE user_id = $1 AND subject = $2 AND ends_at > now()', [Number(userId), planSubject(subject)]);
}

/** All-subject access on or off; until = null means no end date. */
async function setAllAccess(userId, on, until = null) {
    await ensureTables();
    await pool().query('UPDATE manchester_qpg.users SET all_access = $2, all_access_until = $3 WHERE id::text = $1', [String(userId), Boolean(on), on ? until : null]);
}

/** Teachers with their access and payments, for the administrator's Plans screen. */
async function listAccounts() {
    await ensureTables();
    const users = (await pool().query(`
        SELECT id, name, email, phone, subject, all_access, all_access_until, free_papers_used, signed_up, created_at
        FROM manchester_qpg.users WHERE role = 'teacher' ORDER BY created_at DESC`)).rows;
    const subs = (await pool().query('SELECT user_id, subject, max(ends_at) AS ends_at FROM manchester_qpg.subscriptions GROUP BY user_id, subject')).rows;
    const pays = (await pool().query(`
        SELECT p.id, p.user_id, u.name, u.email, p.subject, p.amount_paise, p.status, p.razorpay_payment_id, p.created_at, p.paid_at
        FROM manchester_qpg.payments p JOIN manchester_qpg.users u ON u.id = p.user_id
        WHERE p.status = 'paid' ORDER BY p.paid_at DESC LIMIT 200`)).rows;
    return {
        accounts: users.map(u => ({
            id: String(u.id), name: u.name, email: u.email, phone: u.phone, accountSubject: u.subject || null, assignedSubject: u.signed_up ? null : (u.subject || null),
            allAccess: u.all_access, allAccessUntil: u.all_access_until, freePapersUsed: u.free_papers_used,
            signedUp: u.signed_up, createdAt: u.created_at,
            subscriptions: subs.filter(s => s.user_id === u.id).map(s => ({ subject: s.subject, endsAt: s.ends_at })),
        })),
        payments: pays.map(p => ({ ...p, id: String(p.id), user_id: String(p.user_id), amount: p.amount_paise / 100 })),
    };
}

// ── codes (sign-up and password reset) ──────────────────────────────────────

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const hashCode = (email, code) => crypto.createHmac('sha256', String(process.env.JWT_SECRET || 'codes')).update(`${email}:${code}`).digest('hex');

/** Makes a 6-digit code. Returns { code } or { wait: seconds } when one was sent less than a minute ago. */
async function newCode(email, purpose, payload = {}) {
    await ensureTables();
    const last = (await pool().query(
        'SELECT created_at FROM manchester_qpg.otps WHERE email = $1 AND purpose = $2 ORDER BY created_at DESC LIMIT 1', [email, purpose])).rows[0];
    if (last) {
        const ago = (Date.now() - new Date(last.created_at).getTime()) / 1000;
        if (ago < RESEND_SECONDS) return { wait: Math.ceil(RESEND_SECONDS - ago) };
    }
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await pool().query('UPDATE manchester_qpg.otps SET used_at = now() WHERE email = $1 AND purpose = $2 AND used_at IS NULL', [email, purpose]);
    await pool().query(
        `INSERT INTO manchester_qpg.otps (email, purpose, code_hash, payload, expires_at) VALUES ($1, $2, $3, $4, now() + interval '${CODE_MINUTES} minutes')`,
        [email, purpose, hashCode(email, code), JSON.stringify(payload)]);
    return { code };
}

/** Checks a code. Returns { ok: true, payload } or { ok: false, msg }. A code works once; five wrong tries end it. */
async function checkCode(email, purpose, code) {
    await ensureTables();
    const row = (await pool().query(
        'SELECT id, code_hash, payload, attempts, expires_at FROM manchester_qpg.otps WHERE email = $1 AND purpose = $2 AND used_at IS NULL ORDER BY created_at DESC LIMIT 1',
        [email, purpose])).rows[0];
    if (!row || new Date(row.expires_at).getTime() < Date.now()) return { ok: false, msg: 'The code has expired. Ask for a new one.' };
    if (row.attempts >= MAX_ATTEMPTS) return { ok: false, msg: 'Too many wrong codes. Ask for a new one.' };
    const a = Buffer.from(hashCode(email, String(code || '').trim()));
    const b = Buffer.from(row.code_hash);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        await pool().query('UPDATE manchester_qpg.otps SET attempts = attempts + 1 WHERE id = $1', [row.id]);
        return { ok: false, msg: 'That code is not right.' };
    }
    await pool().query('UPDATE manchester_qpg.otps SET used_at = now() WHERE id = $1', [row.id]);
    return { ok: true, payload: row.payload || {} };
}

// ── Razorpay ────────────────────────────────────────────────────────────────

/** Sandbox only (never in production): orders are made locally instead of at Razorpay. */
const fakePayments = () => process.env.NODE_ENV !== 'production' && process.env.RAZORPAY_FAKE === '1';

const rzpAuth = () => 'Basic ' + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');

/** Creates a Razorpay order for one subject-month and records it. */
async function createOrder(userId, subject) {
    await ensureTables();
    const s = planSubject(subject);
    if (!s) throw Object.assign(new Error('Choose Physics, Chemistry, Mathematics or Biology.'), { status: 400 });
    const cfg = settings();
    if (!cfg.paymentsReady) throw Object.assign(new Error('Online payment is not set up yet. Please contact us.'), { status: 503 });
    const amount = Math.round(cfg.priceInr * 100);
    if (fakePayments()) {
        // Local sandbox only: no call to Razorpay. The answer carries a correct signature so the screens can finish a "payment".
        const orderId = `order_fake_${crypto.randomBytes(6).toString('hex')}`;
        const paymentId = `pay_fake_${crypto.randomBytes(6).toString('hex')}`;
        await pool().query('INSERT INTO manchester_qpg.payments (user_id, subject, amount_paise, razorpay_order_id) VALUES ($1, $2, $3, $4)', [Number(userId), s, amount, orderId]);
        const signature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
        return { orderId, amount, currency: 'INR', keyId: cfg.razorpayKeyId, subject: s, fake: { paymentId, signature } };
    }
    const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: rzpAuth(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount, currency: 'INR', receipt: `u${userId}-${Date.now()}`, notes: { userId: String(userId), subject: s } }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.id) {
        console.error('[PLANS] Razorpay order failed:', res.status, data && data.error && data.error.description);
        throw Object.assign(new Error('The payment could not be started. Please try again.'), { status: 502 });
    }
    await pool().query(
        'INSERT INTO manchester_qpg.payments (user_id, subject, amount_paise, razorpay_order_id) VALUES ($1, $2, $3, $4)',
        [Number(userId), s, amount, data.id]);
    return { orderId: data.id, amount, currency: 'INR', keyId: cfg.razorpayKeyId, subject: s };
}

/** Razorpay's checkout signature: HMAC-SHA256 of "order_id|payment_id" with the key secret. */
function checkoutSignatureOk(orderId, paymentId, signature) {
    if (!process.env.RAZORPAY_KEY_SECRET || !orderId || !paymentId || !signature) return false;
    const want = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest('hex');
    const a = Buffer.from(want); const b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Webhook signature: HMAC-SHA256 of the raw body with the webhook secret. */
function webhookSignatureOk(rawBody, signature) {
    if (!process.env.RAZORPAY_WEBHOOK_SECRET || !rawBody || !signature) return false;
    const want = crypto.createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest('hex');
    const a = Buffer.from(want); const b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Marks an order paid and adds the month, once: the browser's confirmation and Razorpay's webhook may both arrive.
 * userId, when given, must own the order. Returns { subject, endsAt } or null when the order is unknown.
 */
async function markPaid(orderId, paymentId, userId = null) {
    await ensureTables();
    const client = await pool().connect();
    try {
        await client.query('BEGIN');
        const p = (await client.query('SELECT * FROM manchester_qpg.payments WHERE razorpay_order_id = $1 FOR UPDATE', [orderId])).rows[0];
        if (!p || (userId !== null && String(p.user_id) !== String(userId))) { await client.query('ROLLBACK'); return null; }
        if (p.status !== 'paid') {
            await client.query("UPDATE manchester_qpg.payments SET status = 'paid', razorpay_payment_id = $2, paid_at = now() WHERE id = $1", [p.id, paymentId]);
            const cur = (await client.query('SELECT max(ends_at) AS e FROM manchester_qpg.subscriptions WHERE user_id = $1 AND subject = $2', [p.user_id, p.subject])).rows[0];
            const ends = extendedEnd(cur && cur.e, settings().days);
            await client.query(
                "INSERT INTO manchester_qpg.subscriptions (user_id, subject, ends_at, source, payment_id) VALUES ($1, $2, $3, 'razorpay', $4)",
                [p.user_id, p.subject, ends.toISOString(), p.id]);
        }
        await client.query('COMMIT');
        // (the same connection: a second one from the pool could wait forever when the pool has a single connection)
        const e = (await client.query('SELECT max(ends_at) AS e FROM manchester_qpg.subscriptions WHERE user_id = $1 AND subject = $2', [p.user_id, p.subject])).rows[0];
        return { subject: p.subject, endsAt: e && e.e };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

/** Removes the newest unused code (its email could not be sent), so the teacher can ask again at once. */
async function dropCode(email, purpose) {
    await ensureTables();
    await pool().query(
        `DELETE FROM manchester_qpg.otps WHERE id = (SELECT id FROM manchester_qpg.otps WHERE email = $1 AND purpose = $2 AND used_at IS NULL ORDER BY created_at DESC LIMIT 1)`,
        [email, purpose]);
}

module.exports = {
    dropCode,
    PLAN_SCHEMA_SQL, SUBJECTS, settings, ensureTables, getAccess, useFreePaper, grantSubject, revokeSubject, setAllAccess, listAccounts,
    newCode, checkCode, createOrder, checkoutSignatureOk, webhookSignatureOk, markPaid,
};
