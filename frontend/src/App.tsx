import React from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { Layout } from './components/shell/Layout';
import { Dashboard } from './pages/Dashboard';
import { PlatformDashboard } from './pages/PlatformDashboard';
import { PlatformInstitutions } from './pages/PlatformInstitutions';
import { PlatformInstitutionDetail } from './pages/PlatformInstitutionDetail';
import { PlatformUsers } from './pages/PlatformUsers';
import { PlatformAnalytics } from './pages/PlatformAnalytics';
import { PlatformAuditLogs } from './pages/PlatformAuditLogs';
import { PlatformSettings } from './pages/PlatformSettings';
import { Login } from './pages/Login';
import { Students } from './pages/Students';
import { StudentProfile } from './pages/StudentProfile';
import { Teachers } from './pages/Teachers';
import { Departments } from './pages/Departments';
import { Classes } from './pages/Classes';
import { ClassProfile } from './pages/ClassProfile';
import { Attendance } from './pages/Attendance';
import { Academics } from './pages/Academics';
import { Lessons } from './pages/Lessons';
import { Timetables } from './pages/Timetables';
import { Assessments } from './pages/Assessments';
import { MyGrades } from './pages/MyGrades';
import { Gradebook } from './pages/Gradebook';
import { Evidence } from './pages/Evidence';
import { AIReports } from './pages/AIReports';
import { StudentAIReports } from './pages/StudentAIReports';
import { ParentAIReports } from './pages/ParentAIReports';
import { Parents } from './pages/Parents';
import { Portfolio } from './pages/Portfolio';
import { Calendar } from './pages/Calendar';
import { Communication } from './pages/Communication';
import { Analytics } from './pages/Analytics';
import { Reports } from './pages/Reports';
import { Profile } from './pages/Profile';
import { Settings } from './pages/Settings';

const STAFF = ['admin', 'teacher'] as const;
const PEOPLE = ['admin', 'teacher'] as const;
const LEARNING = ['admin', 'teacher', 'student'] as const;
const ALL = ['admin', 'teacher', 'student'] as const;
const COMMUNITY = ['admin', 'teacher', 'student', 'parent'] as const;
const ASSESSMENT_USERS = ['admin', 'teacher', 'student'] as const;
const STUDENT = ['student'] as const;
const PARENT = ['parent'] as const;
const ADMIN = ['admin'] as const;
const PLATFORM_ADMIN = ['platform_admin'] as const;

function HomeRoute() {
  const { role } = useApp();
  if (role === 'platform_admin') return <Navigate to="/platform/dashboard" replace />;
  return <Dashboard />;
}

export function App() {
  return <AppProvider><BrowserRouter><Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/forbidden" element={<Forbidden />} />
    <Route element={<ProtectedRoute />}><Route element={<Layout />}>
      <Route path="/" element={<HomeRoute />} />

      <Route element={<ProtectedRoute roles={[...PLATFORM_ADMIN]} />}>
        <Route path="/platform/dashboard" element={<PlatformDashboard />} />
        <Route path="/platform/institutions" element={<PlatformInstitutions />} />
        <Route path="/platform/institutions/:id" element={<PlatformInstitutionDetail />} />
        <Route path="/platform/users" element={<PlatformUsers />} />
        <Route path="/platform/analytics" element={<PlatformAnalytics />} />
        <Route path="/platform/audit-logs" element={<PlatformAuditLogs />} />
        <Route path="/platform/settings" element={<PlatformSettings />} />
      </Route>

      <Route element={<ProtectedRoute roles={[...PEOPLE]} />}><Route path="/students" element={<Students />} /><Route path="/students/:id" element={<StudentProfile />} /><Route path="/teachers" element={<Teachers />} /><Route path="/departments" element={<Departments />} /><Route path="/classes" element={<Classes />} /><Route path="/classes/:id" element={<ClassProfile />} /></Route>
      <Route element={<ProtectedRoute roles={[...STAFF]} />}><Route path="/attendance" element={<Attendance />} /><Route path="/lessons" element={<Lessons />} /><Route path="/ai-reports" element={<AIReports />} /><Route path="/parents" element={<Parents />} /><Route path="/analytics" element={<Analytics />} /><Route path="/reports" element={<Reports />} /></Route>
      <Route element={<ProtectedRoute roles={[...ASSESSMENT_USERS]} />}><Route path="/assessments" element={<Assessments />} /></Route>
      <Route element={<ProtectedRoute roles={[...STAFF]} />}><Route path="/gradebook" element={<Gradebook />} /></Route>
      <Route element={<ProtectedRoute roles={[...STUDENT]} />}><Route path="/my-grades" element={<MyGrades />} /></Route>
      <Route element={<ProtectedRoute roles={[...ADMIN]} />}><Route path="/timetables" element={<Timetables />} /></Route>
      <Route element={<ProtectedRoute roles={[...LEARNING]} />}><Route path="/academics" element={<Academics />} /><Route path="/evidence" element={<Evidence />} /></Route>
      <Route element={<ProtectedRoute roles={[...ALL]} />}><Route path="/portfolio" element={<Portfolio />} /><Route path="/calendar" element={<Calendar />} /><Route path="/profile" element={<Profile />} /><Route path="/settings" element={<Settings />} /></Route>
      <Route element={<ProtectedRoute roles={[...COMMUNITY]} />}><Route path="/communication" element={<Communication />} /></Route>
      <Route element={<ProtectedRoute roles={[...STUDENT]} />}><Route path="/my-ai-reports" element={<StudentAIReports />} /></Route>
      <Route element={<ProtectedRoute roles={[...PARENT]} />}><Route path="/learner-reports" element={<ParentAIReports />} /></Route>
      <Route path="*" element={<HomeRoute />} />
    </Route></Route>
  </Routes></BrowserRouter></AppProvider>;
}

function Forbidden() {
  const { t } = useApp();
  return <main className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4"><div className="max-w-md text-center"><p className="text-sm font-bold uppercase tracking-wider text-rose-600">403</p><h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{t('app.accessDenied')}</h1><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{t('app.forbiddenDescription')}</p><a href="/" className="inline-block mt-6 rounded-2xl bg-brand-600 px-5 py-3 text-sm font-bold text-white">{t('app.returnDashboard')}</a></div></main>;
}
