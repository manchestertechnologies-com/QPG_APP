import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

/** Shared bits of the sign-in, sign-up and password pages. */
export const fieldClass = 'w-full rounded-md border border-[#cfd5d0] bg-white py-2.5 pl-11 pr-4 text-[15px] font-medium text-[#1c2421] placeholder:text-[#8b948f] outline-none focus:bg-white focus:border-[#2b7358]';

export function Field({ label, Icon, children }) {
    return (
        <label className="block">
            <span className="block text-sm font-semibold text-[#1c2421] mb-1.5">{label}</span>
            <span className="relative block">
                {Icon && <Icon size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8b948f] pointer-events-none" />}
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
            className={`mt-5 flex items-start gap-2.5 rounded-md border p-3.5 text-sm font-medium ${good ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-[#b42318]/25 bg-[#fef3f2] text-[#912018]'}`}>
            <Icon size={15} className="mt-px shrink-0" /><span>{children}</span>
        </motion.div>
    );
}

export function SubmitButton({ busy, busyText, children }) {
    return (
        <button type="submit" disabled={busy}
            className="group w-full flex items-center justify-center gap-2 rounded-md bg-[#1e5741] hover:bg-[#174535] py-3 text-[15px] font-semibold text-white disabled:opacity-70">
            {busy ? (<><span className="w-4 h-4 rounded-full border-2 border-white/80 border-t-transparent animate-spin" /><span>{busyText}</span></>) : children}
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
