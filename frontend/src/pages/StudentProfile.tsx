import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { MouseEvent } from 'react';
import { useApp } from '../context/AppContext';
import { StudentProfile as LegacyStudentProfile } from './StudentProfileLegacy';

const TAB_NAMES = new Set([
  'Overview', 'Enrollment', 'Attendance', 'Assessments', 'Assignments',
  'Behaviour', 'Portfolio', 'Teacher Notes', 'AI Reports',
]);

const tabSlug = (label: string) => label.toLowerCase().replace(/\s+/g, '-');
const TAB_LABEL_KEYS: Record<string, any> = { Overview: 'studentProfile.tab.overview', Enrollment: 'studentProfile.tab.enrollment', Attendance: 'studentProfile.tab.attendance', Assessments: 'studentProfile.tab.assessments', Assignments: 'studentProfile.tab.assignments', Behaviour: 'studentProfile.tab.behaviour', Portfolio: 'studentProfile.tab.portfolio', 'Teacher Notes': 'studentProfile.tab.teacherNotes', 'AI Reports': 'studentProfile.tab.aiReports' };

export function StudentProfile() {
  const { t } = useApp();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const tab = new URLSearchParams(location.search).get('tab');
    if (!tab) return;

    const expected = [...TAB_NAMES].find((name) => tabSlug(name) === tab);
    if (!expected) return;

    let attempts = 0;
    const interval = window.setInterval(() => {
      const button = [...document.querySelectorAll('button')]
        .find((element) => element.textContent?.trim() === t(TAB_LABEL_KEYS[expected])) as HTMLButtonElement | undefined;
      if (button) {
        button.click();
        window.clearInterval(interval);
      } else if (++attempts >= 40) {
        window.clearInterval(interval);
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [location.search, t]);

  const handleTabClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    const button = target?.closest('button');
    const label = button?.textContent?.trim() || '';
    const canonical = [...TAB_NAMES].find((name) => t(TAB_LABEL_KEYS[name]) === label);
    if (!canonical) return;

    const params = new URLSearchParams(location.search);
    if (canonical === 'Overview') params.delete('tab');
    else params.set('tab', tabSlug(canonical));
    navigate({ pathname: location.pathname, search: params.toString() ? `?${params.toString()}` : '' }, { replace: true });
  };

  return (
    <div onClickCapture={handleTabClick}>
      <LegacyStudentProfile />
    </div>
  );
}
