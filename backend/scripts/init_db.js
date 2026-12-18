const path = require('path');
// ENV_FILE selects another environment file (e.g. a throwaway local test database) instead of backend/.env
require('dotenv').config({ path: process.env.ENV_FILE || path.resolve(__dirname, '../.env') });
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { buildSsl } = require('../config/dbSsl');

// Connection strings come from the environment (DATABASE_URL, optionally DIRECT_DATABASE_URL). They used to be
// written into this file together with the password.
const poolerUrl = process.env.DATABASE_URL;
const directUrl = process.env.DIRECT_DATABASE_URL;

async function init() {
    if (!poolerUrl && !directUrl) throw new Error('Set DATABASE_URL (and optionally DIRECT_DATABASE_URL) in backend/.env first.');
    const target = (u) => { try { const x = new URL(u); return `${x.hostname}:${x.port || 5432}`; } catch { return '(unparseable)'; } };
    const max = Number(process.env.DB_POOL_MAX) > 0 ? Number(process.env.DB_POOL_MAX) : 10;
    // The script connects to DATABASE_URL, or to DIRECT_DATABASE_URL when run with --direct. It used to fall back to
    // the other URL on ANY failure, so a failed connection to a test database silently ran the schema script against
    // the production one.
    const useDirect = process.argv.includes('--direct');
    const url = useDirect ? directUrl : poolerUrl;
    if (!url) throw new Error(useDirect ? 'DIRECT_DATABASE_URL is not set.' : 'DATABASE_URL is not set.');
    console.log(`Connecting to ${target(url)} (${useDirect ? 'DIRECT_DATABASE_URL' : 'DATABASE_URL'})...`);
    const pool = new Pool({ connectionString: url, ssl: buildSsl(), max });
    await pool.query('SELECT 1');
    console.log('✅ Connected');

    // Every table of this site lives in its own schema, manchester_qpg, so it can share a database with another app
    // without touching that app's tables (public.users and the like are never created, read or changed).
    await pool.query('CREATE SCHEMA IF NOT EXISTS manchester_qpg');

    // 1. Users Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.users (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            email VARCHAR(255) UNIQUE NOT NULL,
            password VARCHAR(255) NOT NULL,
            role VARCHAR(50) NOT NULL DEFAULT 'teacher',
            subject VARCHAR(100),
            phone VARCHAR(50),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created users table');

    // 2. Papers Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.papers (
            id SERIAL PRIMARY KEY,
            paper_id VARCHAR(100) UNIQUE,
            title VARCHAR(255) NOT NULL,
            subject VARCHAR(100) NOT NULL,
            class_level VARCHAR(50),
            exam_type VARCHAR(50) DEFAULT 'CET',
            duration_minutes INTEGER DEFAULT 60,
            total_marks INTEGER DEFAULT 60,
            instructions TEXT,
            questions JSONB DEFAULT '[]'::jsonb,
            versions JSONB DEFAULT '{}'::jsonb,
            layout_settings JSONB DEFAULT '{}'::jsonb,
            created_by VARCHAR(255),
            author_id VARCHAR(255),
            status VARCHAR(50) DEFAULT 'Finalized',
            metadata JSONB DEFAULT '{}'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created papers table');

    // 3. Templates Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.templates (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            subject VARCHAR(100),
            exam_type VARCHAR(50),
            class_level VARCHAR(50),
            duration_minutes INTEGER DEFAULT 60,
            total_marks INTEGER DEFAULT 60,
            header_config JSONB DEFAULT '{}'::jsonb,
            sections JSONB DEFAULT '[]'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created templates table');

    // 4. Exam Blueprints Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.exam_blueprints (
            id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL,
            exam_type VARCHAR(50) NOT NULL,
            duration_minutes INTEGER DEFAULT 180,
            subjects JSONB DEFAULT '[]'::jsonb,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created exam_blueprints table');

    // 5. Notifications Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.notifications (
            id SERIAL PRIMARY KEY,
            recipient_role VARCHAR(50) DEFAULT 'admin',
            recipient_id VARCHAR(255),
            sender_id VARCHAR(255),
            sender_name VARCHAR(255),
            question_id VARCHAR(255),
            related_paper_id VARCHAR(255),
            type VARCHAR(50),
            title VARCHAR(255) NOT NULL,
            message TEXT,
            difficulty VARCHAR(50),
            metadata JSONB DEFAULT '{}'::jsonb,
            is_read BOOLEAN DEFAULT FALSE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            read_at TIMESTAMP WITH TIME ZONE
        );
    `);
    console.log('✅ Created notifications table');

    // 6. Audit Logs Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.audit_logs (
            id SERIAL PRIMARY KEY,
            action VARCHAR(100) NOT NULL,
            actor_id VARCHAR(255),
            actor_role VARCHAR(50),
            details JSONB DEFAULT '{}'::jsonb,
            ip_address VARCHAR(100),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created audit_logs table');

    // 7. Grand Tests Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.grand_test_papers (
            id SERIAL PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            exam_type VARCHAR(50) NOT NULL,
            pdf_path TEXT,
            class_level VARCHAR(50),
            total_questions INTEGER DEFAULT 180,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created grand_test_papers table');

    // 8. Previous Year Papers Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.previous_year_papers (
            id SERIAL PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            exam_type VARCHAR(50) NOT NULL,
            year INTEGER,
            subject VARCHAR(100),
            pdf_path TEXT,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
    `);
    console.log('✅ Created previous_year_papers table');

    // 9. Question Usage Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.question_usage (
            id SERIAL PRIMARY KEY,
            question_id UUID NOT NULL,
            paper_id VARCHAR(255),
            teacher_id VARCHAR(255),
            teacher_name VARCHAR(255),
            exam_name VARCHAR(255),
            exam_date DATE DEFAULT CURRENT_DATE,
            used_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_question_usage_qid ON manchester_qpg.question_usage(question_id);
    `);
    console.log('✅ Created question_usage table');

    // 10. Online Exams Table
    await pool.query(`
        CREATE TABLE IF NOT EXISTS manchester_qpg.online_exams (
            id SERIAL PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            exam_type VARCHAR(50) DEFAULT 'CET',
            blueprint_id VARCHAR(255),
            source_papers JSONB DEFAULT '[]'::jsonb,
            questions JSONB DEFAULT '[]'::jsonb,
            instructions TEXT DEFAULT '',
            start_time TIMESTAMP WITH TIME ZONE,
            end_time TIMESTAMP WITH TIME ZONE,
            duration_minutes INTEGER DEFAULT 180,
            status VARCHAR(50) DEFAULT 'draft',
            shuffle_questions BOOLEAN DEFAULT FALSE,
            exam_mode VARCHAR(50) DEFAULT 'ONLINE',
            sections JSONB DEFAULT '[]'::jsonb,
            subject_assignments JSONB DEFAULT '[]'::jsonb,
            classes JSONB DEFAULT '["12"]'::jsonb,
            allowed_students JSONB DEFAULT '[]'::jsonb,
            created_by VARCHAR(255),
            created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_online_exams_status ON manchester_qpg.online_exams(status);
    `);
    console.log('✅ Created online_exams table');

    // 14. Ensure columns on manchester_qpg.papers
    await pool.query(`
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS teacher_id VARCHAR(255);
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS exam_id VARCHAR(255);
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS question_objects JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS template_id VARCHAR(255);
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS pattern JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS difficulty_distribution JSONB DEFAULT '{"easy":40,"medium":40,"hard":20}'::jsonb;
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS is_assignment BOOLEAN DEFAULT FALSE;
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS duration VARCHAR(50);
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS start_q_no INTEGER DEFAULT 1;
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS end_q_no INTEGER;
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS classes JSONB DEFAULT '["12"]'::jsonb;
    `);
    console.log('✅ Ensured papers columns');

    // Columns the application uses that the CREATE TABLE statements above did not include. They exist in the production
    // database (checked against it, names and types) but a database built from this script lacked them, so saving a
    // paper failed on a fresh install.
    await pool.query(`
        ALTER TABLE manchester_qpg.papers ADD COLUMN IF NOT EXISTS sections JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE manchester_qpg.online_exams ADD COLUMN IF NOT EXISTS is_online_visible BOOLEAN DEFAULT TRUE;
    `);
    console.log('✅ Ensured application columns (papers.sections, online_exams.is_online_visible)');

    // Seed accounts. Passwords come from the environment, and EXISTING accounts are never modified: this
    // script used to reset the admin and all five faculty passwords to a fixed default every time it ran.
    const adminEmail = 'hello@manchestertechnologies.in';
    const adminPassword = process.env.ADMIN_PASSWORD;
    if (adminPassword) {
        const existingAdmin = await pool.query('SELECT 1 FROM manchester_qpg.users WHERE email = $1', [adminEmail]);
        if (existingAdmin.rows.length === 0) {
            await pool.query(`
                INSERT INTO manchester_qpg.users (name, email, password, role, subject)
                VALUES ($1, $2, $3, $4, $5)
            `, ['Admin', adminEmail, await bcrypt.hash(adminPassword, 10), 'admin', 'Administration']);
            console.log('✅ Seeded Admin user: ' + adminEmail);
        } else {
            console.log('ℹ️ Admin user already exists; left unchanged.');
        }
    } else {
        console.log('ℹ️ ADMIN_PASSWORD is not set; admin user not seeded.');
    }

    // Optional starter faculty accounts, only when SEED_FACULTY_PASSWORD is provided.
    const facultyPassword = process.env.SEED_FACULTY_PASSWORD;
    if (facultyPassword) {
        const hashedFaculty = await bcrypt.hash(facultyPassword, 10);
        const faculty = [
            { name: 'Physics Faculty', email: 'physics@gmail.com', subject: 'Physics' },
            { name: 'Chemistry Faculty', email: 'chemistry@gmail.com', subject: 'Chemistry' },
            { name: 'Biology Faculty', email: 'biology@gmail.com', subject: 'Biology' },
            { name: 'Maths Faculty', email: 'maths@gmail.com', subject: 'Maths' },
            { name: 'Mathematics Faculty', email: 'mathematics@gmail.com', subject: 'Mathematics' }
        ];
        for (const f of faculty) {
            const existing = await pool.query('SELECT 1 FROM manchester_qpg.users WHERE email = $1', [f.email]);
            if (existing.rows.length === 0) {
                await pool.query(`
                    INSERT INTO manchester_qpg.users (name, email, password, role, subject)
                    VALUES ($1, $2, $3, 'teacher', $4)
                `, [f.name, f.email, hashedFaculty, f.subject]);
                console.log('✅ Seeded Faculty user: ' + f.email);
            } else {
                console.log('ℹ️ Faculty user already exists; left unchanged: ' + f.email);
            }
        }
    } else {
        console.log('ℹ️ SEED_FACULTY_PASSWORD is not set; starter faculty accounts not seeded.');
    }

    // Seed Welcome Notification
    const notifCount = await pool.query('SELECT COUNT(*) FROM manchester_qpg.notifications');
    if (parseInt(notifCount.rows[0].count, 10) === 0) {
        await pool.query(`
            INSERT INTO manchester_qpg.notifications (recipient_role, title, message, type)
            VALUES ('admin', 'Welcome to Manchester Technologies Question Paper Generator', 'System initialized with official college branding and Supabase PostgreSQL persistence.', 'SYSTEM')
        `);
        console.log('✅ Seeded welcome notification');
    }

    // Accounts and plans: sign-up codes, subjects bought or given, payments, and per-account plan columns
    await pool.query(require('../services/plans').PLAN_SCHEMA_SQL);
    console.log('✅ Ensured plan tables (otps, payments, subscriptions)');

    console.log('🎉 Supabase PostgreSQL Database Initialized Successfully!');
    await pool.end();
}

init().catch(err => {
    console.error('❌ Init error:', err);
    process.exit(1);
});
