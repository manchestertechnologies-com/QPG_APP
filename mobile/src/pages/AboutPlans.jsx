import { motion } from 'framer-motion';
import { Info, BadgeIndianRupee, BookOpen, LayoutGrid, Sparkles, Mail, Phone } from 'lucide-react';
import PageShell from '../ui/PageShell';
import { SPRING } from '../ui/motion';

// Company, plan and contact details for Manchester Technologies, shown to admins and teachers (menu: About & Plans).

const CONTACT_EMAIL = 'hello@manchestertechnologies.in';
const CONTACT_PHONE = '9036351517';

const INCLUDED = [
    'User manual and step-by-step guides',
    'Introduction to Manchester Technologies',
    'Company and product overview',
    'Guidance on using the Question Paper Generator',
    'Information about the Manchester Technologies ecosystem',
];

const PRODUCTS = [
    'Question Paper Generator with OCR', 'OMR Evaluation', 'Online CBT Exams', 'Student Performance Analysis',
    'Timetable Generator', 'Exam Management', 'Fee Management', 'Automated Reminders', 'Gate Pass Management',
    'Parent Connect', 'Student Counselling Board', 'Chat Board', 'Stationery Management', 'Customised Tab Services',
];

function Card({ icon: Icon, tone, title, children, delay = 0 }) {
    return (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING.soft, delay }} className="surface p-6 space-y-4">
            <div className="flex items-center gap-3">
                <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${tone}`}><Icon size={20} /></span>
                <h3 className="text-lg font-bold text-[#1c2421]">{title}</h3>
            </div>
            {children}
        </motion.section>
    );
}

export default function AboutPlans() {
    return (
        <PageShell icon={Info} tone="amber" title="About & Plans" subtitle="Manchester Technologies – Question Paper Generator. Create question papers easily. Save time. Simplify examinations.">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card icon={BadgeIndianRupee} tone="bg-emerald-100 text-emerald-700" title="Subscription">
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
                        <p className="text-sm font-semibold text-emerald-800">Individual Subject Plan</p>
                        <p className="mt-1 text-3xl font-black text-[#1c2421]">₹199<span className="text-base font-semibold text-slate-500"> / month per subject</span></p>
                        <p className="mt-2 text-sm text-slate-600">Unlimited question paper generation.</p>
                    </div>
                    <p className="text-sm text-slate-600">For all-subject or customised plans, contact our team.</p>
                </Card>

                <Card icon={BookOpen} tone="bg-indigo-100 text-indigo-700" title="Included with your plan" delay={0.05}>
                    <ul className="space-y-2">
                        {INCLUDED.map(item => (
                            <li key={item} className="flex gap-2 text-sm text-slate-700"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />{item}</li>
                        ))}
                    </ul>
                </Card>

                <Card icon={Sparkles} tone="bg-amber-100 text-amber-700" title="About Manchester Technologies" delay={0.1}>
                    <p className="text-sm text-slate-700">Our mission is to simplify educational management.</p>
                    <p className="text-sm font-black tracking-wide text-[#1c2421]">ONE PLATFORM. MULTIPLE SOLUTIONS. ONE COMPLETE ECOSYSTEM.</p>
                    <p className="text-sm text-slate-600"><span className="font-semibold">Special services:</span> Student Counselling Board for Engineering, Medical, Agriculture and other streams.</p>
                    <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Innovate. Develop. Dominate.</p>
                </Card>

                <Card icon={Mail} tone="bg-sky-100 text-sky-700" title="Contact" delay={0.15}>
                    <a href={`mailto:${CONTACT_EMAIL}`} className="flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline"><Mail size={16} />{CONTACT_EMAIL}</a>
                    <a href={`tel:+91${CONTACT_PHONE}`} className="flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline"><Phone size={16} />{CONTACT_PHONE}</a>
                </Card>
            </div>

            <Card icon={LayoutGrid} tone="bg-rose-100 text-rose-700" title="Other products" delay={0.2}>
                <div className="flex flex-wrap gap-2">
                    {PRODUCTS.map(p => (
                        <span key={p} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">{p}</span>
                    ))}
                </div>
            </Card>
        </PageShell>
    );
}
