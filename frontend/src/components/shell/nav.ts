import type { Role } from '../../lib/types';

export interface NavItem { label: string; to: string; icon: string; roles: Role[]; }
export interface NavGroup { title: string; items: NavItem[]; }
const ALL: Role[] = ['admin', 'teacher', 'student'];
const COMMUNITY: Role[] = ['admin', 'teacher', 'student', 'parent'];
export const navGroups: NavGroup[] = [
  { title: 'Overview', items: [{ label: 'Dashboard', to: '/', icon: 'LayoutDashboard', roles: [...ALL, 'parent'] }] },
  { title: 'People', items: [
    { label: 'Students', to: '/students', icon: 'Users', roles: ['admin', 'teacher'] },
    { label: 'Teachers', to: '/teachers', icon: 'UsersRound', roles: ['admin', 'teacher'] },
    { label: 'Departments', to: '/departments', icon: 'Building2', roles: ['admin'] },
    { label: 'Parents & Guardians', to: '/parents', icon: 'UserRoundCheck', roles: ['admin', 'teacher'] },
    { label: 'Classes', to: '/classes', icon: 'School', roles: ['admin', 'teacher'] },
    { label: 'Attendance', to: '/attendance', icon: 'CalendarCheck', roles: ['admin', 'teacher'] }
  ] },
  { title: 'Learning', items: [
    { label: 'Academics', to: '/academics', icon: 'BookOpen', roles: ['admin', 'teacher', 'student'] },
    { label: 'Lessons', to: '/lessons', icon: 'BookOpenCheck', roles: ['admin', 'teacher'] },
    { label: 'Timetables', to: '/timetables', icon: 'CalendarClock', roles: ['admin'] },
    { label: 'Assessments', to: '/assessments', icon: 'ClipboardCheck', roles: ['admin', 'teacher', 'student'] },
    { label: 'Gradebook', to: '/gradebook', icon: 'GraduationCap', roles: ['admin', 'teacher'] },
    { label: 'My Grades', to: '/my-grades', icon: 'GraduationCap', roles: ['student'] },
    { label: 'Evidence', to: '/evidence', icon: 'Files', roles: ALL },
    { label: 'AI Reports', to: '/ai-reports', icon: 'Sparkles', roles: ['admin', 'teacher'] },
    { label: 'My AI Reports', to: '/my-ai-reports', icon: 'FileText', roles: ['student'] },
    { label: 'Learner Reports', to: '/learner-reports', icon: 'FileText', roles: ['parent'] },
    { label: 'Portfolio', to: '/portfolio', icon: 'FolderHeart', roles: ALL }
  ] },
  { title: 'School Life', items: [
    { label: 'Calendar', to: '/calendar', icon: 'CalendarDays', roles: ALL },
    { label: 'Communication', to: '/communication', icon: 'MessagesSquare', roles: COMMUNITY },
    { label: 'Analytics', to: '/analytics', icon: 'TrendingUp', roles: ['admin', 'teacher'] },
    { label: 'Reports', to: '/reports', icon: 'FileBarChart', roles: ['admin', 'teacher'] }
  ] },
  { title: 'Platform', items: [
    { label: 'Platform Dashboard', to: '/platform/dashboard', icon: 'ShieldCheck', roles: ['platform_admin'] },
    { label: 'Institutions', to: '/platform/institutions', icon: 'Building2', roles: ['platform_admin'] },
    { label: 'Users', to: '/platform/users', icon: 'UsersRound', roles: ['platform_admin'] },
    { label: 'Analytics', to: '/platform/analytics', icon: 'TrendingUp', roles: ['platform_admin'] },
    { label: 'Audit Logs', to: '/platform/audit-logs', icon: 'FileClock', roles: ['platform_admin'] },
    { label: 'Platform Settings', to: '/platform/settings', icon: 'Settings2', roles: ['platform_admin'] }
  ] }
];
