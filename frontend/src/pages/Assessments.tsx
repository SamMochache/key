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
  createAssessmentQuestion,
  createQuestionScore,
  createAssessmentSection,
  createCriterionScore,
  createEvaluation,
  createRubric,
  createRubricCriterion,
  listAssessments,
  listAssessmentQuestions,
  listQuestionScores,
  listEvaluations,
  listSubmissions,
  publishEvaluation,
  requestSubmission,
  updateAssessment,
  updateCriterionScore,
  updateEvaluation,
  updateQuestionScore,
  updateSubmission,
  type ApiAssessment,
  type ApiQuestion,
  type ApiQuestionScore,
  type ApiEvaluation,
  type ApiSubmission,
} from '../lib/assessmentsApi';
import { listTeachers, type ApiTeacher } from '../lib/api';
import { useApp } from '../context/AppContext';
import type { TranslationKey } from '../lib/i18n';

const types = ['ASSIGNMENT', 'QUIZ', 'EXAM', 'PROJECT', 'PRACTICAL', 'PRESENTATION', 'OBSERVATION', 'HOMEWORK', 'PORTFOLIO'];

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
  const [form, setForm] = useState({ title: '', topic: '', description: '', type: 'ASSIGNMENT', lesson: '', dueDate: '', maximumScore: '100', teacher: '', allowResubmission: false });
  const [assignmentFile, setAssignmentFile] = useState<File | null>(null);
  const [submissionFile, setSubmissionFile] = useState<File | null>(null);
  const [quizQuestions, setQuizQuestions] = useState([{ prompt: '', options: ['', '', '', ''], correctOption: 0, points: '1' }]);
  const [examSections, setExamSections] = useState([{ title: 'Section A', instructions: '' }]);
  const [examQuestions, setExamQuestions] = useState([{ prompt: '', type: 'MULTIPLE_CHOICE' as const, options: ['', '', '', ''], correctOption: 0, points: '1', sectionIndex: 0, expectedAnswer: '' }]);
  const [rubricCriteria, setRubricCriteria] = useState([{ title: 'Overall performance', description: 'Demonstrates the expected learning outcome.', maximumScore: '100' }]);
  const [questions, setQuestions] = useState<ApiQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [examAnswers, setExamAnswers] = useState<Record<string, number | string>>({});
  const [questionMarks, setQuestionMarks] = useState<Record<string, string>>({});
  const [questionFeedback, setQuestionFeedback] = useState<Record<string, string>>({});
  const [savedQuestionScores, setSavedQuestionScores] = useState<ApiQuestionScore[]>([]);
  const [submissionText, setSubmissionText] = useState('');
  const [criterionScores, setCriterionScores] = useState<Record<string, string>>({});
  const [criterionFeedback, setCriterionFeedback] = useState<Record<string, string>>({});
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
    if (!['QUIZ', 'EXAM'].includes(form.type) && (!rubricCriteria.length || rubricCriteria.some((item) => !item.title.trim() || !Number.isFinite(Number(item.maximumScore)) || Number(item.maximumScore) <= 0) || Math.abs(rubricCriteria.reduce((sum, item) => sum + Number(item.maximumScore || 0), 0) - Number(form.maximumScore || 0)) > 0.001)) {
      setError('Complete every marking criterion and ensure their maximum marks add up to the assessment maximum.');
      return;
    }
    if (form.type === 'EXAM' && (!examSections.length || examSections.some((section) => !section.title.trim()) || !examQuestions.length || examQuestions.some((question) => !question.prompt.trim() || !Number.isFinite(Number(question.points)) || Number(question.points) <= 0 || (question.type === 'MULTIPLE_CHOICE' && question.options.some((option) => !option.trim())) || question.sectionIndex < 0 || question.sectionIndex >= examSections.length) || Math.abs(examQuestions.reduce((total, question) => total + Number(question.points || 0), 0) - Number(form.maximumScore || 0)) > 0.001)) {
      setError('Add valid examination sections and questions, and make the question marks add up to the examination maximum.');
      return;
    }
    if (form.type === 'QUIZ' && (!quizQuestions.length || quizQuestions.some((question) => !question.prompt.trim() || question.options.some((option) => !option.trim()) || !Number.isFinite(Number(question.points)) || Number(question.points) <= 0))) {
      setError(language === 'ko' ? '퀴즈 질문과 네 개의 선택지를 입력해 주세요.' : 'Add at least one quiz question and complete all four options before creating the assessment.');
      return;
    }
    setSaving(true); setError('');
    try {
      const payload: Record<string, unknown> = {
        lesson_session: form.lesson,
        title: form.title.trim(),
        topic: form.topic.trim(),
        description: form.description.trim(),
        assessment_type: form.type,
        due_date: form.dueDate || null,
        maximum_score: form.type === 'QUIZ' ? quizQuestions.reduce((total, question) => total + Number(question.points || 0), 0) : (form.maximumScore ? Number(form.maximumScore) : null),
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
        if (form.type === 'QUIZ') {
          const validQuestions = quizQuestions;
          if (!validQuestions.length) throw new Error(language === 'ko' ? '질문을 하나 이상 추가해 주세요.' : 'Add at least one question.');
          for (let index = 0; index < validQuestions.length; index += 1) {
            const question = validQuestions[index];
            await createAssessmentQuestion({
              assessment: created.id, prompt: question.prompt.trim(),
              options: question.options.map((option) => option.trim()),
              correct_option_index: question.correctOption, question_type: 'MULTIPLE_CHOICE',
              points: Number(question.points || 1), sequence: index + 1,
            });
          }
          setMessage(language === 'ko' ? '퀴즈가 생성되었습니다. 제출물은 자동 채점됩니다.' : 'Quiz created. Student answers will be graded automatically.');
        } else if (form.type === 'EXAM') {
          const createdSections = [];
          for (let index = 0; index < examSections.length; index += 1) {
            const section = examSections[index];
            createdSections.push(await createAssessmentSection({ assessment: created.id, title: section.title.trim(), instructions: section.instructions.trim(), sequence: index + 1 }));
          }
          for (let index = 0; index < examQuestions.length; index += 1) {
            const question = examQuestions[index];
            await createAssessmentQuestion({
              assessment: created.id, section: createdSections[question.sectionIndex].id,
              prompt: question.prompt.trim(), question_type: question.type,
              options: question.type === 'MULTIPLE_CHOICE' ? question.options.map((option) => option.trim()) : question.type === 'TRUE_FALSE' ? ['True', 'False'] : [],
              correct_option_index: ['MULTIPLE_CHOICE', 'TRUE_FALSE'].includes(question.type) ? question.correctOption : null,
              expected_answer: question.expectedAnswer.trim(),
              points: Number(question.points), sequence: index + 1,
            });
          }
          setMessage('Examination paper created with sections and questions.');
        } else {
          const rubric = await createRubric({ assessment: created.id, title: `${created.title} Marking Rubric`, description: 'Teacher marking criteria' });
          for (let index = 0; index < rubricCriteria.length; index += 1) {
            const criterion = rubricCriteria[index];
            await createRubricCriterion({ rubric: rubric.id, title: criterion.title.trim(), description: criterion.description.trim(), maximum_score: Number(criterion.maximumScore), sequence: index + 1 });
          }
          setMessage(t('assessments.createSuccess'));
        }
        const refreshed = await listAssessments();
        setAssessments(refreshed);
        setSelectedAssessment(refreshed.find((a) => a.id === created.id) || created);
      } catch (setupError) {
        setMessage(setupError instanceof Error ? setupError.message : t('assessments.rubricError', { error: 'Unknown setup error' }));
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
    setQuizAnswers({});
    setExamAnswers(existing?.answers || {});
    if (['QUIZ', 'EXAM'].includes(assessment.assessment_type)) {
      try { setQuestions(await listAssessmentQuestions(assessment.id)); }
      catch (err) { setError(err instanceof Error ? err.message : 'Unable to load assessment questions.'); setQuestions([]); }
    } else setQuestions([]);
    setModal('submit');
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAssessment) return;
    if (selectedAssessment.assessment_type === 'QUIZ' && questions.some((question) => quizAnswers[question.id] === undefined)) {
      setError(language === 'ko' ? '모든 질문에 답해 주세요.' : 'Please answer every quiz question.');
      return;
    }
    if (selectedAssessment.assessment_type === 'EXAM' && questions.some((question) => examAnswers[question.id] === undefined || String(examAnswers[question.id]).trim() === '')) {
      setError('Please answer every examination question before submitting.');
      return;
    }
    if (!['QUIZ', 'EXAM'].includes(selectedAssessment.assessment_type) && !submissionText.trim() && !submissionFile) {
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
      if (selectedAssessment.assessment_type === 'QUIZ') body.append('answers', JSON.stringify(quizAnswers));
      if (selectedAssessment.assessment_type === 'EXAM') body.append('answers', JSON.stringify(examAnswers));
      if (existing) await updateSubmission(existing.id, body);
      else await requestSubmission(body);
      setSubmissions(await listSubmissions());
      setModal(null); setMessage(t('assessments.submitSuccess'));
    } catch (err) { setError(err instanceof Error ? err.message : t('assessments.submitError')); }
    finally { setSaving(false); }
  }

  async function openGrade(submission: ApiSubmission) {
    setSelectedSubmission(submission);
    const assessment = assessments.find((a) => a.id === submission.assessment) || null;
    setSelectedAssessment(assessment);
    setNarrative('');
    setError('');
    try {
      const existing = await listEvaluations(submission.id);
      setEvaluations(existing);
      const evaluation = existing[0];
      setNarrative(evaluation?.narrative_feedback || '');
      setCriterionScores(Object.fromEntries((evaluation?.criterion_scores || []).map((item) => [item.criterion, String(item.score ?? '')])));
      setCriterionFeedback(Object.fromEntries((evaluation?.criterion_scores || []).map((item) => [item.criterion, item.feedback || ''])));
      if (assessment?.assessment_type === 'EXAM') {
        const [paperQuestions, scores] = await Promise.all([
          listAssessmentQuestions(assessment.id),
          listQuestionScores(submission.id),
        ]);
        setQuestions(paperQuestions);
        setSavedQuestionScores(scores);
        setQuestionMarks(Object.fromEntries(scores.map((item) => [item.question, String(item.score)])));
        setQuestionFeedback(Object.fromEntries(scores.map((item) => [item.question, item.feedback || ''])));
      } else {
        setQuestions([]);
        setSavedQuestionScores([]);
        setQuestionMarks({});
        setQuestionFeedback({});
      }
    } catch (err) {
      setEvaluations([]);
      setCriterionScores({});
      setCriterionFeedback({});
      setQuestions([]);
      setSavedQuestionScores([]);
      setQuestionMarks({});
      setQuestionFeedback({});
      setError(err instanceof Error ? err.message : 'Unable to load marking records.');
    }
    setModal('grade');
  }

  async function saveGrade(publish: boolean) {
    if (selectedAssessment?.assessment_type === 'EXAM') {
      if (!selectedSubmission) return;
      const missing = questions.filter((question) => questionMarks[question.id] === undefined || questionMarks[question.id].trim() === '');
      if (publish && missing.length) { setError('Mark every examination question before publishing.'); return; }
      const invalid = questions.find((question) => {
        const value = questionMarks[question.id];
        return value !== undefined && value.trim() !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > Number(question.points));
      });
      if (invalid) { setError(`The mark for question ${invalid.sequence} must be between 0 and ${invalid.points}.`); return; }
      setSaving(true); setError('');
      try {
        let evaluation = evaluations[0];
        if (!evaluation) evaluation = await createEvaluation({ submission: selectedSubmission.id, narrative_feedback: narrative });
        for (const question of questions) {
          const value = questionMarks[question.id];
          if (value === undefined || value.trim() === '') continue;
          const existingScore = savedQuestionScores.find((item) => item.question === question.id);
          const payload = { score: Number(value), feedback: questionFeedback[question.id] || '' };
          if (existingScore) await updateQuestionScore(existingScore.id, payload);
          else {
            const created = await createQuestionScore({ submission: selectedSubmission.id, question: question.id, ...payload });
            setSavedQuestionScores((current) => [...current, created]);
          }
        }
        await updateEvaluation(evaluation.id, { narrative_feedback: narrative });
        if (publish) await publishEvaluation(evaluation.id);
        setEvaluations(await listEvaluations(selectedSubmission.id));
        setSubmissions(await listSubmissions());
        setModal(null);
        setMessage(publish ? 'Examination result published.' : 'Examination marking draft saved. Learners cannot see it yet.');
      } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save examination marks.'); }
      finally { setSaving(false); }
      return;
    }
    const criteria = selectedAssessment?.rubric?.criteria || [];
    if (!selectedSubmission || !criteria.length) { setError(t('assessments.noRubric')); return; }
    if (publish && criteria.some((criterion) => criterionScores[criterion.id] === undefined || criterionScores[criterion.id].trim() === '')) {
      setError('Enter a mark for every criterion before publishing. You can save an incomplete marking draft.');
      return;
    }
    const invalid = criteria.find((criterion) => {
      const value = criterionScores[criterion.id];
      return value !== undefined && value.trim() !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > Number(criterion.maximum_score));
    });
    if (invalid) { setError(`The mark for “${invalid.title}” must be between 0 and ${invalid.maximum_score}.`); return; }
    setSaving(true); setError('');
    try {
      let evaluation = evaluations[0];
      if (!evaluation) evaluation = await createEvaluation({ submission: selectedSubmission.id, narrative_feedback: narrative });
      for (const criterion of criteria) {
        const value = criterionScores[criterion.id];
        if (value === undefined || value.trim() === '') continue;
        const existingScore = evaluation.criterion_scores.find((item) => item.criterion === criterion.id);
        const payload = { score: Number(value), feedback: criterionFeedback[criterion.id] || '' };
        if (existingScore) await updateCriterionScore(existingScore.id, payload);
        else await createCriterionScore({ evaluation: evaluation.id, criterion: criterion.id, ...payload });
      }
      await updateEvaluation(evaluation.id, { narrative_feedback: narrative });
      if (publish) await publishEvaluation(evaluation.id);
      setEvaluations(await listEvaluations(selectedSubmission.id));
      setSubmissions(await listSubmissions());
      setModal(null);
      setMessage(publish ? t('assessments.gradeSuccess') : 'Marking draft saved. It is not visible to learners until published.');
    } catch (err) { setError(err instanceof Error ? err.message : t('assessments.gradeError')); }
    finally { setSaving(false); }
  }

  async function handleGrade(e: React.FormEvent) {
    e.preventDefault();
    await saveGrade(true);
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
          <Button onClick={() => { setForm({ title: '', topic: '', description: '', type: 'ASSIGNMENT', lesson: lessons[0]?.id || '', dueDate: '', maximumScore: '100', teacher: teachers[0]?.id || '', allowResubmission: false }); setAssignmentFile(null); setQuizQuestions([{ prompt: '', options: ['', '', '', ''], correctOption: 0, points: '1' }]); setExamSections([{ title: 'Section A', instructions: '' }]); setExamQuestions([{ prompt: '', type: 'MULTIPLE_CHOICE', options: ['', '', '', ''], correctOption: 0, points: '1', sectionIndex: 0, expectedAnswer: '' }]); setRubricCriteria([{ title: 'Overall performance', description: 'Demonstrates the expected learning outcome.', maximumScore: '100' }]); setModal('create'); }}>{t('assessments.create')}</Button>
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
                    <td className="px-5 py-4"><p className="font-semibold text-slate-800 dark:text-slate-100">{a.title}</p><p className="text-xs text-slate-400">{a.subject_name}{a.topic ? ` · ${a.topic}` : ''} · {a.lesson_session_title}</p>{a.assignment_file && <a className="mt-1 inline-block text-xs font-semibold text-brand-600 hover:underline" href={a.assignment_file} target="_blank" rel="noreferrer">Download assignment file</a>}</td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">{label(a.assessment_type, t)}</td>
                    <td className="px-5 py-4 text-slate-600 dark:text-slate-300">{formatDate(a.due_date, language)}</td>
                    <td className="px-5 py-4"><Badge tone={a.status === 'PUBLISHED' ? 'emerald' : a.status === 'CLOSED' ? 'warm' : 'brand'}>{label(a.status, t)}{mine ? ` · ${label(mine.status, t)}${mine.auto_graded ? ` · ${mine.auto_score ?? '0'} pts` : ''}` : ''}</Badge></td>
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
        <Card className="mt-6 overflow-hidden"><CardHeader title={t('assessments.recent')} subtitle={t('assessments.selectSubmission')} /><div className="divide-y divide-slate-100 dark:divide-slate-800">{submissions.slice(0, 10).map((s) => <div key={s.id} className="px-5 py-4 flex items-center justify-between gap-4"><div><p className="font-semibold text-slate-800 dark:text-slate-100">{s.student_name}</p><p className="text-xs text-slate-400">{assessments.find((a) => a.id === s.assessment)?.title || t('assessments.assessment')} · {s.subject_name}{s.assessment_topic ? ` · ${s.assessment_topic}` : ''} · {s.admission_number}</p></div>{s.auto_graded ? <span className="text-sm font-semibold text-emerald-600">Auto-graded: {s.auto_score ?? '0'} pts</span> : <Button size="sm" variant="secondary" onClick={() => void openGrade(s)}>Grade</Button>}</div>)}</div></Card>
      )}

      {modal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
        <div className="w-full max-w-xl rounded-xl bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] overflow-y-auto">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex justify-between"><div><h2 className="font-bold text-lg text-slate-900 dark:text-white">{modal === 'create' ? t('assessments.createTitle') : modal === 'submit' ? t('assessments.submitTitle') : t('assessments.gradeTitle')}</h2><p className="text-sm text-slate-400 mt-1">{modal === 'create' ? t('assessments.attachLesson') : selectedAssessment?.title}</p></div><button className="text-slate-400" onClick={() => setModal(null)}>✕</button></div>
          {modal === 'create' && <form onSubmit={handleCreate} className="p-5 space-y-4"><input required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" placeholder={t('assessments.titlePlaceholder')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /><textarea className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={3} placeholder={language === 'ko' ? '설명 및 지침' : 'Description and instructions'} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /><input required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" placeholder={language === "ko" ? "주제 (예: 분수)" : "Topic (e.g. Fractions)"} value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} /><div className="grid grid-cols-2 gap-3"><select className="rounded-lg border border-slate-200 p-3 bg-transparent" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{types.map((type) => <option key={type} value={type}>{label(type, t)}</option>)}</select>{form.type !== 'QUIZ' && <input type="number" min="1" required className="rounded-lg border border-slate-200 p-3 bg-transparent" placeholder={t('assessments.maximumScore')} value={form.maximumScore} onChange={(e) => setForm({ ...form, maximumScore: e.target.value })} />}</div>{form.type === 'EXAM' && <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-700"><div><h3 className="font-semibold">Examination paper structure</h3><p className="text-xs text-slate-500">Create sections, add questions and allocate marks. Question marks must equal the examination maximum.</p></div><div className="space-y-3"><h4 className="text-sm font-semibold">Sections</h4>{examSections.map((section, index) => <div key={index} className="grid gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800"><input className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" value={section.title} aria-label={`Section ${index + 1} title`} onChange={(e) => setExamSections((current) => current.map((item, i) => i === index ? { ...item, title: e.target.value } : item))} /><textarea className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" rows={2} placeholder="Section instructions (optional)" value={section.instructions} onChange={(e) => setExamSections((current) => current.map((item, i) => i === index ? { ...item, instructions: e.target.value } : item))} />{examSections.length > 1 && <Button type="button" variant="secondary" onClick={() => { setExamSections((current) => current.filter((_, i) => i !== index)); setExamQuestions((current) => current.map((question) => ({ ...question, sectionIndex: question.sectionIndex > index ? question.sectionIndex - 1 : Math.min(question.sectionIndex, examSections.length - 2) }))); }}>Remove section</Button>}</div>)}<Button type="button" variant="secondary" onClick={() => setExamSections((current) => [...current, { title: `Section ${String.fromCharCode(65 + current.length)}`, instructions: '' }])}>Add section</Button></div><div className="space-y-3"><h4 className="text-sm font-semibold">Questions</h4>{examQuestions.map((question, index) => <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-700"><div className="flex items-center justify-between"><span className="font-semibold">Question {index + 1}</span>{examQuestions.length > 1 && <Button type="button" variant="secondary" onClick={() => setExamQuestions((current) => current.filter((_, i) => i !== index))}>Remove</Button>}</div><textarea required className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" rows={2} placeholder="Question prompt" value={question.prompt} onChange={(e) => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, prompt: e.target.value } : item))} /><div className="grid grid-cols-1 gap-2 sm:grid-cols-3"><select className="rounded-lg border border-slate-200 p-2 bg-transparent" value={question.sectionIndex} onChange={(e) => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, sectionIndex: Number(e.target.value) } : item))}>{examSections.map((section, sectionIndex) => <option key={sectionIndex} value={sectionIndex}>{section.title}</option>)}</select><select className="rounded-lg border border-slate-200 p-2 bg-transparent" value={question.type} onChange={(e) => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, type: e.target.value as typeof item.type } : item))}><option value="MULTIPLE_CHOICE">Multiple choice</option><option value="TRUE_FALSE">True / false</option><option value="SHORT_ANSWER">Short answer</option><option value="LONG_ANSWER">Long answer / essay</option><option value="FILE_UPLOAD">File response</option></select><input required type="number" min="0.01" step="0.01" className="rounded-lg border border-slate-200 p-2 bg-transparent" aria-label="Question maximum marks" value={question.points} onChange={(e) => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, points: e.target.value } : item))} /></div>{question.type === 'TRUE_FALSE' && <div className="flex flex-wrap gap-4 text-sm"><label className="flex items-center gap-2"><input type="radio" name={`exam-tf-${index}`} checked={question.correctOption === 0} onChange={() => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, correctOption: 0 } : item))} />True is correct</label><label className="flex items-center gap-2"><input type="radio" name={`exam-tf-${index}`} checked={question.correctOption === 1} onChange={() => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, correctOption: 1 } : item))} />False is correct</label></div>}{question.type === 'MULTIPLE_CHOICE' && <div className="space-y-2">{question.options.map((option, optionIndex) => <div key={optionIndex} className="flex items-center gap-2"><input type="radio" name={`exam-correct-${index}`} checked={question.correctOption === optionIndex} onChange={() => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, correctOption: optionIndex } : item))} /><input className="min-w-0 flex-1 rounded-lg border border-slate-200 p-2 bg-transparent" placeholder={`Option ${optionIndex + 1}`} value={option} onChange={(e) => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, options: item.options.map((value, optionIdx) => optionIdx === optionIndex ? e.target.value : value) } : item))} /></div>)}</div>}{question.type !== 'MULTIPLE_CHOICE' && <textarea className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" rows={2} placeholder="Expected answer / marking guidance (staff only)" value={question.expectedAnswer} onChange={(e) => setExamQuestions((current) => current.map((item, i) => i === index ? { ...item, expectedAnswer: e.target.value } : item))} />}</div>)}<Button type="button" variant="secondary" onClick={() => setExamQuestions((current) => [...current, { prompt: '', type: 'SHORT_ANSWER', options: ['', '', '', ''], correctOption: 0, points: '1', sectionIndex: 0, expectedAnswer: '' }])}>Add question</Button><p className="text-right text-sm font-semibold">Question marks: {examQuestions.reduce((sum, question) => sum + (Number(question.points) || 0), 0)} / {form.maximumScore || '0'}</p></div></div>}{form.type !== 'QUIZ' && form.type !== 'EXAM' && <div className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-700"><div><h3 className="font-semibold">{form.type === 'EXAM' ? 'Examination sections / marking criteria' : 'Marking rubric'}</h3><p className="text-xs text-slate-500">Define the sections or criteria teachers will mark. The maximum marks should add up to the assessment total.</p></div>{rubricCriteria.map((criterion, index) => <div key={index} className="grid grid-cols-1 gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-800 md:grid-cols-[1fr_120px_auto]"><div className="space-y-2"><input required className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" placeholder={form.type === 'EXAM' ? `Section ${index + 1} / Question group` : `Criterion ${index + 1}`} value={criterion.title} onChange={(e) => setRubricCriteria((current) => current.map((item, i) => i === index ? { ...item, title: e.target.value } : item))} /><input className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" placeholder="Description / marking guidance" value={criterion.description} onChange={(e) => setRubricCriteria((current) => current.map((item, i) => i === index ? { ...item, description: e.target.value } : item))} /></div><input required type="number" min="0.01" step="0.01" className="rounded-lg border border-slate-200 p-2 bg-transparent" aria-label="Maximum marks" value={criterion.maximumScore} onChange={(e) => setRubricCriteria((current) => current.map((item, i) => i === index ? { ...item, maximumScore: e.target.value } : item))} />{rubricCriteria.length > 1 && <Button type="button" variant="secondary" onClick={() => setRubricCriteria((current) => current.filter((_, i) => i !== index))}>Remove</Button>}</div>)}<div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="secondary" onClick={() => setRubricCriteria((current) => [...current, { title: '', description: '', maximumScore: '10' }])}>Add {form.type === 'EXAM' ? 'section' : 'criterion'}</Button><span className="text-sm font-semibold">Rubric total: {rubricCriteria.reduce((sum, item) => sum + (Number(item.maximumScore) || 0), 0)} / {form.maximumScore || '0'}</span></div></div>}{form.type === 'QUIZ' && <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-slate-700"><h3 className="font-semibold">{language === 'ko' ? '객관식 질문' : 'Multiple-choice questions'}</h3>{quizQuestions.map((question, questionIndex) => <div key={questionIndex} className="space-y-2 border-b border-slate-100 pb-4 dark:border-slate-700"><input className="w-full rounded-lg border border-slate-200 p-2 bg-transparent" placeholder={(language === 'ko' ? '질문 ' : 'Question ') + (questionIndex + 1)} value={question.prompt} onChange={(e) => setQuizQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, prompt: e.target.value } : item))} />{question.options.map((option, optionIndex) => <div key={optionIndex} className="flex items-center gap-2"><input type="radio" name={"correct-" + questionIndex} checked={question.correctOption === optionIndex} onChange={() => setQuizQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, correctOption: optionIndex } : item))} /><input className="min-w-0 flex-1 rounded-lg border border-slate-200 p-2 bg-transparent" placeholder={(language === 'ko' ? '선택지 ' : 'Option ') + (optionIndex + 1)} value={option} onChange={(e) => setQuizQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, options: item.options.map((value, idx) => idx === optionIndex ? e.target.value : value) } : item))} /></div>)}<input type="number" min="0.1" step="0.1" className="w-28 rounded-lg border border-slate-200 p-2 bg-transparent" value={question.points} onChange={(e) => setQuizQuestions((current) => current.map((item, index) => index === questionIndex ? { ...item, points: e.target.value } : item))} aria-label="Question points" /></div>)}<Button type="button" variant="secondary" onClick={() => setQuizQuestions((current) => [...current, { prompt: '', options: ['', '', '', ''], correctOption: 0, points: '1' }])}>{language === 'ko' ? '질문 추가' : 'Add question'}</Button></div>}<select required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={form.lesson} onChange={(e) => setForm({ ...form, lesson: e.target.value })}><option value="">{t('assessments.selectLesson')}</option>{lessons.map((l) => <option key={l.id} value={l.id}>{l.lesson_date} · {l.classroom_name} · {l.subject_name}</option>)}</select>{isAdmin && <select required className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={form.teacher} onChange={(e) => setForm({ ...form, teacher: e.target.value })}><option value="">{t('assessments.selectTeacher')}</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select>}<input type="date" className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /><label className="block text-sm font-semibold text-slate-600 dark:text-slate-300">Assignment instructions / resource file<input type="file" className="mt-2 block w-full text-sm" onChange={(e) => setAssignmentFile(e.target.files?.[0] || null)} /></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.allowResubmission} onChange={(e) => setForm({ ...form, allowResubmission: e.target.checked })} />Allow students to resubmit before grading</label><Button type="submit" disabled={saving}>{saving ? t('assessments.creating') : t('assessments.createDraft')}</Button></form>}
          {modal === 'submit' && <form onSubmit={handleSubmit} className="p-5 space-y-4"><div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4 text-sm text-slate-600 dark:text-slate-300">{selectedAssessment?.description || t('assessments.submitBelow')}{selectedAssessment?.assignment_file && <div className="mt-3"><a className="font-semibold text-brand-600 hover:underline" href={selectedAssessment.assignment_file} target="_blank" rel="noreferrer">Download teacher's assignment file</a></div>}</div>{submissions.find((s) => s.assessment === selectedAssessment?.id)?.submission_file && <a className="text-sm font-semibold text-brand-600 hover:underline" href={submissions.find((s) => s.assessment === selectedAssessment?.id)?.submission_file || undefined} target="_blank" rel="noreferrer">View your previous submission file</a>}{selectedAssessment?.assessment_type === 'QUIZ' && <div className="space-y-4">{questions.map((question) => <div key={question.id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-700"><p className="font-semibold">{question.sequence}. {question.prompt} <span className="text-xs text-slate-400">({question.points} pts)</span></p><div className="mt-3 space-y-2">{question.options.map((option, optionIndex) => <label key={optionIndex} className="flex items-center gap-2 text-sm"><input type="radio" name={question.id} checked={quizAnswers[question.id] === optionIndex} onChange={() => setQuizAnswers((current) => ({ ...current, [question.id]: optionIndex }))} />{option}</label>)}</div></div>)}</div>}{selectedAssessment?.assessment_type === 'EXAM' && <div className="space-y-4">{questions.map((question) => <div key={question.id} className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">{question.section_title && <p className="mb-1 text-xs font-bold uppercase tracking-wide text-brand-600">{question.section_title}</p>}<p className="font-semibold">{question.sequence}. {question.prompt} <span className="text-xs text-slate-400">({question.points} marks)</span></p>{question.question_type === 'MULTIPLE_CHOICE' || question.question_type === 'TRUE_FALSE' ? <div className="mt-3 space-y-2">{question.options.map((option, optionIndex) => <label key={optionIndex} className="flex items-center gap-2 text-sm"><input type="radio" name={question.id} checked={examAnswers[question.id] === optionIndex} onChange={() => setExamAnswers((current) => ({ ...current, [question.id]: optionIndex }))} />{option}</label>)}</div> : <textarea className="mt-3 w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={question.question_type === 'LONG_ANSWER' ? 6 : 3} placeholder={question.question_type === 'FILE_UPLOAD' ? 'Describe your file response and attach the document below.' : 'Type your answer here'} value={String(examAnswers[question.id] ?? '')} onChange={(e) => setExamAnswers((current) => ({ ...current, [question.id]: e.target.value }))} />}</div>)}</div>}<textarea className="w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={8} placeholder={t('assessments.submissionPlaceholder')} value={submissionText} onChange={(e) => setSubmissionText(e.target.value)} /><label className="block text-sm font-semibold text-slate-600 dark:text-slate-300">Upload your completed work<input type="file" className="mt-2 block w-full text-sm" onChange={(e) => setSubmissionFile(e.target.files?.[0] || null)} /></label>{submissionFile && <p className="text-xs text-slate-500">Selected: {submissionFile.name}</p>}<Button type="submit" disabled={saving}>{saving ? t('assessments.submitting') : t('assessments.submitWork')}</Button></form>}
          {modal === 'grade' && <form onSubmit={handleGrade} className="p-5 space-y-4"><div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-4"><p className="font-semibold">{selectedSubmission?.student_name}</p><p className="mt-1 text-xs text-slate-500">{selectedSubmission?.admission_number} · {selectedSubmission?.subject_name} · {selectedSubmission?.assessment_topic}</p><p className="text-sm text-slate-600 dark:text-slate-300 mt-3 whitespace-pre-wrap">{selectedSubmission?.submission_text || t('assessments.noText')}</p>{selectedSubmission?.submission_file && <a className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline" href={selectedSubmission.submission_file} target="_blank" rel="noreferrer">Download student's submitted file</a>}</div>{selectedAssessment?.assessment_type === 'EXAM' ? <div className="space-y-4"><div><h3 className="font-semibold">Question-by-question marking</h3><p className="text-xs text-slate-500">Award marks for each response. Written answers can receive partial marks. The total is calculated from the question scores.</p></div>{questions.map((question) => <div key={question.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="flex items-start justify-between gap-3"><div>{question.section_title && <p className="text-xs font-bold uppercase tracking-wide text-brand-600">{question.section_title}</p>}<p className="mt-1 font-semibold">Question {question.sequence}</p><p className="mt-1 whitespace-pre-wrap text-sm">{question.prompt}</p><p className="mt-2 whitespace-pre-wrap text-sm text-slate-500">Learner response: {question.question_type === 'MULTIPLE_CHOICE' || question.question_type === 'TRUE_FALSE' ? question.options[Number(selectedSubmission?.answers?.[question.id])] ?? 'No answer recorded' : String(selectedSubmission?.answers?.[question.id] ?? 'No answer recorded')}</p></div><span className="shrink-0 text-xs text-slate-500">Max {question.points}</span></div><label className="mt-3 block text-sm font-medium">Marks awarded<input required type="number" min="0" max={Number(question.points)} step="0.01" className="mt-1 w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={questionMarks[question.id] ?? ''} onChange={(e) => setQuestionMarks((current) => ({ ...current, [question.id]: e.target.value }))} /></label><label className="mt-3 block text-sm font-medium">Question feedback<textarea className="mt-1 w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={2} value={questionFeedback[question.id] ?? ''} onChange={(e) => setQuestionFeedback((current) => ({ ...current, [question.id]: e.target.value }))} /></label></div>)}<p className="text-right text-sm font-semibold">Awarded: {questions.reduce((sum, question) => sum + (Number(questionMarks[question.id]) || 0), 0)} / {questions.reduce((sum, question) => sum + Number(question.points), 0)}</p></div> : <div className="space-y-3"><div><h3 className="font-semibold">Marking rubric</h3><p className="text-xs text-slate-500">Award marks against every criterion. The total and percentage are calculated automatically.</p></div>{(selectedAssessment?.rubric?.criteria || []).map((criterion) => <div key={criterion.id} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{criterion.sequence}. {criterion.title}</p>{criterion.description && <p className="mt-1 text-sm text-slate-500">{criterion.description}</p>}</div><span className="text-xs text-slate-500">Max {criterion.maximum_score}</span></div><label className="mt-3 block text-sm font-medium">Marks awarded<input required type="number" min="0" max={Number(criterion.maximum_score)} step="0.01" className="mt-1 w-full rounded-lg border border-slate-200 p-3 bg-transparent" value={criterionScores[criterion.id] ?? ''} onChange={(e) => setCriterionScores((current) => ({ ...current, [criterion.id]: e.target.value }))} /></label><label className="mt-3 block text-sm font-medium">Criterion feedback<textarea className="mt-1 w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={2} value={criterionFeedback[criterion.id] ?? ''} onChange={(e) => setCriterionFeedback((current) => ({ ...current, [criterion.id]: e.target.value }))} /></label></div>)}</div>}<label className="block text-sm font-semibold">Overall feedback<textarea className="mt-1 w-full rounded-lg border border-slate-200 p-3 bg-transparent" rows={4} placeholder={t('assessments.narrativeFeedback')} value={narrative} onChange={(e) => setNarrative(e.target.value)} /></label><div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="secondary" disabled={saving} onClick={() => void saveGrade(false)}>Save marking draft</Button><Button type="submit" disabled={saving}>{saving ? t('assessments.publishing') : 'Publish grade'}</Button></div></form>}
        </div>
      </div>}
    </div>
  );
}
