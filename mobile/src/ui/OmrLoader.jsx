/**
 * The app's loader: a plain ring that turns (styles in theme.css, .omr). The name is kept so existing screens need no change.
 */
export function OmrBubbles({ size = 26, dark = false, label = 'Loading' }) {
    return <span className={`omr ${dark ? 'omr-dark' : ''}`} role="status" aria-label={label} style={{ '--omr-size': `${size}px` }} />;
}

/** Full-screen loader: the logo and name on a plain page, with the ring underneath. */
export function FullScreenLoader({ text = 'Opening your workspace' }) {
    return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[#f7f7f5] font-sans">
            <div className="flex flex-col items-center text-center">
                <img src="/logo.png" alt="" className="w-14 h-14 object-contain rounded-md border border-[#e2e5e1] bg-white p-1" />
                <p className="mt-4 font-display text-[22px] text-[#1c2421]">Manchester Technologies</p>
                <p className="text-sm text-[#56605b]">Question paper generator</p>
                <div className="mt-8"><OmrBubbles size={24} label={text} /></div>
                <p className="mt-3 text-sm text-[#56605b]">{text}…</p>
            </div>
        </div>
    );
}
