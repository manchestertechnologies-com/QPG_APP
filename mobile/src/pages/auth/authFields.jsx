import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

/** Shared bits of the sign-in, sign-up and password pages. */
export const fieldClass = 'w-full rounded-2xl border border-slate-200 bg-white/80 py-3.5 pl-12 pr-4 text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:border-amber-500';

export function Field({ label, Icon, children }) {
    return (
        <label className="block">
            <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#1a0605] mb-2">{label}</span>
            <span className="relative block">
                {Icon && <Icon size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />}
                {children}
            </span>
        </label>
    );
}

export function Notice({ kind = 'error', children }) {
    if (!children) return null;
    const good = kind === 'ok';
    const Icon = good ? CheckCircle2 : AlertTriangle;
    return (
        <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} role={good ? 'status' : 'alert'}
            className={`mt-6 flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs font-bold ${good ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
            <Icon size={15} className="mt-px shrink-0" /><span>{children}</span>
        </motion.div>
    );
}

export function SubmitButton({ busy, busyText, children }) {
    return (
        <button type="submit" disabled={busy}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#1a0605] to-[#5f1c19] py-4 text-sm font-extrabold uppercase tracking-widest text-amber-400 shadow-xl disabled:opacity-70">
            {busy ? (<><span className="w-4 h-4 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" /><span>{busyText}</span></>) : children}
        </button>
    );
}

/** The message of a failed request, in words a teacher can act on. */
export function errorText(err, fallback = 'Something went wrong. Please try again.') {
    if (!err) return fallback;
    if (err.response && err.response.data && err.response.data.msg) return err.response.data.msg;
    if (!err.response) return 'The server is starting up. Please wait a few seconds and try again.';
    return fallback;
}
