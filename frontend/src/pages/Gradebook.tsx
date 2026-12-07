import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Search, RefreshCw, ClipboardList, CheckCircle2, Clock3, AlertCircle } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { listEnrollments, type ApiEnrollment } from '../lib/api';
import { listAssessments, listSubmissions, listEvaluations, type ApiAssessment, type ApiSubmission, type ApiEvaluation } from '../lib/assessmentsApi';

type GradebookRow = {
  key: string;
  enrollment: ApiEnrollment;
  assessment: ApiAssessment;
  submission?: ApiSubmission;
  evaluation?: ApiEvaluation;
  status: 'missing' | 'submitted' | 'draft' | 'published';
};

export function Gradebook() {
  const [enrollments, setEnrollments] = useState<ApiEnrollment[]>([]);
  const [assessments, setAssessments] = useState<ApiAssessment[]>([]);
  const [submissions, setSubmissions] = useState<ApiSubmission[]>([]);
  const [evaluations, setEvaluations] = useState<ApiEvaluation[]>([]);
  const [classFilter, setClassFilter] = useState('all');
  const [assessmentFilter, setAssessmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  async function load(showRefresh = false) {
    if (showRefresh) setRefreshing(true); else setLoading(true);
    setError('');
    try {
      const [learners, papers, work, grades] = await Promise.all([
        listEnrollments({ status: 'ENROLLED' }),
        listAssessments({ status: 'PUBLISHED' }),
        listSubmissions(),
        listEvaluations(),
      ]);
      setEnrollments(learners);
      setAssessments(papers.filter((item) => item.status === 'PUBLISHED'));
      setSubmissions(work);
      setEvaluations(grades);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the gradebook.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const evaluationBySubmission = useMemo(() => new Map(evaluations.map((item) => [item.submission, item] as const)), [evaluations]);
  const submissionByPair = useMemo(() => new Map(submissions.map((item) => [`${item.enrollment}:${item.assessment}`, item] as const)), [submissions]);
  const classes = useMemo(() => Array.from(new Map(enrollments.map((item) => [item.classroom, item.classroom_name])).entries()).sort((a,b) => a[1].localeCompare(b[1])), [enrollments]);
  const papers = useMemo(() => assessments.filter((item) => classFilter === 'all' || item.classroom_id === classFilter), [assessments, classFilter]);

  const rows = useMemo<GradebookRow[]>(() => {
    const result: GradebookRow[] = [];
    for (const enrollment of enrollments) {
      if (classFilter !== 'all' && enrollment.classroom !== classFilter) continue;
      for (const assessment of papers) {
        if (assessment.classroom_id !== enrollment.classroom) continue;
        if (assessment.academic_year_id !== enrollment.academic_year || assessment.term_id !== enrollment.term) continue;
        const submission = submissionByPair.get(`${enrollment.id}:${assessment.id}`);
        const evaluation = submission ? evaluationBySubmission.get(submission.id) : undefined;
        const status: GradebookRow['status'] = !submission ? 'missing' : evaluation?.published ? 'published' : evaluation ? 'draft' : 'submitted';
        result.push({ key: `${enrollment.id}:${assessment.id}`, enrollment, assessment, submission, evaluation, status });
      }
    }
    return result;
  }, [enrollments, papers, classFilter, submissionByPair, evaluationBySubmission]);

  const visible = useMemo(() => rows.filter((row) => {
    if (assessmentFilter !== 'all' && row.assessment.id !== assessmentFilter) return false;
    if (statusFilter !== 'all' && row.status !== statusFilter) return false;
    const term = search.trim().toLowerCase();
    return !term || [row.enrollment.student_name, row.enrollment.admission_number, row.assessment.title, row.assessment.topic, row.assessment.subject_name].some((value) => value?.toLowerCase().includes(term));
  }).sort((a,b) => a.enrollment.student_name.localeCompare(b.enrollment.student_name) || a.assessment.title.localeCompare(b.assessment.title)), [rows, assessmentFilter, statusFilter, search]);

  const publishedCount = rows.filter((row) => row.status === 'published').length;
  const missingCount = rows.filter((row) => row.status === 'missing').length;
  const markingCount = rows.filter((row) => row.status === 'submitted' || row.status === 'draft').length;
  const average = rows.filter((row) => row.status === 'published' && row.evaluation?.percentage != null);
  const averagePercentage = average.length ? average.reduce((sum,row) => sum + Number(row.evaluation?.percentage || 0),0) / average.length : null;

  function exportCsv() {
    const header = ['Learner','Admission number','Class','Subject','Assessment','Topic','Academic year','Term','Status','Marks','Percentage'];
    const lines = visible.map((row) => [
      row.enrollment.student_name, row.enrollment.admission_number, row.enrollment.classroom_name,
      row.assessment.subject_name, row.assessment.title, row.assessment.topic,
      row.enrollment.academic_year_name, `Term ${row.enrollment.term_number}`,
      row.status, row.evaluation?.total_score ?? '', row.evaluation?.percentage ?? '',
    ]);
    const csv = [header, ...lines].map((line) => line.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = 'key-gradebook.csv'; anchor.click();
    URL.revokeObjectURL(url);
  }

  const statusLabel: Record<GradebookRow['status'], string> = {
    missing: 'Not submitted', submitted: 'Awaiting marking', draft: 'Marking draft', published: 'Published',
  };
  const statusTone: Record<GradebookRow['status'], 'warm' | 'emerald' | 'blue' | 'slate'> = {
    missing: 'warm', submitted: 'blue', draft: 'slate', published: 'emerald',
  };

  return <div>
    <PageHeader title="Academic Gradebook" description="A class-wide view of assessment completion, marking progress and published learner results." actions={<div className="flex gap-2"><button type="button" onClick={() => void load(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold dark:border-slate-700"><RefreshCw size={16} className={refreshing ? 'animate-spin' : ''}/>Refresh</button><button type="button" onClick={exportCsv} disabled={!visible.length} className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Download size={16}/>Export CSV</button></div>} />
    {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm text-slate-500">Learner-assessment records</p><ClipboardList size={18} className="text-slate-400"/></div><p className="mt-2 text-2xl font-bold">{rows.length}</p></Card>
      <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm text-slate-500">Published results</p><CheckCircle2 size={18} className="text-emerald-600"/></div><p className="mt-2 text-2xl font-bold text-emerald-600">{publishedCount}</p></Card>
      <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm text-slate-500">Awaiting marking</p><Clock3 size={18} className="text-blue-600"/></div><p className="mt-2 text-2xl font-bold">{markingCount}</p></Card>
      <Card className="p-5"><div className="flex items-center justify-between"><p className="text-sm text-slate-500">Not submitted</p><AlertCircle size={18} className="text-amber-600"/></div><p className="mt-2 text-2xl font-bold">{missingCount}</p></Card>
    </div>
    <Card className="mb-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-slate-500">Average published percentage</p><p className="mt-1 text-2xl font-bold">{averagePercentage == null ? '—' : `${averagePercentage.toFixed(1)}%`}</p></div><p className="text-xs text-slate-500">Calculated across {average.length} published learner results in the current view</p></div>
    </Card>
    <Card>
      <CardHeader title="Class assessment register" subtitle="Missing submissions are included for enrolled learners. Draft marks remain hidden from learners until published." />
      <div className="grid grid-cols-1 gap-3 border-b border-slate-100 p-4 dark:border-slate-800 md:grid-cols-2 xl:grid-cols-4">
        <select aria-label="Filter by class" className="rounded-lg border border-slate-200 bg-transparent p-2 text-sm dark:border-slate-700" value={classFilter} onChange={(e) => { setClassFilter(e.target.value); setAssessmentFilter('all'); }}><option value="all">All classes</option>{classes.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select>
        <select aria-label="Filter by assessment" className="rounded-lg border border-slate-200 bg-transparent p-2 text-sm dark:border-slate-700" value={assessmentFilter} onChange={(e) => setAssessmentFilter(e.target.value)}><option value="all">All assessments</option>{papers.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.subject_name}</option>)}</select>
        <select aria-label="Filter by status" className="rounded-lg border border-slate-200 bg-transparent p-2 text-sm dark:border-slate-700" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All statuses</option><option value="missing">Not submitted</option><option value="submitted">Awaiting marking</option><option value="draft">Marking draft</option><option value="published">Published</option></select>
        <div className="relative"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><input aria-label="Search learner or assessment" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search learner or assessment…" className="w-full rounded-lg border border-slate-200 bg-transparent py-2 pl-9 pr-3 text-sm dark:border-slate-700"/></div>
      </div>
      {loading ? <div className="p-10 text-center text-sm text-slate-500">Loading academic gradebook…</div> : visible.length === 0 ? <div className="p-10 text-center text-sm text-slate-500">No learner-assessment records match these filters. Check that published assessments and active enrollments exist for the same class, year and term.</div> :
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400 dark:border-slate-800"><th className="px-4 py-3">Learner</th><th className="px-4 py-3">Assessment / subject</th><th className="px-4 py-3">Topic / term</th><th className="px-4 py-3">Result</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead>
        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{visible.map((row) => <tr key={row.key}>
          <td className="px-4 py-4"><p className="font-semibold">{row.enrollment.student_name}</p><p className="text-xs text-slate-500">{row.enrollment.admission_number}</p></td>
          <td className="px-4 py-4"><p className="font-medium">{row.assessment.title}</p><p className="text-xs text-slate-500">{row.assessment.subject_name}</p></td>
          <td className="px-4 py-4"><p>{row.assessment.topic || '—'}</p><p className="text-xs text-slate-500">{row.enrollment.academic_year_name} · Term {row.enrollment.term_number}</p></td>
          <td className="px-4 py-4">{row.status === 'published' ? <><p className="font-semibold">{row.evaluation?.total_score ?? '—'} marks</p><p className="text-xs text-slate-500">{row.evaluation?.percentage ?? '—'}%</p></> : row.status === 'missing' ? '—' : 'Awaiting publication'}</td>
          <td className="px-4 py-4"><Badge tone={statusTone[row.status]}>{statusLabel[row.status]}</Badge></td>
          <td className="px-4 py-4">{row.submission ? <Link to="/assessments" className="font-semibold text-brand-600 hover:underline">Open marking</Link> : <span className="text-xs text-slate-400">No submission</span>}</td>
        </tr>)}</tbody>
      </table></div>}
      <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500 dark:border-slate-800">Showing {visible.length} of {rows.length} learner-assessment records.</div>
    </Card>
    <div className="mt-5 flex justify-end"><Link to="/assessments" className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold dark:border-slate-700">Manage assessments</Link></div>
  </div>;
}
