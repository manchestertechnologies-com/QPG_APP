/**
 * Creates (or refreshes) the trial teacher account: all subjects, unlimited papers, no end date.
 * Email and password come from TRIAL_EMAIL and TRIAL_PASSWORD in backend/.env (or the file named by ENV_FILE).
 *
 *   node scripts/create_trial_account.js
 */
const path = require('path');
require('dotenv').config({ path: process.env.ENV_FILE || path.resolve(__dirname, '../.env'), quiet: true });
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { buildSsl } = require('../config/dbSsl');
const { PLAN_SCHEMA_SQL } = require('../services/plans');

(async () => {
    const email = String(process.env.TRIAL_EMAIL || '').trim().toLowerCase();
    const password = String(process.env.TRIAL_PASSWORD || '');
    if (!email || password.length < 6) throw new Error('Set TRIAL_EMAIL and TRIAL_PASSWORD (6+ characters) in backend/.env first.');
    const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
    if (!url) throw new Error('Set DATABASE_URL in backend/.env first.');
    const pool = new Pool({ connectionString: url, ssl: buildSsl(), max: 1 });
    try {
        await pool.query(PLAN_SCHEMA_SQL);
        const hash = await bcrypt.hash(password, 10);
        const r = await pool.query(`
            INSERT INTO manchester_qpg.users (name, email, password, role, email_verified, all_access, all_access_until)
            VALUES ('Trial account', $1, $2, 'teacher', true, true, NULL)
            ON CONFLICT (email) DO UPDATE SET password = EXCLUDED.password, role = 'teacher', all_access = true, all_access_until = NULL, email_verified = true
            RETURNING id, (xmax = 0) AS created`, [email, hash]);
        console.log(`${r.rows[0].created ? 'Created' : 'Updated'} the trial account ${email}: all subjects, unlimited papers, no end date.`);
    } finally {
        await pool.end();
    }
})().catch(e => { console.error('Trial account:', e.message); process.exit(1); });
