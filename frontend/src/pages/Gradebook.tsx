import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { listEvaluations, listSubmissions, type ApiEvaluation, type ApiSubmission } from '../lib/assessmentsApi';

export function Gradebook() {
  const [submissions, setSubmissions] = useState<ApiSubmission[]>([]);
  const [evaluations, setEvaluations] = useState<ApiEvaluation[]>([]);
  const [assessmentFilter, setAssessmentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([listSubmissions(), listEvaluations()])
      .then(([work, grades]) => {
        if (!active) return;
        setSubmissions(work);
        setEvaluations(grades);
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Could not load the gradebook.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const evaluationBySubmission = useMemo(() => new Map(evaluations.map((item) => [item.submission, item] as const)), [evaluations]);
  const assessmentOptions = useMemo(() => Array.from(new Map(submissions.map((item) => [item.assessment, item.assessment_title])).entries()), [submissions]);
  const visible = submissions.filter((item) => {
    const grade = evaluationBySubmission.get(item.id);
    const status = grade?.published ? 'published' : grade ? 'draft' : 'pending';
    return (assessmentFilter === 'all' || item.assessment === assessmentFilter) && (statusFilter === 'all' || status === statusFilter);
  });
  const graded = submissions.filter((item) => evaluationBySubmission.get(item.id)?.published).length;
  const pending = submissions.length - graded;

  return <div>
    <PageHeader title="Gradebook" description="Review learner submissions, marks, feedback and publication status across your assessments." actions={<Link to="/assessments" className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white">Manage assessments</Link>} />
    {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      <Card className="p-5"><p className="text-sm text-slate-500">Submissions</p><p className="mt-1 text-2xl font-bold">{submissions.length}</p></Card>
      <Card className="p-5"><p className="text-sm text-slate-500">Published grades</p><p className="mt-1 text-2xl font-bold text-emerald-600">{graded}</p></Card>
      <Card className="p-5"><p className="text-sm text-slate-500">Awaiting publication / marking</p><p className="mt-1 text-2xl font-bold">{pending}</p></Card>
    </div>
    <Card>
      <CardHeader title="Learner results" subtitle="A submission remains pending until its evaluation is published." />
      <div className="flex flex-wrap gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
        <select aria-label="Filter by assessment" className="min-w-56 rounded-lg border border-slate-200 bg-transparent p-2 text-sm dark:border-slate-700" value={assessmentFilter} onChange={(event) => setAssessmentFilter(event.target.value)}>
          <option value="all">All assessments</option>
          {assessmentOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select>
        <select aria-label="Filter by marking status" className="rounded-lg border border-slate-200 bg-transparent p-2 text-sm dark:border-slate-700" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">All statuses</option><option value="pending">Awaiting marking</option><option value="draft">Draft grade</option><option value="published">Published</option>
        </select>
      </div>
      {loading ? <div className="p-8 text-center text-sm text-slate-500">Loading gradebook…</div> : visible.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">No submissions match these filters.</div> :
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400 dark:border-slate-800"><th className="px-4 py-3">Learner</th><th className="px-4 py-3">Assessment / topic</th><th className="px-4 py-3">Class / term</th><th className="px-4 py-3">Result</th><th className="px-4 py-3">Status</th></tr></thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{visible.map((submission) => {
            const grade = evaluationBySubmission.get(submission.id);
            const published = Boolean(grade?.published);
            return <tr key={submission.id}>
              <td className="px-4 py-4"><p className="font-semibold">{submission.student_name}</p><p className="text-xs text-slate-500">{submission.admission_number}</p></td>
              <td className="px-4 py-4"><p className="font-medium">{submission.assessment_title}</p><p className="text-xs text-slate-500">{submission.subject_name} · {submission.assessment_topic || 'No topic'}</p></td>
              <td className="px-4 py-4"><p>{submission.classroom_name}</p><p className="text-xs text-slate-500">{submission.academic_year_name} · {submission.term_name}</p></td>
              <td className="px-4 py-4">{published ? <><p className="font-semibold">{grade?.total_score ?? '—'} marks</p><p className="text-xs text-slate-500">{grade?.percentage ?? '—'}%</p></> : '—'}</td>
              <td className="px-4 py-4"><Badge tone={published ? 'emerald' : 'warm'}>{published ? 'Published' : grade ? 'Draft grade' : 'Awaiting marking'}</Badge></td>
            </tr>;
          })}</tbody>
        </table></div>}
    </Card>
  </div>;
}
