import { useCallback, useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Gift, IndianRupee, Loader2, Mail, Phone, ShieldCheck, Sparkles } from 'lucide-react';
import api from '../../api';
import { errorText } from '../auth/authFields';
import { AuthContext } from '../../context/AuthContext';
import { forgetMySubject } from '../../papers/useMySubject';

const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Loads Razorpay's checkout script once. */
let checkoutScript = null;
function loadCheckout() {
    if (window.Razorpay) return Promise.resolve(true);
    if (!checkoutScript) {
        checkoutScript = new Promise((resolve) => {
            const s = document.createElement('script');
            s.src = 'https://checkout.razorpay.com/v1/checkout.js';
            s.onload = () => resolve(true);
            s.onerror = () => { checkoutScript = null; resolve(false); };
            document.body.appendChild(s);
        });
    }
    return checkoutScript;
}

/** The teacher's plan: one subject per account, the free paper, the subject's end date and "Buy" (₹199 a month). */
export default function MyPlan() {
    const [plan, setPlan] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [buying, setBuying] = useState('');
    const { signInWith } = useContext(AuthContext);

    const load = useCallback(async () => {
        try {
            const res = await api.get('/api/account/plan');
            setPlan(res.data);
        } catch (err) {
            setError(errorText(err, 'Could not load your plan.'));
        }
    }, []);
    useEffect(() => { load(); }, [load]);

    const confirm = async (body) => {
        const res = await api.post('/api/account/plan/verify', body);
        setNotice(res.data.msg || 'Payment received.');
        await load();
    };

    const chooseSubject = async (subject) => {
        if (!window.confirm(`Make this account a ${subject} account? One account has one subject, and only we can change it later.`)) return;
        setError(''); setNotice(''); setBuying(subject);
        try {
            const res = await api.post('/api/account/subject', { subject });
            signInWith(res.data);
            forgetMySubject();
            setNotice(`Your account is now for ${subject}.`);
            await load();
        } catch (err) {
            setError(errorText(err));
        } finally {
            setBuying('');
        }
    };

    const buy = async (subject) => {
        setError(''); setNotice(''); setBuying(subject);
        try {
            const { data: order } = await api.post('/api/account/plan/order', { subject });
            if (order.fake) {
                // local sandbox only: the server made the order itself, there is no Razorpay window
                await confirm({ razorpay_order_id: order.orderId, razorpay_payment_id: order.fake.paymentId, razorpay_signature: order.fake.signature });
                return;
            }
            if (!await loadCheckout()) throw new Error('The payment window could not be loaded. Check the internet connection and try again.');
            await new Promise((resolve) => {
                const rzp = new window.Razorpay({
                    key: order.keyId,
                    amount: order.amount,
                    currency: order.currency,
                    order_id: order.orderId,
                    name: 'Manchester Technologies',
                    description: `${order.subject}: question papers for one month`,
                    image: `${window.location.origin}/logo.png`,
                    prefill: order.prefill,
                    theme: { color: '#5f1c19' },
                    handler: async (resp) => {
                        try { await confirm(resp); } catch (err) { setError(errorText(err, 'We could not confirm the payment yet. If money was taken, it is added automatically within a few minutes.')); }
                        resolve();
                    },
                    modal: { ondismiss: () => resolve() },
                });
                rzp.on('payment.failed', (r) => { setError(r?.error?.description || 'The payment did not go through. No money was taken.'); });
                rzp.open();
            });
        } catch (err) {
            setError(err.response ? errorText(err) : (err.message || 'The payment could not be started.'));
        } finally {
            setBuying('');
        }
    };

    if (!plan && !error) {
        return <div className="flex items-center gap-2 p-8 text-sm font-semibold text-slate-500"><Loader2 size={16} className="animate-spin" /> Loading your plan…</div>;
    }

    const endsFor = (s) => (plan?.subscriptions || []).filter(x => x.subject === s).map(x => x.endsAt).sort().pop();
    const active = (s) => (plan?.covered || []).includes(s);

    return (
        <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
            <header>
                <h1 className="text-2xl font-extrabold text-[#1a0605]">My plan</h1>
                <p className="mt-1 text-sm text-slate-500">One account is for one subject: ₹{plan?.priceInr ?? 199} a month, with unlimited question papers in it (NEET, JEE and CET patterns, and assignments).</p>
            </header>

            {error && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</div>}
            {notice && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800 flex items-center gap-2"><CheckCircle2 size={16} />{notice}</div>}

            {plan?.unlimited ? (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 flex gap-3">
                    <Sparkles className="text-amber-600 shrink-0" />
                    <div>
                        <p className="font-extrabold text-[#1a0605]">All subjects, unlimited papers</p>
                        <p className="text-sm text-slate-600">{plan.allAccessUntil ? `Until ${fmtDate(plan.allAccessUntil)}.` : 'No end date.'} Given by Manchester Technologies.</p>
                    </div>
                </div>
            ) : (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 flex gap-3">
                    <Gift className="text-[#5f1c19] shrink-0" />
                    <div>
                        <p className="font-extrabold text-[#1a0605]">{plan?.freePapersLeft > 0 ? `${plan.freePapersLeft} free paper left` : 'Free paper used'}</p>
                        <p className="text-sm text-slate-600">
                            {plan?.freePapersLeft > 0
                                ? <>Make one {plan.accountSubject || ''} paper free (NEET, JEE, CET or an assignment). <Link to="/papers/new" className="font-bold text-[#5f1c19] underline">Create it now</Link>.</>
                                : `Buy ${plan?.accountSubject || 'your subject'} below to keep making papers.`}
                        </p>
                    </div>
                </div>
            )}

            {plan && !plan.unlimited && plan.role === 'teacher' && !plan.accountSubject && (
                <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5">
                    <p className="font-extrabold text-[#1a0605]">Choose your subject</p>
                    <p className="mt-1 text-sm text-slate-600">Each account is for one subject. Your papers and your plan are for this subject only.</p>
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {plan.subjects.map(s => (
                            <button key={s} type="button" disabled={!!buying} onClick={() => chooseSubject(s)}
                                className="rounded-xl border border-[#5f1c19]/30 bg-white py-2.5 text-sm font-bold text-[#5f1c19] hover:bg-[#5f1c19] hover:text-amber-300 disabled:opacity-60">{s}</button>
                        ))}
                    </div>
                </section>
            )}

            <section className="grid sm:grid-cols-2 gap-4">
                {(plan?.unlimited ? [] : (plan?.subjects || []).filter(s => s === plan?.accountSubject)).map(s => {
                    const on = active(s);
                    const end = endsFor(s);
                    const assigned = plan?.assignedSubject && s.toLowerCase().startsWith(String(plan.assignedSubject).toLowerCase().slice(0, 4));
                    return (
                        <div key={s} className={`rounded-2xl border p-5 bg-white ${on ? 'border-emerald-300' : 'border-slate-200'}`}>
                            <div className="flex items-center justify-between">
                                <h2 className="text-lg font-extrabold text-[#1a0605]">{s}</h2>
                                {on && <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 rounded-full px-2.5 py-1">Active</span>}
                            </div>
                            <p className="mt-1 text-sm text-slate-600 min-h-[1.25rem]">
                                {plan?.unlimited ? 'Included in your all-subject access.'
                                    : assigned ? 'Given to your account by the administrator.'
                                    : on && end ? `Active until ${fmtDate(end)}.`
                                    : end ? `Ended on ${fmtDate(end)}.` : 'Not bought yet.'}
                            </p>
                            {!plan?.unlimited && !assigned && plan?.role === 'teacher' && (
                                <button type="button" onClick={() => buy(s)} disabled={!!buying || !plan.paymentsReady}
                                    className="mt-4 w-full flex items-center justify-center gap-1.5 rounded-xl bg-[#5f1c19] py-2.5 text-sm font-extrabold text-amber-300 disabled:opacity-60">
                                    {buying === s ? <Loader2 size={15} className="animate-spin" /> : <IndianRupee size={15} />}
                                    {on ? `Add a month (₹${plan.priceInr})` : `Buy for ₹${plan.priceInr} / month`}
                                </button>
                            )}
                        </div>
                    );
                })}
            </section>

            {plan && !plan.paymentsReady && !plan.unlimited && plan.role === 'teacher' && (
                <p className="text-sm text-slate-500">Online payment is being set up. To buy a subject now, contact us below.</p>
            )}

            <section className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="font-extrabold text-[#1a0605]">Teach another subject?</p>
                <p className="mt-1 text-sm text-slate-600">Create another account for it with a different email, or contact us for institution plans. To change this account's subject, contact us.</p>
                <div className="mt-3 flex flex-wrap gap-4 text-sm font-bold text-[#5f1c19]">
                    <a href="mailto:hello@manchestertechnologies.in" className="flex items-center gap-1.5"><Mail size={15} /> hello@manchestertechnologies.in</a>
                    <a href="tel:+919036351517" className="flex items-center gap-1.5"><Phone size={15} /> 9036351517</a>
                </div>
                <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-400"><ShieldCheck size={13} /> Payments are handled by Razorpay. We never see your card or UPI details.</p>
            </section>
        </div>
    );
}
