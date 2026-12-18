import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import api from '../../api';
import { errorText } from '../auth/authFields';

const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology'];
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const activeSubs = (a) => (a.subscriptions || []).filter(s => new Date(s.endsAt) > new Date());
const defaultChoice = (a) => ({ subject: SUBJECTS.find(s => a.accountSubject && s.toLowerCase().startsWith(String(a.accountSubject).toLowerCase().slice(0, 4))) || 'Physics', months: 1 });
const allOn = (a) => a.allAccess && (!a.allAccessUntil || new Date(a.allAccessUntil) > new Date());

/** Administrator: teachers' subjects, giving or ending a subject or all-subject access, and payments received. */
export default function AdminPlans() {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [q, setQ] = useState('');
    const [busy, setBusy] = useState('');
    const [choice, setChoice] = useState({});

    const load = useCallback(async () => {
        try { setData((await api.get('/api/admin/plans')).data); } catch (err) { setError(errorText(err, 'Could not load plans.')); }
    }, []);
    useEffect(() => { load(); }, [load]);

    const act = async (kind, account) => {
        const c = choice[account.id] || defaultChoice(account);
        setError(''); setNotice(''); setBusy(account.id);
        try {
            if (kind === 'subject' && !window.confirm(`Change ${account.name}'s subject to ${c.subject}? Time already paid for moves to it.`)) return;
            const res = await api.post(`/api/admin/plans/${kind}`, { userId: account.id, subject: c.subject, months: Number(c.months) });
            setNotice(`${account.name}: ${res.data.msg}`);
            await load();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBusy('');
        }
    };

    const list = useMemo(() => {
        const t = q.trim().toLowerCase();
        return (data?.accounts || []).filter(a => !t || `${a.name} ${a.email} ${a.phone || ''}`.toLowerCase().includes(t));
    }, [data, q]);

    if (!data && !error) return <div className="flex items-center gap-2 p-8 text-sm font-semibold text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading…</div>;

    const total = (data?.payments || []).reduce((n, p) => n + (Number(p.amount) || 0), 0);

    return (
        <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold text-[#1a0605]">Teachers &amp; plans</h1>
                    <p className="mt-1 text-sm text-slate-500">
                        ₹{data?.settings?.priceInr} per subject for {data?.settings?.days} days · {data?.settings?.freePapers} free paper ·
                        {data?.settings?.paymentsReady ? ' Razorpay is set up' : ' Razorpay keys are not set (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET)'}
                    </p>
                </div>
                <label className="relative">
                    <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, email, mobile" className="rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm" />
                </label>
            </header>

            {error && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</div>}
            {notice && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">{notice}</div>}

            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                        <tr><th className="p-3">Teacher</th><th className="p-3">Subject</th><th className="p-3">Access now</th><th className="p-3">Free paper</th><th className="p-3">Give or end</th></tr>
                    </thead>
                    <tbody>
                        {list.map(a => {
                            const c = choice[a.id] || defaultChoice(a);
                            const set = (k, v) => setChoice(m => ({ ...m, [a.id]: { ...c, [k]: v } }));
                            return (
                                <tr key={a.id} className="border-t border-slate-100 align-top">
                                    <td className="p-3">
                                        <p className="font-bold text-slate-800">{a.name}</p>
                                        <p className="text-xs text-slate-500">{a.email}{a.phone ? ` · ${a.phone}` : ''}</p>
                                        <p className="text-[11px] text-slate-400">{a.signedUp ? 'Signed up' : 'Created by admin'} {fmtDate(a.createdAt)}</p>
                                    </td>
                                    <td className="p-3 font-bold text-slate-700">{a.accountSubject || <span className="font-normal text-slate-400">Not chosen</span>}</td>
                                    <td className="p-3 space-y-1">
                                        {allOn(a) && <p className="font-bold text-amber-700">All subjects{a.allAccessUntil ? ` until ${fmtDate(a.allAccessUntil)}` : ' (no end date)'}</p>}
                                        {a.assignedSubject && <p className="text-slate-700">{a.assignedSubject} <span className="text-xs text-slate-400">(assigned)</span></p>}
                                        {activeSubs(a).map(s => <p key={s.subject} className="text-slate-700">{s.subject} <span className="text-xs text-slate-400">until {fmtDate(s.endsAt)}</span></p>)}
                                        {!allOn(a) && !a.assignedSubject && !activeSubs(a).length && <p className="text-slate-400">None</p>}
                                    </td>
                                    <td className="p-3 text-slate-600">{a.freePapersUsed > 0 ? 'Used' : 'Not used'}</td>
                                    <td className="p-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <select value={c.subject} onChange={e => set('subject', e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm">
                                                {SUBJECTS.map(s => <option key={s}>{s}</option>)}
                                                <option value="ALL">All subjects</option>
                                            </select>
                                            <select value={c.months} onChange={e => set('months', e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm">
                                                {[1, 3, 6, 12].map(m => <option key={m} value={m}>{m} month{m > 1 ? 's' : ''}</option>)}
                                                {c.subject === 'ALL' && <option value={0}>No end date</option>}
                                            </select>
                                            <button type="button" disabled={busy === a.id} onClick={() => act('grant', a)} className="rounded-lg bg-[#5f1c19] px-3 py-1.5 text-xs font-extrabold text-amber-300 disabled:opacity-60">Give</button>
                                            <button type="button" disabled={busy === a.id || c.subject === 'ALL' || c.subject === defaultChoice(a).subject && !!a.accountSubject} onClick={() => act('subject', a)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-40">Change subject</button>
                                            <button type="button" disabled={busy === a.id} onClick={() => act('revoke', a)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 disabled:opacity-60">End now</button>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                        {!list.length && <tr><td colSpan={5} className="p-6 text-center text-slate-400">No teachers yet.</td></tr>}
                    </tbody>
                </table>
            </div>

            <section>
                <h2 className="text-lg font-extrabold text-[#1a0605]">Payments received <span className="text-sm font-semibold text-slate-500">· ₹{total.toLocaleString('en-IN')} in the last {data?.payments?.length || 0}</span></h2>
                <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wider text-slate-500">
                            <tr><th className="p-3">Date</th><th className="p-3">Teacher</th><th className="p-3">Subject</th><th className="p-3">Amount</th><th className="p-3">Razorpay payment</th></tr>
                        </thead>
                        <tbody>
                            {(data?.payments || []).map(p => (
                                <tr key={p.id} className="border-t border-slate-100">
                                    <td className="p-3">{fmtDate(p.paid_at)}</td>
                                    <td className="p-3">{p.name}<span className="block text-xs text-slate-500">{p.email}</span></td>
                                    <td className="p-3">{p.subject}</td>
                                    <td className="p-3">₹{p.amount}</td>
                                    <td className="p-3 font-mono text-xs">{p.razorpay_payment_id}</td>
                                </tr>
                            ))}
                            {!data?.payments?.length && <tr><td colSpan={5} className="p-6 text-center text-slate-400">No payments yet.</td></tr>}
                        </tbody>
                    </table>
                </div>
            </section>
        </div>
    );
}
