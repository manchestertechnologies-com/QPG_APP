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

/** The branded email frame: royal-ink header, white card, footer with the contact details. */
function frame(title, bodyHtml) {
    return `<div style="margin:0;padding:24px 12px;background:#f6f8fd;font-family:Arial,Helvetica,sans-serif;color:#0f1a33">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e3e8f4">
<tr><td style="background:#0f1a33;padding:20px 28px;color:#ffffff;font-size:17px;font-weight:bold">Manchester Technologies<div style="font-size:13px;font-weight:normal;color:#c9d1ea;margin-top:2px">Question paper generator</div></td></tr>
<tr><td style="height:3px;background:#2639b5;line-height:3px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:28px">
<p style="margin:0 0 6px;font-size:20px;font-weight:bold;color:#0f1a33">${title}</p>
${bodyHtml}
</td></tr>
<tr><td style="padding:16px 28px;background:#f6f8fd;color:#4a5470;font-size:12px">hello@manchestertechnologies.in &nbsp;|&nbsp; 9036351517</td></tr>
</table></div>`;
}

/** The code as six separate boxes, easy to read and to type. */
const codeBoxes = (code) => String(code).split('').map(d =>
    `<span style="display:inline-block;width:40px;height:48px;line-height:48px;margin:0 3px;border:2px solid #2639b5;border-radius:10px;font-size:24px;font-weight:bold;color:#0f1a33;text-align:center;font-family:Arial,Helvetica,sans-serif">${d}</span>`).join('');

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
        text: `${name ? `Hello ${name},` : 'Hello,'}\n\nYour code to ${what} is ${code}. It works for 10 minutes.\n\nIf you did not ask for it, ignore this email.\n\nManchester Technologies - Question Paper Generator\nhello@manchestertechnologies.in | 9036351517`,
        html: frame(purpose === 'reset' ? 'Reset your password' : 'Your sign-up code', `
<p style="margin:0 0 18px;font-size:15px;color:#4a5470">${hello} use this code to ${what}.</p>
<div style="margin:0 0 18px;text-align:center">${codeBoxes(code)}</div>
<p style="margin:0;font-size:14px;color:#4a5470">It works for 10 minutes. If you did not ask for it, you can ignore this email.</p>`),
    });
    return true;
}

/** Checks the SMTP login without sending anything. { ok, error } */
async function verify() {
    if (!configured()) return { ok: false, error: 'SMTP_HOST, SMTP_USER and SMTP_PASS are not all set.' };
    try {
        await Promise.race([getTransport().verify(), new Promise((_, reject) => setTimeout(() => reject(new Error('The mail server did not answer in 15 seconds.')), 15000))]);
        return { ok: true };
    } catch (e) {
        transport = null; // a changed password is picked up on the next try
        return { ok: false, error: /auth|credential|535|534/i.test(e.message) ? 'The mail server refused the login: check SMTP_USER and SMTP_PASS (for Gmail, an app password).' : e.message };
    }
}

/** Sends a short test email (administrator's System page). */
async function sendTest(to) {
    if (!configured()) throw new Error('Email is not set up: SMTP_HOST, SMTP_USER and SMTP_PASS are needed.');
    await getTransport().sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to,
        subject: 'Test email from Manchester Technologies',
        text: 'This is a test from the question paper generator. Sign-up and password codes will arrive like this one.',
        html: frame('Email is working', '<p style="margin:0;font-size:15px;color:#4a5470">This is a test from the question paper generator. Sign-up and password codes will arrive like this one.</p>'),
    });
}

module.exports = { sendCode, configured, verify, sendTest };
