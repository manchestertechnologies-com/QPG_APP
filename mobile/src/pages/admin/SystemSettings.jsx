import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Settings2, Wrench, Power, Activity, Database, Clock, RefreshCw, ShieldCheck, AlertTriangle, History, Mail, Send } from 'lucide-react';
import { REPEAT_CHOICES } from '../../papers/repeatRule';
import { forgetRepeatRule } from '../../papers/repeatRuleApi';
import api from '../../api';
import PageShell from '../../ui/PageShell';
import { SPRING } from '../../ui/motion';

const DURATIONS = [
    { value: 0, label: 'Until I switch it off' },
    { value: 15, label: 'About 15 minutes' },
    { value: 30, label: 'About 30 minutes' },
    { value: 60, label: 'About 1 hour' },
    { value: 180, label: 'About 3 hours' },
];

const fmtUptime = (s) => {
    const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60);
    return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

/** When a question may be used again in another paper: one rule for the whole college (used by auto-fill and Pick by hand). */
function QuestionRepeatCard() {
    const [days, setDays] = useState(null);
    const [saved, setSaved] = useState('');
    const [err, setErr] = useState('');
    useEffect(() => {
        api.get('/api/admin/question-repeat').then(r => setDays(r.data?.days ?? 'never')).catch(() => setErr('Could not read the setting.'));
    }, []);
    const save = async (value) => {
        const v = value === 'any' || value === 'never' ? value : Number(value);
        setDays(v); setSaved('Saving…'); setErr('');
        try {
            const r = await api.put('/api/admin/question-repeat', { days: v });
            setDays(r.data?.days ?? v); setSaved('Saved'); forgetRepeatRule();
        } catch (e) {
            setSaved(''); setErr(e.response?.data?.msg || 'Could not save. Please try again.');
        }
    };
    return (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING.soft} className="surface p-6 space-y-4">
            <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-xl flex items-center justify-center bg-indigo-100 text-indigo-700"><History size={20} /></span>
                <div>
                    <h3 className="text-lg font-bold text-[#0f1a33]">Using a question again</h3>
                    <p className="text-sm text-slate-600">How long after a question appears in a paper it may be used in another paper. For every teacher, every chapter, concept and sub-concept.</p>
                </div>
                <span className="ml-auto text-xs font-semibold text-slate-400">{saved}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {REPEAT_CHOICES.map(([v, label]) => (
                    <label key={String(v)} className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold cursor-pointer ${String(days) === String(v) ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                        <input type="radio" name="question-repeat" checked={String(days) === String(v)} onChange={() => save(v)} className="accent-indigo-600" disabled={days === null} />
                        {label}
                    </label>
                ))}
            </div>
            {err && <p role="alert" className="text-sm font-semibold text-red-700">{err}</p>}
            <p className="text-xs text-slate-500">Auto-fill leaves out questions the rule holds back, and “Pick by hand” shows them with the date they are free again. A paper never holds back its own questions. Every question used before carries a mark: tap it to see in which paper and when.</p>
        </motion.section>
    );
}

