import { createContext, useState, useContext } from 'react';
import { OmrBubbles } from '../ui/OmrLoader';

const LoadingContext = createContext();

export const LoadingProvider = ({ children }) => {
    const [isLoading, setIsLoading] = useState(false);
    const [requestCount, setRequestCount] = useState(0);

    const showLoader = () => {
        setIsLoading(true);
        setRequestCount(prev => prev + 1);
    };

    const hideLoader = () => {
        setRequestCount(prev => {
            const nextCount = Math.max(0, prev - 1);
            if (nextCount === 0) setIsLoading(false);
            return nextCount;
        });
    };

    return (
        <LoadingContext.Provider value={{ showLoader, hideLoader, isLoading }}>
            {/* a light veil with the OMR bubbles while a request runs; it never blocks clicks */}
            {isLoading && (
                <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-white/40 backdrop-blur-[2px] pointer-events-none">
                    <div className="flex flex-col items-center gap-3 rounded-3xl border border-[#1c2421]/10 bg-white px-9 py-6 shadow-[0_24px_48px_-24px_rgba(28, 36, 33,0.4)]">
                        <OmrBubbles size={22} label="Working" />
                        <span className="text-sm font-semibold text-[#1c2421]">Working…</span>
                    </div>
                </div>
            )}
            {children}
        </LoadingContext.Provider>
    );
};

export const useLoading = () => useContext(LoadingContext);
