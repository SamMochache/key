import React, { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { StatCard } from '../components/ui/StatCard';
import { getCurrentUser, listEnrollments, type CurrentUser } from '../lib/api';
import { listLessons, type ApiLesson } from '../lib/lessonsApi';
import {
  createAssessment,
  createCriterionScore,
  createEvaluation,
  createRubric,
  createRubricCriterion,
  listAssessments,
  listEvaluations,
  listSubmissions,
  publishEvaluation,
  requestSubmission,
  updateAssessment,
  updateCriterionScore,
  updateEvaluation,
  updateSubmission,
  type ApiAssessment,
  type ApiEvaluation,
  type ApiSubmission,
} from '../lib/assessmentsApi';
import { listTeachers, type ApiTeacher } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { TranslationKey } from '../lib/i18n';

const types = ['ASSIGNMENT', 'QUIZ', 'PROJECT', 'PRACTICAL', 'PRESENTATION', 'OBSERVATION', 'HOMEWORK', 'PORTFOLIO'];

function formatDate(value: string | null, language: 'en' | 'ko') {
  if (!value) return language === 'ko' ? '마감일 없음' : 'No due date';
  return new Intl.DateTimeFormat(language === 'ko' ? 'ko-KR' : 'en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

function label(value: string, t: (key: TranslationKey) => string) {
  const key = `assessments.type.${value.toLowerCase()}` as TranslationKey;
  const statusKey = `assessments.status.${value.toLowerCase()}` as TranslationKey;
  return t(key) !== key ? t(key) : t(statusKey) !== statusKey ? t(statusKey) : value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function Assessments() {
  const { t, language } = useApp();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [assessments, setAssessments] = useState<ApiAssessment[]>([]);
  const [submissions, setSubmissions] = useState<ApiSubmission[]>([]);
  const [lessons, setLessons] = useState<ApiLesson[]>([]);
  const [teachers, setTeachers] = useState<ApiTeacher[]>([]);
  const [enrollments, setEnrollments] = useState<Awaited<ReturnType<typeof listEnrollments>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedAssessment, setSelectedAssessment] = useState<ApiAssessment | null>(null);
  const [selectedSubmission, setSelectedSubmission] = useState<ApiSubmission | null>(null);
  const [evaluations, setEvaluations] = useState<ApiEvaluation[]>([]);
  const [modal, setModal] = useState<'create' | 'submit' | 'grade' | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState({ title: '', description: '', type: 'ASSIGNMENT', lesson: '', dueDate: '', maximumScore: '100', teacher: '', allowResubmission: false });
  const [assignmentFile, setAssignmentFile] = useState<File | null>(null);
  const [submissionFile, setSubmissionFile] = useState<File | null>(null);
  const [submissionText, setSubmissionText] = useState('');
  const [score, setScore] = useState('');
  const [feedback, setFeedback] = useState('');
  const [narrative, setNarrative] = useState('');

  const isTeacher = user?.role === 'teacher';
  const isAdmin = user?.role === 'admin';
  const isStudent = user?.role === 'student';

  async function load() {
    setLoading(true);
    setError('');
    try {
      const me = await getCurrentUser();
      const [assessmentResult, submissionResult, lessonResult, enrollmentResult] = await Promise.allSettled([
        listAssessments(),
        listSubmissions(),
        listLessons(),
        listEnrollments({ status: 'ENROLLED' }),
      ]);

      if (assessmentResult.status === 'rejected') throw assessmentResult.reason;
      setUser(me);
      setAssessments(assessmentResult.value);
      setSubmissions(submissionResult.status === 'fulfilled' ? submissionResult.value : []);
      setLessons(lessonResult.status === 'fulfilled' ? lessonResult.value : []);
      setEnrollments(enrollmentResult.status === 'fulfilled' ? enrollmentResult.value : []);

      if (me.role === 'admin') setTeachers(await listTeachers({ status: 'ACTIVE' }));
      else setTeachers([]);

      if (lessonResult.status === 'rejected') {
        setError(t('assessments.assessmentsLoadedLessonsError'));
      } else if (submissionResult.status === 'rejected' || enrollmentResult.status === 'rejected') {
        setError(t('assessments.partialLoadError'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assessments.loadError'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [t]);

  const visibleAssessments = useMemo(() => {
    if (!isStudent) return assessments;
    return assessments.filter((a) => a.status === 'PUBLISHED');
  }, [assessments, isStudent]);

  const stats = useMemo(() => ({
    total: assessments.length,
    published: assessments.filter((a) => a.status === 'PUBLISHED').length,
    submissions: submissions.length,
    graded: submissions.filter((s) => s.status === 'GRADED').length,
  }), [assessments, submissions]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!form.lesson || !form.title.trim()) return;
    setSaving(true); setError('');
    try {
      const payload: Record<string, unknown> = {
        lesson_session: form.lesson,
        title: form.title.trim(),
        description: form.description.trim(),
        assessment_type: form.type,
        due_date: form.dueDate || null,
        maximum_score: form.maximumScore ? Number(form.maximumScore) : null,
        allow_resubmission: form.allowResubmission,
      };
      if (isAdmin) payload.teacher = form.teacher;
      let created: ApiAssessment;
      if (assignmentFile) {
        const body = new FormData();
        Object.entries(payload).forEach(([key, value]) => body.append(key, value === null ? '' : String(value)));
        body.append('assignment_file', assignmentFile);
        created = await createAssessment(body);
      } else {
        created = await createAssessment(payload);
      }
      setAssessments((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      setSelectedAssessment(created);
      setModal(null);

      try {
        const rubric = await createRubric({ assessment: created.id, title: `${created.title} Rubric`, description: 'Assessment scoring rubric' });
        await createRubricCriterion({ rubric: rubric.id, title: 'Overall performance', description: 'Demonstrates the expected learning outcome.', maximum_score: Number(form.maximumScore || 100), sequence: 1 });
        const refreshed = await listAssessments();
        setAssessments(refreshed);
        setSelectedAssessment(refreshed.find((a) => a.id === created.id) || created);
        setMessage(t('assessments.createSuccess'));
      } catch (rubricError) {
        setMessage(t('assessments.rubricError', { error: rubricError instanceof Error ? rubricError.message : 'Unknown rubric error' }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('assessments.createError'));
    } finally { setSaving(false); }
  }

  async function publishAssessment(assessment: ApiAssessment) {
    setSaving(true); setError('');
    try {
      await updateAssessment(assessment.id, { status: 'PUBLISHED' });
      setAssessments(await listAssessments());
      setMessage(t('assessments.publishSuccess'));
    } catch (err) { setError(err instanceof Error ? err.message : t('assessments.publishError')); }
    finally { setSaving(false); }
  }

  async function openSubmit(assessment: ApiAssessment) {
    setSelectedAssessment(assessment);
    const existing = submissions.find((s) => s.assessment === assessment.id);
    setSubmissionText(existing?.submission_text || '');
    setSubmissionFile(null);
    setModal('submit');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAssessment) return;
    if (!submissionText.trim() && !submissionFile) {
      setError('Add written work or choose a file before submitting.');
      return;
    }
    const lesson = lessons.find((l) => l.id === selectedAssessment.lesson_session);
    const enrollment = enrollments.find((item) => !lesson || item.classroom === lesson.classroom);
    if (!enrollment) { setError(t('assessments.noEnrollment')); return; }
    setSaving(true); setError('');
    try {
      const existing = submissions.find((s) => s.assessment === selectedAssessment.id);
      if (existing && !selectedAssessment.allow_resubmission) {
        setError(t('assessments.alreadySubmitted'));
        return;
      }
      const body = new FormData();
      body.append('assessment', selectedAssessment.id);
      body.append('enrollment', enrollment.id);
      body.append('submission_text', submissionText.trim());
      if (submissionFile) body.append('submission_file', submissionFile);
      if (existing) await updateSubmission(existing.id, body);
      else await requestSubmission(body);
      setSubmissions(await listSubmissions());
      setModal(null); setMessage(t('assessments.submitSuccess'));
    } catch (err) { setError(err instanceof Error ? err.message : t('assessments.submitError')); }
    finally { setSaving(false); }
  }

  async function openGrade(submission: ApiSubmission) {
    setSelectedSubmission(submission);
    setSelectedAssessment(assessments.find((a) => a.id === submission.assessment) || null);
    setScore(''); setFeedback(''); setNarrative(''); setError('');
    try { setEvaluations(await listEvaluations(submission.id)); } catch { setEvaluations([]); }
    setModal('grade');
  }

  async function handleGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSubmission || !selectedAssessment?.rubric?.criteria?.length) { setError(t('assessments.noRubric')); return; }
    const criterion = selectedAssessment.rubric.criteria[0];
    setSaving(true); setError('');
    try {
      let evaluation = evaluations[0];
      if (!evaluation) evaluation = await createEvaluation({ submission: selectedSubmission.id, narrative_feedback: narrative });
      const existingScore = evaluation.criterion_scores.find((item) => item.criterion === criterion.id);
      if (existingScore) await updateCriterionScore(existingScore.id, { score: Number(score), feedback });
      else await createCriterionScore({ evaluation: evaluation.id, criterion: criterion.id, score: Number(score), feedback });
      await updateEvaluation(evaluation.id, { narrative_feedback: narrative });
      await publishEvaluation(evaluation.id);
      setSubmissions(await listSubmissions());
      setModal(null); setMessage(t('assessments.gradeSuccess'));
    } catch (err) { setError(err instanceof Error ? err.message : t('assessments.gradeError')); }
    finally { setSaving(false); }
  }

  return (
    <div>
      <PageHeader title={t('assessments.title')} description={t('assessments.description')} />

      {error && <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {message && <div className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label={t('assessments.total')} value={stats.total} icon="ClipboardCheck" tone="brand" />
        <StatCard label={t('assessments.published')} value={stats.published} icon="Send" tone="emerald" />
        <StatCard label={t('assessments.submissions')} value={stats.submissions} icon="FileText" tone="warm" />
        <StatCard label={t('assessments.graded')} value={stats.graded} icon="Award" tone="emerald" />
      </div>

      {(isTeacher || isAdmin) && (
        <div className="mb-6 flex justify-end">
          <Button onClick={() => { setForm({ title: '', description: '', type: 'ASSIGNMENT', lesson: lessons[0]?.id || '', dueDate: '', maximumScore: '100', teacher: teachers[0]?.id || '', allowResubmission: false }); setAssignmentFile(null); setModal('create'); }}>{t('assessments.create')}</Button>
        </div>
      )}

      <Card className="overflow-hidden">
        <CardHeader title={isStudent ? t('assessments.available') : t('assessments.register')} subtitle={isStudent ? t('assessments.publishedWork') : t('assessments.registerDescription')} />
        {loading ? <div className="p-8 text-sm text-slate-500">{t('assessments.loading')}</div> : visibleAssessments.length === 0 ? <div className="p-8 text-sm text-slate-500">{t('assessments.none')}</div> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800"><th className="px-5 py-3">{t('assessments.assessment')}</th><th className="px-5 py-3">{t('assessments.type')}</th><th className="px-5 py-3">{t('assessments.due')}</th><th className="px-5 py-3">{t('assessments.status')}</th><th className="px-5 py-3 text-right">{t('assessments.action')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleAssessments.map((a) => {
                  const mine = submissions.find((s) => s.assessment === a.id);
                  return <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-5 py-4"><p className="font-semibold text-slate-800 dark:text-slate-100">{a.title}</p><p className="text-xs text-slate-400">{a.lesson_session_title}</p>{a.assignment_file && <a className="mt-1 inline-block text-xs font-semibold text-brand-600 hover:underline" href={a.assignment_file} target="_blank" rel="noreferrer">Download assignment file</a>}</td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">{label(a.assessment_type, t)}</td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">{formatDate(a.due_date, language)}</td>
                    <td className="px-5 py-4"><Badge tone={a.status === 'PUBLISHED' ? 'emerald' : a.status === 'CLOSED' ? 'warm' : 'brand'}>{label(a.status, t)}{mine ? ` · ${label(mine.status, t)}` : ''}</Badge></td>
                    <td className="px-5 py-4 text-right space-x-2">
                      {isStudent && a.status === 'PUBLISHED' && <Button size="sm" onClick={() => void openSubmit(a)}>{mine ? t('assessments.viewSubmission') : t('assessments.submitWork')}</Button>}
                      {(isTeacher || isAdmin) && a.status === 'DRAFT' && <Button size="sm" onClick={() => void publishAssessment(a)} disabled={saving}>{t('assessments.publish')}</Button>}
                      {(isTeacher || isAdmin) && submissions.filter((s) => s.assessment === a.id).length > 0 && <Button size="sm" variant="secondary" onClick={() => void openGrade(submissions.find((s) => s.assessment === a.id)!)}>{t('assessments.grade')}</Button>}
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {(isTeacher || isAdmin) && submissions.length > 0 && (
        <Card className="mt-6 overflow-hidden"><CardHeader title={t('assessments.recent')} subtitle={t('assessments.selectSubmission')} /><div className="divide-y divide-slate-100 dark:divide-slate-800">{submissions.slice(0, 10).map((s) => <div key={s.id} className="px-5 py-4 flex items-center justify-between gap-4"><div><p className="font-semibold text-slate-800 dark:text-slate-100">{s.student_name}</p><p className="text-xs text-slate-400">{assessments.find((a) => a.id === s.assessment)?.title || t('assessments.assessment')} · {s.admission_number}</p></div><Button size="sm" variant="secondary" onClick={() => void openGrade(s)}>Grade</Button></div>)}</div></Card>
      )}

      {modal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <div className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] overflow-y-auto">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex justify-between"><div><h2 className="font-bold text-lg text-slate-900 dark:text-white">{modal === 'create' ? t('assessments.createTitle') : modal === 'submit' ? t('assessments.submitTitle') : t('assessments.gradeTitle')}</h2><p className="text-sm text-slate-400 mt-1">{modal === 'create' ? t('assessments.attachLesson') : selectedAssessment?.title}</p></div><button className="text-slate-400" onClick={() => setModal(null)}>✕</button></div>
          {modal === 'create' && <form onSubmit={handleCreate} className="p-5 space-y-4"><input required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" placeholder={t('assessments.titlePlaceholder')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /><textarea className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={3} placeholder={t('assessments.descriptionPlaceholder')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /><div className="grid grid-cols-2 gap-3"><select className="rounded-lg border border-slate-200 p-3 bg-transparent" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{types.map((type) => <option key={type} value={type}>{label(type, t)}</option>)}</select><input type="number" min="1" required className="rounded-lg border border-slate-200 p-3 bg-transparent" placeholder={t('assessments.maximumScore')} value={form.maximumScore} onChange={(e) => setForm({ ...form, maximumScore: e.target.value })} /></div><select required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={form.lesson} onChange={(e) => setForm({ ...form, lesson: e.target.value })}><option value="">{t('assessments.selectLesson')}</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.lesson_date} · {l.classroom_name} · {l.subject_name}</option>)}</select>{isAdmin && <select required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })}><option value="">{t('assessments.selectTeacher')}</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>}<input type="date" className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /><label className="block text-sm font-semibold text-slate-600 dark:text-slate-300">Assignment instructions / resource file<input type="file" className="mt-2 block w-full text-sm" onChange={(e) => setAssignmentFile(e.target.files?.[0] || null)} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.allowResubmission} onChange={(e) => setForm({ ...form, allowResubmission: e.target.checked })} />Allow students to resubmit before grading</label><Button type="submit" disabled={saving}>{saving ? t('assessments.creating') : t('assessments.createDraft')}</Button></form>}
          {modal === 'submit' && <form onSubmit={handleSubmit} className="p-5 space-y-4"><div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300">{selectedAssessment?.description || t('assessments.submitBelow')}{selectedAssessment?.assignment_file && <div className="mt-3"><a className="font-semibold text-brand-600 hover:underline" href={selectedAssessment.assignment_file} target="_blank" rel="noreferrer">Download teacher's assignment file</a></div>}</div>{submissions.find((s) => s.assessment === selectedAssessment?.id)?.submission_file && <a className="text-sm font-semibold text-brand-600 hover:underline" href={submissions.find((s) => s.assessment === selectedAssessment?.id)?.submission_file || undefined} target="_blank" rel="noreferrer">View your previous submission file</a>}<textarea className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={8} placeholder={t('assessments.submissionPlaceholder')} value={submissionText} onChange={(e) => setSubmissionText(e.target.value)} /><label className="block text-sm font-semibold text-slate-600 dark:text-slate-300">Upload your completed work<input type="file" className="mt-2 block w-full text-sm" onChange={(e) => setSubmissionFile(e.target.files?.[0] || null)} /></label>{submissionFile && <p className="text-xs text-slate-500">Selected: {submissionFile.name}</p>}<Button type="submit" disabled={saving}>{saving ? t('assessments.submitting') : t('assessments.submitWork')}</Button></form>}
          {modal === 'grade' && <form onSubmit={handleGrade} className="p-5 space-y-4"><div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4"><p className="font-semibold">{selectedSubmission?.student_name}</p><p className="text-sm text-slate-500 mt-2 whitespace-pre-wrap">{selectedSubmission?.submission_text || t('assessments.noText')}</p></div><label className="block text-sm font-semibold">{t('assessments.score')}<input required type="number" min="0" step="0.01" className="mt-1 w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={score} onChange={(e) => setScore(e.target.value)} /></label><textarea className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={3} placeholder={t('assessments.criterionFeedback')} value={feedback} onChange={(e) => setFeedback(e.target.value)} /><textarea className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={4} placeholder={t('assessments.narrativeFeedback')} value={narrative} onChange={(e) => setNarrative(e.target.value)} /><Button type="submit" disabled={saving}>{saving ? t('assessments.publishing') : t('assessments.savePublishGrade')}</Button></form>}
        </div>
      </div>}
    </div>
  );
}
