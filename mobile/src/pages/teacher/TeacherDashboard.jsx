/**
 * Teacher workspace. The home screen is the list of question papers (create one, open one, fill each subject).
 * Everything else - grand tests, previous year papers, older papers - is one click away in the side menu.
 */
import { useContext, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { LayoutDashboard, FilePlus2, Database, FolderOpen, Trophy, Archive, Image as ImageIcon, Info, CreditCard } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { PortalShell } from '../admin/admin-dashboard/AdminShell';
import PaperHome from '../../papers/PaperHome';
import SavedPapers from './SavedPapers';
import TemplateCart from './TemplateCart';
import GrandTestList from '../admin/GrandTestList';
import { GrandTestHome } from '../../papers/GrandTests';
import PreviousYearPapers from '../admin/PreviousYearPapers';
import AboutPlans from '../AboutPlans';
import MyPlan from './MyPlan';

const TEACHER_NAV = [
    {
        group: 'Question papers',
        items: [
            { title: 'My papers', path: '/teacher/dashboard', Icon: LayoutDashboard, desc: 'Every paper and how far along it is' },
            { title: 'Create paper', path: '/papers/new', Icon: FilePlus2, desc: 'NEET, JEE, CET or assignment' },
        ],
    },
    {
        group: 'Library',
        items: [
            { title: 'Grand Tests', path: '/teacher/dashboard/grand-tests', Icon: Trophy, desc: 'Official grand tests' },
            { title: 'Previous Year Papers', path: '/teacher/dashboard/previous-year-papers', Icon: Archive, desc: 'Previous years\u2019 papers' },
        ],
    },
    {
        group: 'Account',
        items: [
            { title: 'My plan', path: '/teacher/dashboard/plan', Icon: CreditCard, desc: 'Your subjects, free paper and payments' },
            { title: 'About & Plans', path: '/teacher/dashboard/about', Icon: Info, desc: 'Manchester Technologies, plans and contact' },
        ],
    },
];

const teacherTitleFor = (pathname) => {
    if (pathname.includes('saved-papers')) return 'Older papers';
    if (pathname.includes('grand-tests')) return 'Grand Tests';
    if (pathname.includes('previous-year-papers')) return 'Previous Year Papers';
    if (pathname.includes('/about')) return 'About & Plans';
    if (pathname.includes('/plan')) return 'My plan';
    return 'Question papers';
};

const TeacherDashboard = () => {
    const { user } = useContext(AuthContext);
    const [showTemplateCart, setShowTemplateCart] = useState(false);
    const nav = TEACHER_NAV;

    const cfg = {
        id: 'teacher', home: '/teacher/dashboard', portal: user?.subject ? `Faculty portal · ${user.subject}` : 'Faculty portal', nav, titleFor: teacherTitleFor,
        user: { initials: (user?.name || 'Faculty').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(), name: user?.name || 'Faculty member', sub: user?.subject ? `${user.subject} department` : 'Teacher' },
        actions: [], // a simple menu: papers, grand tests, previous year papers
        topRight: null,
        quickActions: [
            { title: 'Create a paper', desc: 'NEET, JEE, CET or assignment', Icon: FilePlus2, to: '/papers/new' },
        ],
    };

    return (
        <PortalShell cfg={cfg}>
            <Routes>
                <Route path="/" element={<PaperHome />} />
                <Route path="saved-papers" element={<SavedPapers />} />
                <Route path="grand-tests" element={<GrandTestHome />} />
                <Route path="grand-tests/uploaded" element={<GrandTestList />} />
                <Route path="previous-year-papers" element={<GrandTestHome kind="pyq" />} />
                <Route path="previous-year-papers/uploaded" element={<PreviousYearPapers />} />
                <Route path="about" element={<AboutPlans />} />
                <Route path="plan" element={<MyPlan />} />
                <Route path="assignments" element={<Navigate to="/papers/new/ASSIGNMENT" replace />} />
                <Route path="*" element={<Navigate to="/teacher/dashboard" replace />} />
            </Routes>

            {showTemplateCart && (
                <TemplateCart onClose={() => setShowTemplateCart(false)} />
            )}
        </PortalShell>
    );
};

export default TeacherDashboard;
