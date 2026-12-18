import { useState, useContext } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { User, Mail, Phone, KeyRound, Lock, ArrowRight } from 'lucide-react';
import api from '../../api';
import { AuthContext } from '../../context/AuthContext';
import AuthShell from './AuthShell';
import { Field, Notice, SubmitButton, fieldClass, errorText } from './authFields';

/** A teacher creates an account: name, email and mobile -> a 6-digit code by email -> a password. */
export default function SignUp() {
    const { user, signInWith } = useContext(AuthContext);
    const [step, setStep] = useState('details');
    const [form, setForm] = useState({ name: '', email: '', phone: '', code: '', password: '', confirm: '' });
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [busy, setBusy] = useState(false);
    const [created, setCreated] = useState(false);

    // a new account goes to My plan; someone already signed in goes home
    if (user) return <Navigate replace to={user.role === 'admin' ? '/admin/dashboard' : (created ? '/teacher/dashboard/plan' : '/teacher/dashboard')} />;
    const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

    const sendCode = async (e) => {
        if (e) e.preventDefault();
        setError(''); setInfo(''); setBusy(true);
        try {
            const res = await api.post('/api/account/signup/start', { name: form.name, email: form.email, phone: form.phone });
            setInfo(res.data.devCode ? `${res.data.msg} (sandbox code: ${res.data.devCode})` : res.data.msg);
            setStep('code');
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    const finish = async (e) => {
        e.preventDefault();
        setError('');
        if (form.password !== form.confirm) { setError('The two passwords are not the same.'); return; }
        setBusy(true);
        try {
            const res = await api.post('/api/account/signup/verify', { email: form.email, code: form.code, password: form.password });
            setCreated(true);
            signInWith(res.data);
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <AuthShell>
            <h2 className="text-2xl font-extrabold text-[#1a0605]">Create your account</h2>
            <p className="mt-1 text-sm text-slate-500 font-medium">
                {step === 'details' ? 'For teachers. Your first question paper is free.' : `Enter the code we emailed to ${form.email}.`}
            </p>
            <Notice>{error}</Notice>
            <Notice kind="ok">{info}</Notice>

            {step === 'details' ? (
                <form onSubmit={sendCode} className="mt-7 space-y-5">
                    <Field label="Your name" Icon={User}>
                        <input required autoComplete="name" placeholder="Full name" value={form.name} onChange={set('name')} className={fieldClass} />
                    </Field>
                    <Field label="Email" Icon={Mail}>
                        <input type="email" required autoComplete="email" placeholder="name@example.com" value={form.email} onChange={set('email')} className={fieldClass} />
                    </Field>
                    <Field label="Mobile number" Icon={Phone}>
                        <input type="tel" required inputMode="tel" autoComplete="tel" placeholder="10-digit mobile" pattern="[+0-9 ]{10,15}" value={form.phone} onChange={set('phone')} className={fieldClass} />
                    </Field>
                    <SubmitButton busy={busy} busyText="Sending code…"><span>Email me a code</span><ArrowRight size={17} /></SubmitButton>
                </form>
            ) : (
                <form onSubmit={finish} className="mt-7 space-y-5">
                    <Field label="6-digit code" Icon={KeyRound}>
                        <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="\d{6}" placeholder="123456" value={form.code} onChange={set('code')} className={`${fieldClass} tracking-[0.4em]`} />
                    </Field>
                    <Field label="Choose a password" Icon={Lock}>
                        <input type="password" required minLength={8} autoComplete="new-password" placeholder="At least 8 characters" value={form.password} onChange={set('password')} className={fieldClass} />
                    </Field>
                    <Field label="Password again" Icon={Lock}>
                        <input type="password" required minLength={8} autoComplete="new-password" placeholder="The same password" value={form.confirm} onChange={set('confirm')} className={fieldClass} />
                    </Field>
                    <SubmitButton busy={busy} busyText="Creating account…"><span>Create account</span><ArrowRight size={17} /></SubmitButton>
                    <div className="flex items-center justify-between text-xs font-bold">
                        <button type="button" onClick={() => { setStep('details'); setInfo(''); setError(''); }} className="text-slate-500 hover:text-[#5f1c19]">Change email</button>
                        <button type="button" onClick={() => sendCode()} disabled={busy} className="text-[#5f1c19] hover:underline disabled:opacity-60">Send the code again</button>
                    </div>
                </form>
            )}

            <p className="mt-6 text-center text-xs font-bold text-slate-500">Already have an account? <Link to="/" className="text-[#5f1c19] hover:underline">Sign in</Link></p>
        </AuthShell>
    );
}
