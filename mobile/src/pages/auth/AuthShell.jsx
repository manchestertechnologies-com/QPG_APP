import { motion } from 'framer-motion';
import { Sparkles, FileText, IndianRupee } from 'lucide-react';
import { SPRING } from '../../ui/motion';

/** The sign-in pages' frame: brand panel on the left (wide screens), the card with children on the right. */
export default function AuthShell({ children }) {
    const features = [
        { Icon: Sparkles, title: 'Papers that build themselves', text: 'Pick chapters and a question mix; the balanced paper assembles in seconds.' },
        { Icon: FileText, title: 'Print-ready A4 and answer keys', text: 'Clean typography, solution keys and Word export from one place.' },
        { Icon: IndianRupee, title: '₹199 a month per subject', text: 'Your first paper is free. Unlimited papers for the subjects you choose.' },
    ];

    return (
        <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-[#0d0303] font-sans">
            {/* brand side */}
            <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden p-12 text-white">
                <div className="absolute inset-0 bg-cover bg-center opacity-40 scale-105" style={{ backgroundImage: "url('/campus.webp')" }} aria-hidden="true" />
                <div className="absolute inset-0 bg-gradient-to-br from-[#0d0303]/95 via-[#1a0605]/85 to-[#5f1c19]/70" aria-hidden="true" />
                <div className="absolute -bottom-24 -left-16 w-96 h-96 rounded-full bg-amber-500/20 blur-3xl" aria-hidden="true" />
                <div className="relative flex items-center gap-3">
                    <span className="w-12 h-12 rounded-2xl bg-white p-1 shadow-xl"><img src="/logo.png" alt="" className="w-full h-full object-contain rounded-xl" /></span>
                    <span className="font-black tracking-tight text-lg">Manchester Technologies</span>
                </div>
                <div className="relative max-w-lg">
                    <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={SPRING.soft} className="eyebrow">Innovate. Develop. Dominate.</motion.p>
                    <motion.h1 initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING.soft, delay: 0.05 }} className="mt-3 text-4xl xl:text-5xl font-extrabold leading-[1.08]">
                        Question papers,<br />made effortless.
                    </motion.h1>
                    <ul className="mt-10 space-y-5">
                        {features.map(({ Icon, title, text }, i) => (
                            <motion.li key={title} initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} transition={{ ...SPRING.soft, delay: 0.15 + i * 0.08 }} className="flex gap-4">
                                <span className="w-10 h-10 shrink-0 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-amber-400"><Icon size={19} /></span>
                                <span><span className="block font-bold">{title}</span><span className="block text-sm text-white/60 leading-relaxed">{text}</span></span>
                            </motion.li>
                        ))}
                    </ul>
                </div>
                <p className="relative text-xs text-white/40 font-semibold">© Manchester Technologies</p>
            </aside>

            {/* form side */}
            <main className="relative flex items-center justify-center p-5 sm:p-10 bg-gradient-to-br from-slate-50 to-slate-100">
                <div className="absolute top-0 right-0 w-72 h-72 rounded-full bg-amber-300/25 blur-3xl pointer-events-none" aria-hidden="true" />
                <motion.div initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={SPRING.island} className="relative w-full max-w-md">
                    <div className="lg:hidden text-center mb-8">
                        <span className="inline-block w-16 h-16 rounded-2xl bg-white p-1 shadow-xl ring-2 ring-amber-400/70"><img src="/logo.png" alt="Manchester Technologies" className="w-full h-full object-contain rounded-xl" /></span>
                        <h1 className="mt-4 text-2xl font-black text-[#1a0605]">Manchester Technologies</h1>
                    </div>

                    <div className="rounded-[28px] bg-white/90 backdrop-blur-xl p-8 sm:p-10 shadow-[0_30px_70px_-25px_rgba(42,11,10,0.40)] border border-white">
                        {children}
                    </div>
                </motion.div>
            </main>
        </div>
    );
}
