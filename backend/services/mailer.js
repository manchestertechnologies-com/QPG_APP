/**
 * Sends the sign-up and password codes by email (SMTP: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM).
 * There are no built-in addresses or passwords: without SMTP settings no email is sent and the caller is told so.
 */
const nodemailer = require('nodemailer');

let transport = null;
const configured = () => Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

function getTransport() {
    if (!transport) {
        const port = Number(process.env.SMTP_PORT) || 587;
        transport = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port,
            secure: port === 465,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
        });
    }
    return transport;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Emails a 6-digit code. purpose: 'signup' or 'reset'. Returns true when sent. */
async function sendCode(to, code, purpose, name = '') {
    if (!configured()) {
        console.warn('[MAIL] SMTP is not set; no code email was sent.');
        return false;
    }
    const what = purpose === 'reset' ? 'reset your password' : 'finish creating your account';
    const hello = name ? `Hello ${escapeHtml(name)},` : 'Hello,';
    await getTransport().sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to,
        subject: `${code} is your Manchester Technologies code`,
        text: `${name ? `Hello ${name},` : 'Hello,'}\n\nYour code to ${what} is ${code}. It works for 10 minutes.\n\nIf you did not ask for it, ignore this email.\n\nManchester Technologies - Question Paper Generator`,
        html: `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1f1f1f">
<p>${hello}</p>
<p>Your code to ${what} is:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">${code}</p>
<p>It works for 10 minutes. If you did not ask for it, ignore this email.</p>
<p style="color:#666">Manchester Technologies - Question Paper Generator</p></div>`,
    });
    return true;
}

module.exports = { sendCode, configured };