/** Email for the sign-up and password codes: checks the mail server login and sends a test email. */
function EmailCard() {
    const [status, setStatus] = useState(null);
    const [to, setTo] = useState('hello@manchestertechnologies.in');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);

    const check = useCallback(async () => {
        setStatus(null);
        try { setStatus((await api.get('/api/admin/email/status')).data); }
        catch (e) { setStatus({ ok: false, error: e.response?.data?.msg || 'Could not check the email settings.' }); }
    }, []);
    useEffect(() => { check(); }, [check]);

    const send = async (e) => {
        e.preventDefault();
        setBusy(true); setResult(null);
        try { setResult({ ok: true, text: (await api.post('/api/admin/email/test', { to })).data.msg }); }
        catch (err) { setResult({ ok: false, text: err.response?.data?.msg || 'The test email could not be sent.' }); }
        finally { setBusy(false); }
    };

    return (
        <section className="surface p-6">
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[#0f1a33] flex items-center gap-2"><Mail size={17} className="text-[#2639b5]" /> Email for sign-up codes</h3>
                <button type="button" onClick={check} aria-label="Check again" className="w-9 h-9 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"><RefreshCw size={16} /></button>
            </div>
            <p className={`mt-2 text-sm font-semibold ${!status ? 'text-slate-500' : status.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                {!status ? 'Checking the mail server…' : status.ok ? 'Working: teachers receive their codes.' : status.error}
            </p>
            <form onSubmit={send} className="mt-4 flex flex-col sm:flex-row gap-2.5">
                <label className="flex-1">
                    <span className="sr-only">Send a test email to</span>
                    <input type="email" required value={to} onChange={e => setTo(e.target.value)} className="w-full border border-slate-200 px-3.5 py-2.5 text-sm" />
                </label>
                <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2639b5] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
                    <Send size={15} /> {busy ? 'Sending…' : 'Send a test email'}
                </button>
            </form>
            {result && <p role="status" className={`mt-3 text-sm font-medium ${result.ok ? 'text-emerald-700' : 'text-red-700'}`}>{result.text}</p>}
        </section>
    );
}

export default function SystemSettings() {
    const [state, setState] = useState(null);
    const [health, setHealth] = useState(null);
    const [message, setMessage] = useState('We are making some updates. The site will be back shortly.');
    const [minutes, setMinutes] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [loadError, setLoadError] = useState('');

    const load = useCallback(async () => {
        setLoadError('');
        try {
            const [m, h] = await Promise.all([
                api.get('/api/admin/maintenance'),
                api.get('/api/health').catch((e) => ({ data: { status: 'unreachable', db: 'unknown', error: e.message } })),
            ]);
            setState(m.data);
            if (m.data?.message) setMessage(m.data.message);
            setHealth(h.data);
        } catch (e) {
            setLoadError(e.response?.data?.msg || 'Could not read the current status. Please try again.');
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const change = async (on) => {
        setBusy(true);
        setError('');
        try {
            const res = await api.put('/api/admin/maintenance', { on, message, minutes });
            setState(res.data);
            const h = await api.get('/api/health').catch(() => null);
            if (h) setHealth(h.data);
        } catch (e) {
            setError(e.response?.data?.msg || 'The change could not be saved. Nothing was changed - please try again.');
        } finally {
            setBusy(false);
        }
    };

    const on = Boolean(state?.on);
    const fromEnv = state?.source === 'env';

    return (
        <PageShell icon={Settings2} tone="sky" title="System" subtitle="Keep the site healthy, and tell visitors when updates are going on.">
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
                <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING.soft} className="surface p-6 space-y-5">
                    <div className="flex items-start justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                            <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${on ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{on ? <Wrench size={20} /> : <Power size={20} />}</span>
                            <div>
                                <h3 className="text-lg font-bold text-[#0f1a33]">Maintenance mode</h3>
                                <p className="text-sm text-slate-600">Show an “updates going on” screen while you update the site.</p>
                            </div>
                        </div>
                        <span className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${on ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                            {state === null ? 'Checking…' : on ? 'Maintenance is ON' : 'Site is live'}
                        </span>
                    </div>

                    {loadError && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-semibold text-red-800 flex items-center gap-2"><AlertTriangle size={16} /> {loadError}</p>}

                    <label className="block">
                        <span className="block text-sm font-semibold text-slate-700 mb-1.5">Message shown to visitors</span>
                        <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={300} rows={3}
                            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm text-slate-800 outline-none focus:border-indigo-500 resize-none" />
                        <span className="block mt-1 text-xs text-slate-500">{message.length}/300 characters</span>
                    </label>

                    <label className="block max-w-xs">
                        <span className="block text-sm font-semibold text-slate-700 mb-1.5">How long</span>
                        <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-800 outline-none focus:border-indigo-500 bg-white">
                            {DURATIONS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
                        </select>
                        <span className="block mt-1 text-xs text-slate-500">A timed switch-on turns itself off, so it can never be forgotten.</span>
                    </label>

                    {fromEnv && <p className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-900">Maintenance is also forced ON by the <code className="font-mono font-bold">MAINTENANCE_MODE</code> setting on the server. Remove that setting to be able to switch it off here.</p>}
                    {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}

                    <div className="flex flex-wrap gap-3 pt-1">
                        {!on ? (
                            <button type="button" disabled={busy || state === null} onClick={() => change(true)}
                                className="h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"><Wrench size={16} /> {busy ? 'Switching on…' : 'Turn on maintenance'}</button>
                        ) : (
                            <button type="button" disabled={busy || fromEnv} onClick={() => change(false)}
                                className="h-11 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-50 cursor-pointer"><Power size={16} /> {busy ? 'Going live…' : 'Turn off — go live'}</button>
                        )}
                        {on && <button type="button" disabled={busy} onClick={() => change(true)} className="h-11 px-4 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">Update message</button>}
                    </div>

                    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-700 space-y-1.5">
                        <p className="font-bold text-[#0f1a33] flex items-center gap-2"><ShieldCheck size={16} className="text-emerald-600" /> What people see</p>
                        <p>• <strong>You (admin)</strong> keep full access, so you can keep working and switch it off.</p>
                        <p>• <strong>Teachers and visitors</strong> see the “updates going on” screen. It checks by itself and reopens the site the moment you turn maintenance off.</p>
                        <p>• <strong>Teachers in the middle of a paper</strong> keep what they already saved; they can carry on once maintenance is off.</p>
                    </div>
                </motion.section>

                <motion.aside initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING.soft, delay: 0.05 }} className="surface p-6">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-base font-bold text-[#0f1a33] flex items-center gap-2"><Activity size={17} className="text-amber-600" /> System health</h3>
                        <button type="button" onClick={load} aria-label="Refresh" className="w-9 h-9 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"><RefreshCw size={16} /></button>
                    </div>
                    {!health ? <p className="text-sm text-slate-500">Checking…</p> : (
                        <ul className="divide-y divide-slate-100 text-sm">
                            <li className="flex items-center justify-between py-3"><span className="flex items-center gap-2 text-slate-600"><Activity size={15} /> Server</span><span className={`font-bold ${health.status === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>{health.status === 'ok' ? 'Running' : 'Not healthy'}</span></li>
                            <li className="flex items-center justify-between py-3"><span className="flex items-center gap-2 text-slate-600"><Database size={15} /> Database</span><span className={`font-bold ${health.db === 'ok' ? 'text-emerald-700' : 'text-red-700'}`}>{health.db === 'ok' ? 'Connected' : 'Unreachable'}</span></li>
                            {health.banks && (() => {
                                const all = Object.entries(health.banks);
                                const bad = all.filter(([, v]) => v !== 'ok');
                                return (
                                    <li className="py-3">
                                        <div className="flex items-center justify-between"><span className="flex items-center gap-2 text-slate-600"><Database size={15} /> Question banks</span><span className={`font-bold ${bad.length ? 'text-red-700' : 'text-emerald-700'}`}>{all.length - bad.length} of {all.length} connected</span></div>
                                        {bad.length > 0 && <p className="mt-1.5 text-xs text-red-700">{bad.map(([k, v]) => `${k} ${v === 'missing' ? 'is not set' : 'cannot connect'}`).join(' · ')}. Set them in Render → Environment.</p>}
                                    </li>
                                );
                            })()}
                            <li className="flex items-center justify-between py-3"><span className="flex items-center gap-2 text-slate-600"><Clock size={15} /> Up for</span><span className="font-bold text-slate-800">{Number.isFinite(health.uptime) ? fmtUptime(health.uptime) : '—'}</span></li>
                            <li className="flex items-center justify-between py-3"><span className="text-slate-600">Version</span><span className="font-bold text-slate-800">{health.version || '—'}</span></li>
                        </ul>
                    )}
                </motion.aside>
            </div>
            <div className="mt-6"><EmailCard /></div>
            <div className="mt-6"><QuestionRepeatCard /></div>
        </PageShell>
    );
}
