import { motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';

// The answers marked on the sheet, one per question (0 = A ... 3 = D).
const MARKS = [1, 3, 0, 2, 1, 3];
const FACTS = [
    'Pick chapters and the question mix; the paper fills itself.',
    'Print-ready A4 with the answer key and solutions.',
    'Your first paper is free, then ₹199 a month for your subject.',
];

/** An OMR answer sheet whose bubbles fill in, row by row, and then gets the examiner's stamp. */
function AnswerSheet() {
    const still = useReducedMotion();
    const at = (row) => (still ? 0 : 0.5 + row * 0.32);
    return (
        <div className="relative w-[330px] rotate-[-3deg] rounded-[18px] bg-[#fbfcff] text-[#0f1a33] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.65)] overflow-hidden"
            style={{ backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 39px, rgba(38,57,181,0.12) 39px 40px)' }}>
            <span className="absolute top-0 bottom-0 left-[54px] w-px bg-[#d7263d]/60" aria-hidden="true" />
            <div className="h-20 flex flex-col justify-center pl-[70px] pr-6">
                <span className="font-display text-lg leading-tight">Physics, NEET pattern</span>
                <span className="text-xs font-semibold text-[#4a5470]">45 questions, +4 and −1</span>
            </div>
            <ol className="pb-6">
                {MARKS.map((mark, row) => (
                    <li key={row} className="flex items-center h-10">
                        <span className="w-[54px] text-right pr-3 text-sm font-semibold text-[#4a5470] tabular-nums">{row + 1}</span>
                        <span className="flex gap-3 pl-4">
                            {['A', 'B', 'C', 'D'].map((l, k) => (
                                <span key={l} className="relative w-6 h-6 rounded-full border-[1.5px] border-[#2639b5]/55 grid place-items-center text-[10px] font-bold text-[#2639b5]/70">
                                    {l}
                                    {k === mark && (
                                        <motion.span initial={still ? false : { scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }}
                                            transition={{ delay: at(row), type: 'spring', stiffness: 420, damping: 18 }}
                                            className="absolute inset-[1.5px] rounded-full bg-[radial-gradient(circle_at_35%_30%,#4f6cf0,#1f2f8f_70%)]" />
                                    )}
                                </span>
                            ))}
                        </span>
                    </li>
                ))}
            </ol>
            <motion.div initial={still ? false : { opacity: 0, scale: 1.6, rotate: -18 }} animate={{ opacity: 1, scale: 1, rotate: -12 }}
                transition={{ delay: still ? 0 : at(MARKS.length) + 0.15, type: 'spring', stiffness: 300, damping: 16 }}
                className="absolute right-3 bottom-4 rounded-lg border-2 border-[#d7263d] bg-[#fbfcff]/85 px-2.5 py-1 text-[#d7263d] font-display text-[13px] leading-tight text-center"
                aria-hidden="true">
                Answer key<br />ready
            </motion.div>
        </div>
    );
}

/** The sign-in pages' frame: the answer-sheet panel on wide screens, the form card beside it. */
export default function AuthShell({ children }) {
    return (
        <div className="min-h-screen grid lg:grid-cols-[1.2fr_1fr] 2xl:grid-cols-[1.35fr_1fr] font-sans">
            {/* brand side: ink night with the answer sheet */}
            <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden px-14 py-12 text-white bg-[#0f1a33]"
                style={{ backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 39px, rgba(255,255,255,0.04) 39px 40px)' }}>
                <div className="absolute -top-40 -right-40 w-[520px] h-[520px] rounded-full bg-[#2639b5]/45 blur-[120px]" aria-hidden="true" />
                <div className="relative flex items-center gap-3">
                    <span className="w-11 h-11 rounded-xl bg-white p-1 shadow-lg"><img src="/logo.png" alt="" className="w-full h-full object-contain rounded-lg" /></span>
                    <span className="leading-tight">
                        <span className="block font-display text-lg">Manchester Technologies</span>
                        <span className="block text-sm text-white/60">Innovate. Develop. Dominate.</span>
                    </span>
                </div>

                <div className="relative grid xl:grid-cols-[minmax(0,1fr)_330px] items-center gap-10 my-10">
                    <div className="max-w-md">
                        <h1 className="font-display text-[2.6rem] 2xl:text-[3.2rem] leading-[1.04] tracking-[-0.035em]">
                            Set a NEET, JEE or CET paper in minutes.
                        </h1>
                        <ul className="mt-8 space-y-3.5">
                            {FACTS.map(f => (
                                <li key={f} className="flex gap-3 text-[15px] leading-snug text-white/80">
                                    <span className="mt-0.5 w-5 h-5 shrink-0 rounded-full bg-[#ffc233] text-[#0f1a33] grid place-items-center"><Check size={13} strokeWidth={3} /></span>
                                    {f}
                                </li>
                            ))}
                        </ul>
                    </div>
                    <div className="hidden xl:block"><AnswerSheet /></div>
                </div>

                <p className="relative flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/55">
                    <a href="mailto:hello@manchestertechnologies.in" className="hover:text-white">hello@manchestertechnologies.in</a>
                    <a href="tel:+919036351517" className="hover:text-white">9036351517</a>
                </p>
            </aside>

            {/* form side: answer-sheet paper */}
            <main className="relative flex items-center justify-center p-5 sm:p-10">
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 26 }} className="relative w-full max-w-[440px]">
                    <div className="lg:hidden flex items-center gap-3 mb-7">
                        <span className="w-12 h-12 rounded-xl bg-white p-1 shadow-md ring-1 ring-[#0f1a33]/10"><img src="/logo.png" alt="Manchester Technologies" className="w-full h-full object-contain rounded-lg" /></span>
                        <span className="leading-tight">
                            <span className="block font-display text-xl text-[#0f1a33]">Manchester Technologies</span>
                            <span className="block text-sm text-[#4a5470]">Question paper generator</span>
                        </span>
                    </div>
                    <div className="relative rounded-[24px] bg-white p-7 sm:p-9 border border-[#0f1a33]/10 shadow-[0_30px_60px_-30px_rgba(15,26,51,0.35)]">
                        <span className="absolute top-0 left-9 right-9 h-[3px] rounded-b-full bg-gradient-to-r from-[#2639b5] via-[#3f5ee8] to-[#ffc233]" aria-hidden="true" />
                        {children}
                    </div>
                </motion.div>
            </main>
        </div>
    );
}
