import React, { useEffect, useState } from 'react';
import { ArrowRightIcon, BarChart3, CalendarCheck, DownloadIcon, FolderOpen, GraduationCap, School, Sparkles, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { cn } from '../lib/utils';
import { listAcademicYears, listClassrooms, listStudents, listTerms, type ApiAcademicYear, type ApiClassroom, type ApiStudent, type ApiTerm } from '../lib/api';
import { downloadAssessmentResultsReport, downloadAttendanceReport, downloadClassReport, downloadCompetencyOutcomesReport, downloadConsolidatedReport, downloadPortfolioEvidenceReport, downloadStudentReport } from '../lib/reportsApi';
import { useApp } from '../context/AppContext';
import type { TranslationKey } from '../lib/i18n';

const reports = [
  { title: 'Attendance Report', desc: 'Presence rates by class, month, and student.', icon: CalendarCheck, tone: 'brand', to: '#attendance-report' },
  { title: 'Class Report', desc: 'A printable academic snapshot of each learning community.', icon: School, tone: 'emerald', to: '#class-report' },
  { title: 'Assessment Results Report', desc: 'Published assessment scores and performance summaries.', icon: BarChart3, tone: 'brand', to: '#assessment-results-report' },
  { title: 'Competency Outcomes Report', desc: 'Mastery levels and competency outcomes by learner and class.', icon: TrendingUp, tone: 'emerald', to: '#competency-outcomes-report' },
  { title: 'Portfolio & Evidence Report', desc: 'Portfolio items, artifacts, assessments, and lessons represented in learner work.', icon: FolderOpen, tone: 'warm', to: '#portfolio-evidence-report' },
  { title: 'Consolidated Academic Report', desc: 'One term-level view of academic performance, attendance, competencies, and learner evidence.', icon: BarChart3, tone: 'brand', to: '#consolidated-report' },
  { title: 'Student Progress Report', desc: 'Published assessment, attendance, and competency outcomes.', icon: TrendingUp, tone: 'warm', to: '#student-report' },
  { title: 'AI Narrative Report', desc: 'Warm, growth-focused stories per child.', icon: Sparkles, tone: 'emerald', to: '/ai-reports' },
  { title: 'Performance Analytics', desc: 'Outcomes, trends, and comparisons.', icon: BarChart3, tone: 'brand', to: '/analytics' },
  { title: 'Teacher Report', desc: 'Workload, observations, and grading.', icon: GraduationCap, tone: 'warm', to: '/classes' },
];

const tone: Record<string, string> = {
  brand: 'bg-brand-50 text-brand-600 dark:bg-brand-600/20 dark:text-brand-300',
  emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300',
  warm: 'bg-warm-50 text-warm-600 dark:bg-warm-500/20 dark:text-warm-300',
};

export function Reports() {
  const { role, t } = useApp();
  const [students, setStudents] = useState<ApiStudent[]>([]);
  const [classrooms, setClassrooms] = useState<ApiClassroom[]>([]);
  const [years, setYears] = useState<ApiAcademicYear[]>([]);
  const [terms, setTerms] = useState<ApiTerm[]>([]);
  const [student, setStudent] = useState('');
  const [classroom, setClassroom] = useState('');
  const [attendanceStudent, setAttendanceStudent] = useState('');
  const [attendanceClassroom, setAttendanceClassroom] = useState('');
  const [assessmentStudent, setAssessmentStudent] = useState('');
  const [assessmentClassroom, setAssessmentClassroom] = useState('');
  const [competencyStudent, setCompetencyStudent] = useState('');
  const [competencyClassroom, setCompetencyClassroom] = useState('');
  const [portfolioStudent, setPortfolioStudent] = useState('');
  const [portfolioClassroom, setPortfolioClassroom] = useState('');
  const [consolidatedStudent, setConsolidatedStudent] = useState('');
  const [consolidatedClassroom, setConsolidatedClassroom] = useState('');
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [generatingStudent, setGeneratingStudent] = useState(false);
  const [generatingClass, setGeneratingClass] = useState(false);
  const [generatingAttendance, setGeneratingAttendance] = useState(false);
  const [generatingAssessment, setGeneratingAssessment] = useState(false);
  const [generatingCompetency, setGeneratingCompetency] = useState(false);
  const [generatingPortfolio, setGeneratingPortfolio] = useState(false);
  const [generatingConsolidated, setGeneratingConsolidated] = useState(false);
  const [error, setError] = useState('');
  const [reportError, setReportError] = useState('');

  useEffect(() => {
    if (role === 'student') { setLoading(false); return; }
    Promise.all([listStudents({ isActive: true }), listAcademicYears()])
      .then(([studentData, yearData]) => {
        setStudents(studentData); setYears(yearData);
        if (yearData.length) setYear(yearData.find((item) => item.is_current)?.id || yearData[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('reports.error.options')))
      .finally(() => setLoading(false));
  }, [role]);

  useEffect(() => {
    if (!year) { setTerms([]); setTerm(''); return; }
    listTerms({ academicYear: year })
      .then((data) => { setTerms(data); setTerm((current) => data.some((item) => item.id === current) ? current : (data.find((item) => item.is_current)?.id || data[0]?.id || '')); })
      .catch((err) => setReportError(err instanceof Error ? err.message : t('reports.error.terms')));
  }, [year]);

  useEffect(() => {
    if (role === 'student' || !year) return;
    listClassrooms({ academicYear: year, active: true })
      .then((data) => {
        setClassrooms(data);
        setClassroom((current) => data.some((item) => item.id === current) ? current : '');
        setAttendanceClassroom((current) => data.some((item) => item.id === current) ? current : '');
        setAssessmentClassroom((current) => data.some((item) => item.id === current) ? current : '');
        setCompetencyClassroom((current) => data.some((item) => item.id === current) ? current : '');
        setPortfolioClassroom((current) => data.some((item) => item.id === current) ? current : '');
        setConsolidatedClassroom((current) => data.some((item) => item.id === current) ? current : '');
      })
      .catch((err) => setReportError(err instanceof Error ? err.message : t('reports.error.classes')));
  }, [year, role]);

  const run = async (setter: (value: boolean) => void, action: () => Promise<void>, message: string) => {
    setReportError(''); setter(true);
    try { await action(); } catch (err) { setReportError(err instanceof Error ? err.message : message); }
    finally { setter(false); }
  };
  const generateStudentReport = () => run(setGeneratingStudent, () => downloadStudentReport({ student: role === 'student' ? '' : student, academicYear: year || undefined, term: term || undefined }), t('reports.error.generate'));
  const generateClassReport = () => run(setGeneratingClass, () => downloadClassReport({ classroom, academicYear: year || undefined, term: term || undefined }), t('reports.error.class'));
  const generateAttendanceReport = () => run(setGeneratingAttendance, () => downloadAttendanceReport({ classroom: attendanceClassroom || undefined, student: attendanceStudent || undefined, academicYear: year || undefined, term: term || undefined }), t('reports.error.attendance'));
  const generateAssessmentReport = () => run(setGeneratingAssessment, () => downloadAssessmentResultsReport({ classroom: assessmentClassroom || undefined, student: assessmentStudent || undefined, academicYear: year || undefined, term: term || undefined }), t('reports.error.assessment'));
  const generateCompetencyReport = () => run(setGeneratingCompetency, () => downloadCompetencyOutcomesReport({ classroom: competencyClassroom || undefined, student: competencyStudent || undefined, academicYear: year || undefined, term: term || undefined }), t('reports.error.competency'));
  const generatePortfolioReport = () => run(setGeneratingPortfolio, () => downloadPortfolioEvidenceReport({ classroom: portfolioClassroom || undefined, student: portfolioStudent || undefined, academicYear: year || undefined, term: term || undefined }), t('reports.error.portfolio'));
  const generateConsolidatedReport = () => run(setGeneratingConsolidated, () => downloadConsolidatedReport({ classroom: consolidatedClassroom || undefined, student: consolidatedStudent || undefined, academicYear: year, term }), t('reports.error.consolidated'));

  const sharedFilters = (selectedClass: string, setSelectedClass: (value: string) => void, selectedStudent: string, setSelectedStudent: (value: string) => void) => (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('reports.classLabel')}<select value={selectedClass} onChange={(event) => { setSelectedClass(event.target.value); setSelectedStudent(''); }} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.allClasses')}</option>{classrooms.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.code}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('reports.studentOptional')}<select value={selectedStudent} onChange={(event) => setSelectedStudent(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.allStudents')}</option>{students.map((item) => <option key={item.id} value={item.id}>{item.full_name} — {item.admission_number}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('reports.academicYear')}<select value={year} onChange={(event) => setYear(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.anyYear')}</option>{years.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">{t('reports.term')}<select value={term} onChange={(event) => setTerm(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.anyTerm')}</option>{terms.map((item) => <option key={item.id} value={item.id}>{t('reports.term')} {item.term_number}</option>)}</select></label>
    </div>
  );

  const reportCard = (id: string, title: string, description: string, filters: React.ReactNode, disabled: boolean, generating: boolean, onGenerate: () => void, button: string) => (
    <div id={id} className="mb-8"><Card className="p-5"><div className="flex flex-col gap-1 mb-5"><h2 className="font-display font-bold text-lg text-slate-800 dark:text-slate-100">{title}</h2><p className="text-sm text-slate-500 dark:text-slate-400">{description}</p></div>{filters}{(error || reportError) && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{reportError || error}</p>}<div className="mt-5 flex justify-end"><button type="button" disabled={loading || disabled || generating} onClick={onGenerate} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"><DownloadIcon className="h-4 w-4" />{generating ? t('reports.generating') : button}</button></div></Card></div>
  );

  return <div>
    <PageHeader title={t('reports.title')} description={t('reports.description')} />
    {role !== 'student' && reportCard('attendance-report', t('reports.attendance'), t('reports.attendanceDescription'), sharedFilters(attendanceClassroom, setAttendanceClassroom, attendanceStudent, setAttendanceStudent), !attendanceClassroom && !attendanceStudent, generatingAttendance, generateAttendanceReport, t('reports.generateAttendancePDF'))}
    {reportCard('student-report', t('reports.studentProgress'), t('reports.studentProgressDescription'), role === 'student' ? <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">Your report is generated from your own published records. Use the button below to download it.</div> : <div className="grid grid-cols-1 md:grid-cols-3 gap-4"><label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Student<select value={student} onChange={(event) => setStudent(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.selectStudent')}</option>{students.map((item) => <option key={item.id} value={item.id}>{item.full_name} — {item.admission_number}</option>)}</select></label><label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Academic Year<select value={year} onChange={(event) => setYear(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">Any available year</option>{years.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Term<select value={term} onChange={(event) => setTerm(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">Any term</option>{terms.map((item) => <option key={item.id} value={item.id}>Term {item.term_number}</option>)}</select></label></div>, role !== 'student' && !student, generatingStudent, generateStudentReport, 'Generate PDF')}
    {role !== 'student' && reportCard('class-report', t('reports.class'), t('reports.classDescription'), <div className="grid grid-cols-1 md:grid-cols-3 gap-4"><label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Class<select value={classroom} onChange={(event) => setClassroom(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.selectClass')}</option>{classrooms.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.code}</option>)}</select></label><label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Academic Year<select value={year} onChange={(event) => setYear(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"><option value="">{t('reports.selectYear')}</option>{years.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Term<select value={term} onChange={(event) => setTerm(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 font-normal dark:border-slate-700 dark:text-slate-100"><option value="">{t('reports.selectTerm')}</option>{terms.map((item) => <option key={item.id} value={item.id}>Term {item.term_number}</option>)}</select></label></div>, !classroom, generatingClass, generateClassReport, t('reports.generateClassPDF'))}
    {role !== 'student' && reportCard('assessment-results-report', t('reports.assessment'), t('reports.assessmentDescription'), sharedFilters(assessmentClassroom, setAssessmentClassroom, assessmentStudent, setAssessmentStudent), !assessmentClassroom && !assessmentStudent, generatingAssessment, generateAssessmentReport, t('reports.generateAssessmentPDF'))}
    {role !== 'student' && reportCard('competency-outcomes-report', t('reports.competency'), t('reports.competencyDescription'), sharedFilters(competencyClassroom, setCompetencyClassroom, competencyStudent, setCompetencyStudent), !competencyClassroom && !competencyStudent, generatingCompetency, generateCompetencyReport, t('reports.generateCompetencyPDF'))}
    {role !== 'student' && reportCard('portfolio-evidence-report', t('reports.portfolio'), t('reports.portfolioDescription'), sharedFilters(portfolioClassroom, setPortfolioClassroom, portfolioStudent, setPortfolioStudent), !portfolioClassroom && !portfolioStudent, generatingPortfolio, generatePortfolioReport, t('reports.generatePortfolioPDF'))}
    {role !== 'student' && reportCard('consolidated-report', t('reports.consolidated'), t('reports.consolidatedDescription'), sharedFilters(consolidatedClassroom, setConsolidatedClassroom, consolidatedStudent, setConsolidatedStudent), !year || !term, generatingConsolidated, generateConsolidatedReport, t('reports.generateConsolidatedPDF'))}
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">{reports.filter((report) => !['Student Progress Report','Class Report','Attendance Report','Assessment Results Report','Competency Outcomes Report','Portfolio & Evidence Report','Consolidated Academic Report'].includes(report.title)).map((r) => { const Icon = r.icon; return <Card key={r.title} className="p-5 flex flex-col hover:-translate-y-0.5 transition-transform"><span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl mb-4', tone[r.tone])}><Icon className="h-5 w-5" /></span><h3 className="font-display font-bold text-slate-800 dark:text-slate-100">{t(({ 'Attendance Report': 'reports.attendance', 'Class Report': 'reports.class', 'Assessment Results Report': 'reports.assessment', 'Competency Outcomes Report': 'reports.competency', 'Portfolio & Evidence Report': 'reports.portfolio', 'Consolidated Academic Report': 'reports.consolidated', 'Student Progress Report': 'reports.studentProgress' } as Record<string, TranslationKey>)[r.title] || 'reports.title')}</h3><p className="text-sm text-slate-500 dark:text-slate-400 mt-1 flex-1">{r.desc}</p><div className="flex items-center gap-2 mt-4"><Link to={r.to} className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-600 hover:gap-2 transition-all">Open <ArrowRightIcon className="h-4 w-4" /></Link></div></Card>; })}</div>
  </div>;
}
