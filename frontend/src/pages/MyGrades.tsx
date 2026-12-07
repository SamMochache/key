import React, { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Award, MessageSquareText, Clock3 } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { listSubmissions, listEvaluations, type ApiSubmission, type ApiEvaluation } from '../lib/assessmentsApi';
import { useApp } from '../context/AppContext';

export function MyGrades() {
  const { language } = useApp();
  const [submissions, setSubmissions] = useState<ApiSubmission[]>([]);
  const [evaluations, setEvaluations] = useState<ApiEvaluation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.all([listSubmissions(), listEvaluations()])
      .then(([work, grades]) => {
        if (!active) return;
        setSubmissions(work);
        setEvaluations(grades.filter((grade) => grade.published));
      })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Could not load your grades.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const evaluationBySubmission = useMemo(() => new Map(evaluations.map((item) => [item.submission, item] as const)), [evaluations]);
  const gradedCount = evaluations.length;
  const average = gradedCount ? Math.round(evaluations.reduce((sum, item) => sum + Number(item.percentage || 0), 0) / gradedCount) : null;
  const ordered = [...submissions].sort((a, b) => (b.submitted_at || b.updated_at).localeCompare(a.submitted_at || a.updated_at));

  return <div>
    <PageHeader title={language === 'ko' ? '내 성적' : 'My Grades'} description={language === 'ko' ? '제출한 과제의 점수와 선생님의 피드백을 확인하세요.' : 'See your assessment results, marks and teacher feedback.'} />
    {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
    <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
      <Card className="p-5"><div className="flex items-center gap-3"><BookOpenCheck className="h-5 w-5 text-brand-600"/><div><p className="text-xs text-slate-500">{language === 'ko' ? '제출한 과제' : 'Submissions'}</p><p className="text-2xl font-bold">{submissions.length}</p></div></div></Card>
      <Card className="p-5"><div className="flex items-center gap-3"><Award className="h-5 w-5 text-emerald-600"/><div><p className="text-xs text-slate-500">{language === 'ko' ? '채점 완료' : 'Graded'}</p><p className="text-2xl font-bold">{gradedCount}</p></div></div></Card>
      <Card className="p-5"><div className="flex items-center gap-3"><MessageSquareText className="h-5 w-5 text-brand-600"/><div><p className="text-xs text-slate-500">{language === 'ko' ? '평균 점수' : 'Average'}</p><p className="text-2xl font-bold">{average === null ? '—' : average + '%'}</p></div></div></Card>
    </div>
    <Card>
      <CardHeader title={language === 'ko' ? '과제별 결과' : 'Assessment results'} subtitle={language === 'ko' ? '주제, 과목 및 학기별 제출 내역' : 'Your work organised by subject, topic and academic period'} />
      {loading ? <div className="p-8 text-center text-sm text-slate-500">{language === 'ko' ? '불러오는 중…' : 'Loading your results…'}</div> :
      ordered.length === 0 ? <div className="p-8 text-center text-sm text-slate-500">{language === 'ko' ? '아직 제출한 과제가 없습니다.' : 'You have not submitted any work yet.'}</div> :
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {ordered.map((submission) => {
          const grade = evaluationBySubmission.get(submission.id);
          const topic = submission.assessment_topic || (language === 'ko' ? '주제 미지정' : 'Topic not specified');
          return <article key={submission.id} className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">{submission.subject_name} · {topic}</p>
                <h3 className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{submission.assessment_title}</h3>
                <p className="mt-1 text-xs text-slate-500">{submission.classroom_name} · {submission.academic_year_name} · {submission.term_name}</p>
                <p className="mt-1 text-xs text-slate-400">{language === 'ko' ? '제출일' : 'Submitted'}: {submission.submitted_at ? new Date(submission.submitted_at).toLocaleDateString(language === 'ko' ? 'ko-KR' : 'en-GB') : '—'}</p>
              </div>
              {grade ? <div className="text-right"><p className="text-2xl font-bold text-emerald-600">{grade.percentage ?? '—'}%</p><p className="text-xs text-slate-500">{grade.total_score ?? '—'} {language === 'ko' ? '점' : 'points'}</p><Badge tone="emerald">{language === 'ko' ? '공개됨' : 'Published'}</Badge></div> :
              <Badge tone="warm"><Clock3 className="mr-1 inline h-3 w-3"/>{language === 'ko' ? '채점 대기 중' : 'Awaiting grade'}</Badge>}
            </div>
            {grade && <div className="mt-4 space-y-3">
              {grade.question_scores?.map((item) => <div key={item.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-semibold">{language === 'ko' ? '질문' : 'Question'} {item.question_sequence}: {item.question_prompt}</span><span>{item.score} / {item.question_points}</span></div>
                {item.feedback && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{item.feedback}</p>}
              </div>)}
              {grade.criterion_scores.map((criterion) => <div key={criterion.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-semibold">{criterion.criterion_title}</span><span>{criterion.score ?? '—'} / {criterion.criterion_maximum_score}</span></div>
                {criterion.feedback && <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{criterion.feedback}</p>}
              </div>)}
              {grade.narrative_feedback && <div className="rounded-xl border border-brand-100 p-4 dark:border-brand-900"><p className="mb-1 text-xs font-bold uppercase tracking-wide text-brand-600">{language === 'ko' ? '선생님의 종합 피드백' : 'Teacher’s overall feedback'}</p><p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-200">{grade.narrative_feedback}</p></div>}
            </div>}
          </article>;
        })}
      </div>}
    </Card>
  </div>;
}
