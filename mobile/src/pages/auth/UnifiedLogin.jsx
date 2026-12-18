import { useState, useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import { useNavigate, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, ArrowRight, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Notice } from './authFields';
import AuthShell from './AuthShell';
import { SPRING } from '../../ui/motion';

const UnifiedLogin = () => {
    const [formData, setFormData] = useState({ email: '', password: '' });
    const { login, user } = useContext(AuthContext);
    const navigate = useNavigate();
    const notice = useLocation().state?.notice || '';
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    // If already logged in, redirect them
    if (user) {
        if (user.role === 'admin') return <Navigate to="/admin/dashboard" />;
        if (user.role === 'teacher') return <Navigate to="/teacher/dashboard" />;
    }

    const onSubmit = async e => {
        e.preventDefault();
        setError('');
        setIsSubmitting(true);
        try {
            const loggedInUser = await login(formData.email, formData.password);
            if (loggedInUser.role === 'admin') {
                navigate('/admin/dashboard');
            } else if (loggedInUser.role === 'teacher') {
                navigate('/teacher/dashboard');
            }
        } catch (err) {
            setError(err.msg || err.message || 'Invalid email or password. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    const field = 'w-full rounded-2xl border border-slate-200 bg-white/80 py-3.5 pl-12 pr-4 text-sm font-semibold text-slate-800 placeholder:text-slate-400 outline-none focus:border-amber-500';

    return (
        <AuthShell>
                        <h2 className="text-2xl font-extrabold text-[#1a0605]">Welcome back</h2>
                        <p className="mt-1 text-sm text-slate-500 font-medium">Sign in to the question paper portal.</p>

                        {!error && <Notice kind="ok">{notice}</Notice>}
                        {error && (
                            <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} role="alert"
                                className="mt-6 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-3.5 text-xs font-bold text-red-700">
                                <AlertTriangle size={15} className="mt-px shrink-0" /><span>{error}</span>
                            </motion.div>
                        )}

                        <form onSubmit={onSubmit} className="mt-7 space-y-5">
                            <label className="block">
                                <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#1a0605] mb-2">College ID / email</span>
                                <span className="relative block">
                                    <Mail size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input type="email" required autoComplete="username" placeholder="name@example.com" value={formData.email}
                                        onChange={e => setFormData({ ...formData, email: e.target.value })} className={field} />
                                </span>
                            </label>
                            <label className="block">
                                <span className="block text-[11px] font-extrabold uppercase tracking-wider text-[#1a0605] mb-2">Password</span>
                                <span className="relative block">
                                    <Lock size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                                    <input type={showPassword ? 'text' : 'password'} required autoComplete="current-password" placeholder="••••••••" value={formData.password}
                                        onChange={e => setFormData({ ...formData, password: e.target.value })} className={`${field} pr-12`} />
                                    <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700">
                                        {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                                    </button>
                                </span>
                            </label>

                            <motion.button type="submit" disabled={isSubmitting} whileHover={{ y: -2 }} whileTap={{ scale: 0.98 }} transition={SPRING.press}
                                className="group w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#1a0605] to-[#5f1c19] py-4 text-sm font-extrabold uppercase tracking-widest text-amber-400 shadow-xl shadow-blue-950/25 disabled:opacity-70">
                                {isSubmitting ? (
                                    <><span className="w-4 h-4 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" /><span>Signing in…</span></>
                                ) : (
                                    <><span>Sign in</span><ArrowRight size={17} className="group-hover:translate-x-1 transition-transform" /></>
                                )}
                            </motion.button>
                        </form>

                        <div className="mt-5 flex items-center justify-between text-xs font-bold">
                            <Link to="/forgot-password" className="text-slate-500 hover:text-[#5f1c19]">Forgot password?</Link>
                            <Link to="/signup" className="text-[#5f1c19] hover:underline">New teacher? Create an account</Link>
                        </div>

                        <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400"><ShieldCheck size={13} /> Secure sign-in for faculty and administrators</p>
        </AuthShell>
    );
};

export default UnifiedLogin;
