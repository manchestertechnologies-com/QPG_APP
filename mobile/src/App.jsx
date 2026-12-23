import { useEffect, useContext, Suspense, lazy } from 'react';
import { FullScreenLoader } from './ui/OmrLoader';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, AuthContext } from './context/AuthContext';
import { LoadingProvider, useLoading } from './context/LoadingContext';
import { setLoadingCallback } from './api';
import MaintenanceGate from './maintenance/MaintenanceGate';

// Each page is its own chunk: the app used to ship as one ~2 MB script that every lab terminal had to download
// before the first screen could appear.
const UnifiedLogin = lazy(() => import('./pages/auth/UnifiedLogin'));
const SignUp = lazy(() => import('./pages/auth/SignUp'));
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'));
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const TeacherDashboard = lazy(() => import('./pages/teacher/TeacherDashboard'));
// The question-paper screens: create -> paper (one box per subject) -> choose questions -> print
const ChooseKind = lazy(() => import('./papers/CreatePaper').then(m => ({ default: m.ChooseKind })));
const NewPaperDetails = lazy(() => import('./papers/CreatePaper').then(m => ({ default: m.NewPaperDetails })));
const EditPaperDetails = lazy(() => import('./papers/CreatePaper').then(m => ({ default: m.EditPaperDetails })));
const ExamOverview = lazy(() => import('./papers/ExamOverview'));
const SubjectEditor = lazy(() => import('./papers/SubjectEditor'));
const PrintPaper = lazy(() => import('./papers/PrintPaper'));
const GrandTestPrint = lazy(() => import('./papers/GrandTests').then(m => ({ default: m.GrandTestPrint })));
const GrandTestAnalysis = lazy(() => import('./papers/GrandTests').then(m => ({ default: m.GrandTestAnalysis })));

// ── App Loader Linker ────────────────────────────────────────────────────────
const ApiLoaderLinker = ({ children }) => {
    const { showLoader, hideLoader } = useLoading();

    useEffect(() => {
        setLoadingCallback((isLoading) => {
            if (isLoading) showLoader();
            else hideLoader();
        });
        return () => setLoadingCallback(() => {});
    }, [showLoader, hideLoader]);

    return children;
};

const AppLoadingSpinner = () => <FullScreenLoader />;

const ProtectedRoute = ({ children, role }) => {
    const { user, loading } = useContext(AuthContext);
    if (loading) return <AppLoadingSpinner />;
    if (!user) return <Navigate to="/" />;
    const allowed = Array.isArray(role) ? role : (role ? [role] : null);
    if (allowed && !allowed.includes(user.role)) return <Navigate to="/" />;
    return children;
};

const STAFF = ['admin', 'teacher'];
const staff = (el) => <ProtectedRoute role={STAFF}>{el}</ProtectedRoute>;

function App() {
  return (
    <LoadingProvider>
        <AuthProvider>
            <ApiLoaderLinker>
                <MaintenanceGate>
                <Router>
                    <Suspense fallback={<AppLoadingSpinner />}>
                    <Routes>
                        {/* Unified Public Login */}
                        <Route path="/" element={<UnifiedLogin />} />
                        <Route path="/signup" element={<SignUp />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />

                        {/* Admin Routes */}
                        <Route path="/admin/dashboard/*" element={
                            <ProtectedRoute role="admin">
                                <AdminDashboard />
                            </ProtectedRoute>
                        } />
                        <Route path="/admin/create-paper" element={<Navigate to="/papers/new" replace />} />
                        <Route path="/admin/commissioned-exam" element={<Navigate to="/papers/new" replace />} />

                        {/* Teacher Routes */}
                        <Route path="/teacher/dashboard/*" element={
                            <ProtectedRoute role="teacher">
                                <TeacherDashboard />
                            </ProtectedRoute>
                        } />
                        <Route path="/teacher/create-paper" element={<Navigate to="/papers/new" replace />} />
                        <Route path="/teacher/commissioned-exam" element={<Navigate to="/papers/new" replace />} />

                        {/* Question papers (teachers and admin) */}
                        <Route path="/papers/new" element={staff(<ChooseKind />)} />
                        <Route path="/papers/new/:kind" element={staff(<NewPaperDetails />)} />
                        <Route path="/papers/:id" element={staff(<ExamOverview />)} />
                        <Route path="/papers/:id/details" element={staff(<EditPaperDetails />)} />
                        <Route path="/papers/:id/subject/:subject" element={staff(<SubjectEditor />)} />
                        <Route path="/papers/:id/print" element={staff(<PrintPaper />)} />
                        <Route path="/grand-tests/:id/print" element={staff(<GrandTestPrint />)} />
                        <Route path="/grand-tests/:id/analysis" element={staff(<GrandTestAnalysis />)} />
                        <Route path="/pyq/:id/print" element={staff(<GrandTestPrint kind="pyq" />)} />
                        <Route path="/pyq/:id/analysis" element={staff(<GrandTestAnalysis kind="pyq" />)} />


                        {/* Fallback */}
                        <Route path="*" element={<Navigate to="/" />} />
                    </Routes>
                    </Suspense>
                </Router>
                </MaintenanceGate>
            </ApiLoaderLinker>
        </AuthProvider>
    </LoadingProvider>
  );
}

export default App;
