import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, KeyRound, Lock, ArrowRight } from 'lucide-react';
import api from '../../api';
import AuthShell from './AuthShell';
import { Field, Notice, SubmitButton, fieldClass, errorText } from './authFields';

/** A teacher sets a new password with a 6-digit code sent to their email. */
export default function ForgotPassword() {
    const navigate = useNavigate();
    const [step, setStep] = useState('email');
    const [form, setForm] = useState({ email: '', code: '', password: '', confirm: '' });
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [busy, setBusy] = useState(false);
    const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

    const sendCode = async (e) => {
        if (e) e.preventDefault();
        setError(''); setInfo(''); setBusy(true);
        try {
            const res = await api.post('/api/account/password/start', { email: form.email });
            setInfo(res.data.devCode ? `${res.data.msg} (sandbox code: ${res.data.devCode})` : res.data.msg);
            setStep('code');
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    const reset = async (e) => {
        e.preventDefault();
        setError('');
        if (form.password !== form.confirm) { setError('The two passwords are not the same.'); return; }
        setBusy(true);
        try {
            await api.post('/api/account/password/reset', { email: form.email, code: form.code, password: form.password });
            navigate('/', { replace: true, state: { notice: 'Your password is changed. Please sign in.' } });
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthShell>
            <h2 className="font-display text-[1.75rem] leading-tight text-[#0f1a33]">Forgot password</h2>
            <p className="mt-1.5 text-[15px] text-[#4a5470]">We email you a code to set a new password.</p>
            <Notice>{error}</Notice>
            <Notice kind="ok">{info}</Notice>

            {step === 'email' ? (
                <form onSubmit={sendCode} className="mt-7 space-y-5">
                    <Field label="Email" Icon={Mail}>
                        <input type="email" required autoComplete="email" placeholder="name@example.com" value={form.email} onChange={set('email')} className={fieldClass} />
                    </Field>
                    <SubmitButton busy={busy} busyText="Sending code…"><span>Email me a code</span><ArrowRight size={17} /></SubmitButton>
                </form>
            ) : (
                <form onSubmit={reset} className="mt-7 space-y-5">
                    <Field label="6-digit code" Icon={KeyRound}>
                        <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" placeholder="123456" value={form.code} onChange={set('code')} className={`${fieldClass} tracking-[0.4em]`} />
                    </Field>
                    <Field label="New password" Icon={Lock}>
                        <input type="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={set('password')} className={fieldClass} />
                    </Field>
                    <Field label="New password again" Icon={Lock}>
                        <input type="password" required minLength={8} autoComplete="new-password" placeholder="The same password" value={form.confirm} onChange={set('confirm')} className={fieldClass} />
                    </Field>
                    <SubmitButton busy={busy} busyText="Saving…"><span>Set new password</span><ArrowRight size={17} /></SubmitButton>
                    <button type="button" onClick={() => sendCode()} disabled={busy} className="w-full text-sm font-semibold text-[#2639b5] hover:underline disabled:opacity-60">Send the code again</button>
                </form>
            )}

            <p className="mt-6 text-center text-sm font-medium text-[#4a5470]"><Link to="/" className="text-[#2639b5] hover:underline">Back to sign in</Link></p>
        </AuthShell>
    );
}
