/**
 * The app's loader: the A B C D bubbles of an OMR answer sheet, filled in with ink one after another (styles in theme.css).
 */
export function OmrBubbles({ size = 26, gap, dark = false, label = 'Loading' }) {
    return (
        <span className={`omr ${dark ? 'omr-dark' : ''}`} role="status" aria-label={label}
            style={{ '--omr-size': `${size}px`, ...(gap ? { '--omr-gap': `${gap}px` } : {}) }}>
            {['A', 'B', 'C', 'D'].map((l, i) => <span key={l} className="omr-b" style={{ '--i': i }} aria-hidden="true">{l}</span>)}
        </span>
    );
}

/** Full-screen loader on ink night, like an answer sheet turned over: ruled lines and the red margin. */
export function FullScreenLoader({ text = 'Opening your workspace' }) {
    return (
        <div className="min-h-screen relative overflow-hidden flex items-center justify-center p-6 bg-[#0f1a33] text-white font-sans"
            style={{ backgroundImage: 'repeating-linear-gradient(180deg, transparent 0 35px, rgba(255,255,255,0.045) 35px 36px)' }}>
            <span className="absolute top-0 bottom-0 left-[12%] w-px bg-[#d7263d]/50" aria-hidden="true" />
            <div className="relative flex flex-col items-center text-center">
                <span className="w-16 h-16 rounded-2xl bg-white p-1.5 shadow-[0_20px_40px_-16px_rgba(0,0,0,0.6)]">
                    <img src="/logo.png" alt="" className="w-full h-full object-contain rounded-xl" />
                </span>
                <p className="mt-5 font-display text-2xl text-white">Manchester Technologies</p>
                <p className="mt-1 text-sm text-white/60">Question paper generator</p>
                <div className="mt-9"><OmrBubbles size={30} gap={14} dark label={text} /></div>
                <p className="mt-5 text-sm font-medium text-white/75">{text}…</p>
            </div>
        </div>
    );
}
