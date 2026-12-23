import { motion, useReducedMotion } from 'framer-motion';

const FACTS = [
    'Choose chapters and the mix of questions; the paper is filled for you.',
    'Prints on A4 with the answer key and worked solutions.',
    'Your first paper is free. After that, ₹199 a month for your subject.',
];

// A few lines of a real-looking paper, set the way the app prints them.
const SAMPLE = [
    { q: 'A body starts from rest and moves with uniform acceleration of 2 m s⁻². The distance it covers in the third second is', o: ['3 m', '5 m', '9 m', '4 m'] },
    { q: 'The SI unit of the coefficient of viscosity is', o: ['N s m⁻²', 'N m s⁻¹', 'kg m s⁻²', 'N m⁻¹'] },
];

/** A sheet from a printed paper: header, instructions line and two questions, in Times New Roman. */
function PaperSample() {
    return (
        <figure className="bg-white text-[#1c2421] rounded-[3px] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.5)] px-8 py-7" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
            <div className="text-center border-b-2 border-[#1c2421] pb-2.5">
                <p className="text-[15px] font-bold tracking-wide">NEET PRACTICE TEST</p>
                <p className="text-[13px]">Physics &nbsp;|&nbsp; Time: 45 minutes &nbsp;|&nbsp; Maximum marks: 180</p>
            </div>
            <p className="mt-2 text-[12px] italic">Each question carries 4 marks; 1 mark is deducted for a wrong answer.</p>
            <ol className="mt-3 space-y-3 text-[13.5px] leading-snug">
                {SAMPLE.map((item, i) => (
                    <li key={i} className="flex gap-2">
                        <span className="font-bold">{i + 1}.</span>
                        <span>
                            {item.q}
                            <span className="mt-1 grid grid-cols-2 gap-x-6 gap-y-0.5">
                                {item.o.map((o, k) => <span key={k}>({String.fromCharCode(97 + k)}) {o}</span>)}
                            </span>
                        </span>
                    </li>
                ))}
            </ol>
            <figcaption className="sr-only">A sample of a printed question paper</figcaption>
        </figure>
    );
}

/** The sign-in pages' frame: a green panel with a sample paper on wide screens, the form beside it. */
export default function AuthShell({ children }) {
    const still = useReducedMotion();
    return (
        <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] font-sans bg-[#f7f7f5]">
            <aside className="hidden lg:flex flex-col justify-between px-14 py-12 bg-[#1e5741] text-white">
                <div className="flex items-center gap-3">
                    <img src="/logo.png" alt="" className="w-11 h-11 object-contain rounded-md bg-white p-1" />
                    <span className="leading-tight">
                        <span className="block font-display text-[19px]">Manchester Technologies</span>
                        <span className="block text-sm text-white/70">Innovate. Develop. Dominate.</span>
                    </span>
                </div>

                <div className="max-w-[30rem] my-10">
                    <h1 className="font-display text-[2.5rem] leading-[1.15] font-semibold">Question papers for NEET, JEE and CET, ready to print.</h1>
                    <ul className="mt-6 space-y-2 text-[16px] text-white/85 list-disc pl-5 marker:text-[#c9a14a]">
                        {FACTS.map(f => <li key={f}>{f}</li>)}
                    </ul>
                    <div className="mt-10"><PaperSample /></div>
                </div>

                <p className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/70">
                    <a href="mailto:hello@manchestertechnologies.in" className="hover:text-white underline-offset-4 hover:underline">hello@manchestertechnologies.in</a>
                    <a href="tel:+919036351517" className="hover:text-white underline-offset-4 hover:underline">9036351517</a>
                </p>
            </aside>

            <main className="flex items-center justify-center p-5 sm:p-10">
                <motion.div initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }} className="w-full max-w-[420px]">
                    <div className="lg:hidden flex items-center gap-3 mb-6">
                        <img src="/logo.png" alt="Manchester Technologies" className="w-11 h-11 object-contain rounded-md border border-[#e2e5e1] bg-white p-1" />
                        <span className="leading-tight">
                            <span className="block font-display text-xl text-[#1c2421]">Manchester Technologies</span>
                            <span className="block text-sm text-[#56605b]">Question paper generator</span>
                        </span>
                    </div>
                    <div className="rounded-lg bg-white p-7 sm:p-9 border border-[#e2e5e1] shadow-[0_1px_2px_rgba(28,36,33,0.06)]">
                        {children}
                    </div>
                </motion.div>
            </main>
        </div>
    );
}
