import { useState, useContext } from 'react';
import { Check } from 'lucide-react';
import { Link, Navigate } from 'react-router-dom';
import { User, Mail, Phone, KeyRound, Lock, ArrowRight } from 'lucide-react';
import api from '../../api';
import { AuthContext } from '../../context/AuthContext';
import AuthShell from './AuthShell';
import { Field, Notice, SubmitButton, fieldClass, errorText } from './authFields';

const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology'];

/** A teacher creates an account: name, email and mobile -> a 6-digit code by email -> a password. */
export default function SignUp() {
    const { user, signInWith } = useContext(AuthContext);
    const [step, setStep] = useState('details');
    const [form, setForm] = useState({ name: '', email: '', phone: '', subject: '', code: '', password: '', confirm: '' });
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [busy, setBusy] = useState(false);
    const [created, setCreated] = useState(false);

    // a new account goes to My plan; someone already signed in goes home
    if (user) return <Navigate replace to={user.role === 'admin' ? '/admin/dashboard' : (created ? '/teacher/dashboard/plan' : '/teacher/dashboard')} />;
    const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

    const sendCode = async (e) => {
        if (e) e.preventDefault();
        setError(''); setInfo('');
        if (!form.subject) { setError('Choose the subject you teach.'); return; }
        setBusy(true);
        try {
            const res = await api.post('/api/account/signup/start', { name: form.name, email: form.email, phone: form.phone, subject: form.subject });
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
            <h2 className="font-display text-[1.75rem] leading-tight text-[#0f1a33]">Create your account</h2>
            <p className="mt-1.5 text-[15px] text-[#4a5470]">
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
                    <div>
                        <span className="mb-1.5 block text-sm font-semibold text-[#0f1a33]">Your subject</span>
                        <div className="grid grid-cols-2 gap-2">
                            {SUBJECTS.map(s => (
                                <button type="button" key={s} onClick={() => setForm(f => ({ ...f, subject: s }))} aria-pressed={form.subject === s}
                                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-bold transition ${form.subject === s ? 'border-[#2639b5] bg-[#2639b5] text-white shadow-[0_8px_18px_-10px_rgba(38,57,181,0.9)]' : 'border-slate-200 bg-white text-slate-700 hover:border-[#2639b5]/50'}`}>
                                    {form.subject === s && <Check size={15} />}{s}
                                </button>
                            ))}
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500">One account is for one subject. ₹199 a month after your free paper.</p>
                    </div>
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
                    <div className="flex items-center justify-between text-sm font-semibold">
                        <button type="button" onClick={() => { setStep('details'); setInfo(''); setError(''); }} className="text-slate-500 hover:text-[#2639b5]">Change email</button>
                        <button type="button" onClick={() => sendCode()} disabled={busy} className="text-[#2639b5] hover:underline disabled:opacity-60">Send the code again</button>
                    </div>
                </form>
            )}

            <p className="mt-6 text-center text-sm font-medium text-[#4a5470]">Already have an account? <Link to="/" className="text-[#2639b5] hover:underline">Sign in</Link></p>
        </AuthShell>
    );
}
