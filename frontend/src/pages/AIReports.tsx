import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CheckCircle2Icon, HistoryIcon, Loader2Icon, PencilIcon, DownloadIcon, SendIcon, SparklesIcon } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { EmptyState } from '../components/ui/EmptyState';
import { useApp } from '../context/AppContext';
import { listAcademicYears, listStudents, listTerms, type ApiAcademicYear, type ApiStudent, type ApiTerm } from '../lib/api';
import { listAINarrativeReportHistory, type AINarrativeHistoryItem } from '../lib/aiNarrativeHistoryApi';
import { downloadPublishedAINarrativePdf, generateAINarrativeReport, listAINarrativeReports, publishAINarrativeReport, saveAINarrativeReport, listSubjectTeacherFeedback, saveSubjectTeacherFeedback, type AINarrativeResponse, type SubjectFeedbackData } from '../lib/reportsApi';

export function AIReports() {
  const { t, language } = useApp();
  const [searchParams] = useSearchParams();
  const requestedStudent = searchParams.get('student') || '';
  const [students, setStudents] = useState<ApiStudent[]>([]);
  const [years, setYears] = useState<ApiAcademicYear[]>([]);
  const [terms, setTerms] = useState<ApiTerm[]>([]);
  const [student, setStudent] = useState('');
  const [year, setYear] = useState('');
  const [term, setTerm] = useState('');
  const [result, setResult] = useState<AINarrativeResponse | null>(null);
  const [history, setHistory] = useState<AINarrativeHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [subjectFeedback, setSubjectFeedback] = useState<SubjectFeedbackData | null>(null);
  const [subjectDrafts, setSubjectDrafts] = useState<Record<string, { strengths:string; areas_for_improvement:string; recommendations:string; status:'DRAFT'|'PUBLISHED' }>>({});
  const [savingSubject, setSavingSubject] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listAcademicYears()
      .then((yearData) => {
        if (cancelled) return;
        setYears(yearData);
        const currentYear = yearData.find((item) => item.is_current)?.id || yearData[0]?.id || '';
        setYear(currentYear);
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : t('reports.error.options')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!year) { setTerms([]); setTerm(''); return; }
    let cancelled = false;
    listTerms({ academicYear: year })
      .then((data) => {
        if (cancelled) return;
        setTerms(data);
        setTerm((current) => data.some((item) => item.id === current) ? current : (data.find((item) => item.is_current)?.id || data[0]?.id || ''));
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : t('reports.error.terms')); });
    return () => { cancelled = true; };
  }, [year]);

  useEffect(() => {
    if (!year || !term) { setStudents([]); setStudent(''); return; }
    let cancelled = false;
    setLoading(true);
    listStudents({ isActive: true, academicYear: year, term })
      .then((data) => {
        if (cancelled) return;
        setStudents(data);
        const requested = requestedStudent && data.some((item) => item.id === requestedStudent) ? requestedStudent : '';
        setStudent((current) => {
          if (requested) return requested;
          return data.some((item) => item.id === current) ? current : '';
        });
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : t('reports.error.students')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [year, term, requestedStudent]);

  useEffect(() => {
    if (!student || !year || !term) { setResult(null); setHistory([]); return; }
    let cancelled = false;
    setLoadingSaved(true);
    setError('');
    listAINarrativeReports({ student, academicYear: year, term })
      .then((data) => {
        if (!cancelled) {
          setResult(data.results[0] || null);
          setEditing(false);
        }
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : t('aiReports.error.saved')); })
      .finally(() => { if (!cancelled) setLoadingSaved(false); });
    return () => { cancelled = true; };
  }, [student, year, term]);

  useEffect(() => {
    if (!result) { setHistory([]); return; }
    let cancelled = false;
    setHistoryLoading(true);
    listAINarrativeReportHistory(result.id)
      .then((data) => { if (!cancelled) setHistory(data.results); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : t('aiReports.error.history')); })
      .finally(() => { if (!cancelled) setHistoryLoading(false); });
    return () => { cancelled = true; };
  }, [result]);

  useEffect(() => {
    if (!student || !year || !term) { setSubjectFeedback(null); setSubjectDrafts({}); return; }
    let cancelled=false;
    listSubjectTeacherFeedback({student,academicYear:year,term}).then((data)=>{
      if(cancelled)return; setSubjectFeedback(data);
      const drafts:Record<string,{strengths:string;areas_for_improvement:string;recommendations:string;status:'DRAFT'|'PUBLISHED'}>={};
      data.assignments.forEach((assignment)=>{const saved=data.results.find((item)=>item.teacher_subject===assignment.id);drafts[assignment.id]={strengths:saved?.strengths||'',areas_for_improvement:saved?.areas_for_improvement||'',recommendations:saved?.recommendations||'',status:saved?.status||'DRAFT'};});
      setSubjectDrafts(drafts);
    }).catch((err)=>{if(!cancelled)setError(err instanceof Error?err.message:'Unable to load subject feedback.');});
    return ()=>{cancelled=true;};
  },[student,year,term]);
  const updateSubjectDraft=(id:string,field:'strengths'|'areas_for_improvement'|'recommendations',value:string)=>setSubjectDrafts((current)=>({...current,[id]:{...current[id],[field]:value}}));
  const saveSubjectDraft=async(id:string,status:'DRAFT'|'PUBLISHED')=>{
    if(!subjectFeedback||!subjectDrafts[id])return;setSavingSubject(id);setError('');
    try{const saved=await saveSubjectTeacherFeedback({enrollment:subjectFeedback.enrollment,teacher_subject:id,strengths:subjectDrafts[id].strengths,areas_for_improvement:subjectDrafts[id].areas_for_improvement,recommendations:subjectDrafts[id].recommendations,status});
      setSubjectFeedback((current)=>current?{...current,results:[...current.results.filter((item)=>item.teacher_subject!==id),saved]}:current);
      setSubjectDrafts((current)=>({...current,[id]:{...current[id],status:saved.status}}));
    }catch(err){setError(err instanceof Error?err.message:'Unable to save subject feedback.');}finally{setSavingSubject('');}
  };

  const generate = async () => {
    setError('');
    setGenerating(true);
    setEditing(false);
    try {
      setResult(await generateAINarrativeReport({ student, academicYear: year, term }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiReports.error.generate'));
    } finally {
      setGenerating(false);
    }
  };

  const updateNarrative = (key: keyof AINarrativeResponse['narrative'], value: string) => {
    if (!result) return;
    setResult({ ...result, narrative: { ...result.narrative, [key]: value } });
  };

  const saveReview = async () => {
    if (!result) return;
    setSaving(true);
    setError('');
    try {
      setResult(await saveAINarrativeReport(result.id, result.narrative));
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiReports.error.save'));
    } finally {
      setSaving(false);
    }
  };

  const publish = async () => {
    if (!result) return;
    setPublishing(true);
    setError('');
    try {
      setResult(await publishAINarrativeReport(result.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('aiReports.error.publish'));
    } finally {
      setPublishing(false);
    }
  };

  const narrativeSections: Array<[keyof AINarrativeResponse['narrative'], string]> = [
    ['summary', t('aiReports.overallProgress')],
    ['strengths', t('aiReports.strengths')],
    ['development_areas', t('aiReports.development')],
    ['next_steps', t('aiReports.nextSteps')],
    ['teacher_note', t('aiReports.teacherNote')],
  ];

  const statusLabel = result?.status === 'PUBLISHED' ? t('aiReports.published') : result?.status === 'REVIEWED' ? t('aiReports.reviewed') : t('aiReports.draftReview');
  const statusTone = result?.status === 'PUBLISHED' ? 'emerald' : result?.status === 'REVIEWED' ? 'brand' : 'warm';
  const learnerFirstName = result?.facts?.learner?.first_name || students.find((item) => item.id === result?.student)?.full_name?.split(' ')[0] || 'Learner';
  const academicYearLabel = result?.facts?.period?.academic_year || years.find((item) => item.id === result?.academic_year)?.name || '—';
  const termLabel = result?.facts?.period?.term ?? terms.find((item) => item.id === result?.term)?.term_number ?? '—';
  const assessmentFacts = result?.facts?.assessment;
  const attendanceFacts = result?.facts?.attendance;
  const portfolioFacts = result?.facts?.portfolio;

  return (
    <div>
      <PageHeader
        title={t('aiReports.title')}
        description={t('aiReports.description')}
        actions={result ? <div className="flex flex-wrap gap-2">
          {result.status !== 'PUBLISHED' && !editing && <Button variant="secondary" onClick={() => setEditing(true)}><PencilIcon className="h-4 w-4" />{t('aiReports.edit')}</Button>}
          {editing && <Button onClick={saveReview} disabled={saving}>{saving ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <CheckCircle2Icon className="h-4 w-4" />} {saving ? t('academics.saving') : t('aiReports.saveReview')}</Button>}
          {result.status === 'REVIEWED' && !editing && <Button onClick={publish} disabled={publishing}>{publishing ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <SendIcon className="h-4 w-4" />} {publishing ? t('aiReports.publishing') : t('aiReports.publish')}</Button>}
          {result.status === 'PUBLISHED' && <Button variant="secondary" onClick={() => downloadPublishedAINarrativePdf(result.id)}><DownloadIcon className="h-4 w-4" />{t('aiReports.download')}</Button>}
        </div> : undefined}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="no-print">
          <Card className="p-5 sticky top-24">
            <h3 className="font-display font-bold text-slate-800 dark:text-slate-100 mb-4">{t('aiReports.parameters')}</h3>
            <div className="space-y-4">
              <Field label={t('aiReports.student')}><select value={student} onChange={(event) => setStudent(event.target.value)} className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100"><option value="">{t('aiReports.selectStudent')}</option>{students.map((item) => <option key={item.id} value={item.id}>{item.full_name} — {item.admission_number}</option>)}</select></Field>
              <Field label={t('aiReports.academicYear')}><select value={year} onChange={(event) => setYear(event.target.value)} className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">{years.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
              <Field label={t('aiReports.term')}><select value={term} onChange={(event) => setTerm(event.target.value)} className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">{terms.map((item) => <option key={item.id} value={item.id}>{t('aiReports.term')} {item.term_number}</option>)}</select></Field>
              <Button className="w-full" onClick={generate} disabled={loading || loadingSaved || generating || !student || !year || !term}>{generating ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <SparklesIcon className="h-4 w-4" />}{generating ? t('aiReports.generating') : result ? t('aiReports.regenerate') : t('aiReports.generate')}</Button>
              <p className="text-xs text-slate-400 text-center leading-relaxed">{t('aiReports.privacy')}</p>
              {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            </div>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-6">
          {loadingSaved && <Card className="p-10 flex flex-col items-center justify-center text-center"><Loader2Icon className="h-8 w-8 animate-spin text-brand-600 mb-4" /><p className="font-display font-bold text-slate-800 dark:text-slate-100">{t('aiReports.checking')}</p></Card>}
          {!result && !loadingSaved && !generating && <Card><EmptyState icon="Sparkles" title={t('aiReports.ready')} description={t('aiReports.readyDescription')} /></Card>}
          {generating && <Card className="p-10 flex flex-col items-center justify-center text-center"><SparklesIcon className="h-10 w-10 text-emerald-500 animate-pulse mb-4" /><p className="font-display font-bold text-slate-800 dark:text-slate-100">{t('aiReports.building')}</p><p className="text-sm text-slate-400 mt-1">{t('aiReports.analyzing')}</p></Card>}

          {result && <Card className="overflow-hidden print:shadow-none">
            <div className="bg-brand-600 text-white px-7 py-6"><div className="flex items-center justify-between gap-4"><div><p className="font-display font-extrabold text-xl">{learnerFirstName} — {t('aiReports.learningProgress')}</p><p className="text-brand-100 text-sm mt-1">{academicYearLabel} · Term {termLabel} · {result.facts?.learner?.class || 'Class not recorded'}</p></div><Badge tone={statusTone}>{statusLabel}</Badge></div></div>
            <div className="px-7 py-5 border-b border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4"><Metric label={t('aiReports.assessmentAvg')} value={assessmentFacts?.average_percentage == null ? '—' : `${assessmentFacts.average_percentage}%`} /><Metric label={t('aiReports.attendance')} value={attendanceFacts?.attendance_percentage == null ? '—' : `${attendanceFacts.attendance_percentage}%`} /><Metric label={t('aiReports.publishedResults')} value={String(assessmentFacts?.published_results ?? 0)} /><Metric label={t('aiReports.portfolioEvidence')} value={`${portfolioFacts?.items ?? 0} / ${portfolioFacts?.artifacts ?? 0}`} /></div>
            <div className="px-7 py-6 space-y-6">{narrativeSections.map(([key, title]) => <section key={key}><h4 className="font-display font-bold text-slate-800 dark:text-slate-100 mb-2">{title}</h4>{editing ? <textarea value={result.narrative?.[key] || ''} onChange={(event) => updateNarrative(key, event.target.value)} rows={4} className="w-full rounded-2xl border border-brand-200 dark:border-slate-700 bg-brand-50/40 dark:bg-slate-800 p-3 text-sm leading-relaxed text-slate-700 dark:text-slate-200" /> : <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{result.narrative?.[key] || 'Not available in this saved report.'}</p>}</section>)}</div>
            {Array.isArray(result.facts?.competencies) && result.facts.competencies.length > 0 && <div className="px-7 py-5 border-t border-slate-100 dark:border-slate-800"><h4 className="font-display font-bold text-slate-800 dark:text-slate-100 mb-3">{t('aiReports.competencyEvidence')}</h4><div className="flex flex-wrap gap-2">{result.facts.competencies.map((item) => <span key={item.name} className="rounded-full bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">{item.name}: {item.highest_level}</span>)}</div></div>}
            <div className="px-7 py-5 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-400">Generated with {result.model || 'the configured AI provider'}. This report is grounded in published KEY records. Publication makes the reviewed narrative the official version for this learner and period.</div>
          </Card>}

          {result && <Card className="p-6 no-print"><div className="flex items-center gap-2 mb-4"><HistoryIcon className="h-5 w-5 text-brand-600" /><div><h3 className="font-display font-bold text-slate-800 dark:text-slate-100">{t('aiReports.reportHistory')}</h3><p className="text-xs text-slate-400">{t('aiReports.historyDescription')}</p></div></div>{historyLoading ? <div className="flex items-center gap-2 text-sm text-slate-400"><Loader2Icon className="h-4 w-4 animate-spin" />{t('aiReports.loadingHistory')}</div> : history.length === 0 ? <p className="text-sm text-slate-400">{t('aiReports.noHistory')}</p> : <div className="space-y-3">{history.map((item) => <div key={item.id} className="flex gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3"><div className="mt-0.5"><Badge tone={item.action === 'PUBLISHED' ? 'emerald' : item.action === 'GENERATED' ? 'warm' : 'brand'}>{item.action}</Badge></div><div className="min-w-0 flex-1"><p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{item.actor?.name || 'System'}</p><p className="text-xs text-slate-400 mt-0.5">{new Date(item.occurred_at).toLocaleString(language === 'ko' ? 'ko-KR' : 'en')}{item.model ? ` · ${item.model}` : ''}</p></div></div>)}</div>}</Card>}
        </div>
      </div>
      {subjectFeedback && subjectFeedback.assignments.length>0 && <Card className="mt-6 p-6">
        <h3 className="font-display font-bold text-slate-800 dark:text-slate-100 mb-1">Subject Teacher Feedback</h3>
        <p className="text-sm text-slate-500 mb-5">Teachers can write feedback only for their own assigned subjects. Published comments appear in the learner's academic PDF report.</p>
        <div className="space-y-5">{subjectFeedback.assignments.map((assignment)=>{
          const draft=subjectDrafts[assignment.id];if(!draft)return null;
          return <section key={assignment.id} className="rounded-2xl border border-slate-200 dark:border-slate-700 p-4">
            <div className="flex justify-between gap-2 mb-3"><div><h4 className="font-semibold">{assignment.subject}</h4><p className="text-xs text-slate-400">{assignment.teacher_name}</p></div><Badge tone={draft.status==='PUBLISHED'?'emerald':'warm'}>{draft.status}</Badge></div>
            <div className="grid gap-3">
              <Field label="Strengths"><textarea value={draft.strengths} onChange={(e)=>updateSubjectDraft(assignment.id,'strengths',e.target.value)} rows={2} maxLength={10000} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm" placeholder="What is the learner doing well?" /></Field>
              <Field label="Areas for improvement"><textarea value={draft.areas_for_improvement} onChange={(e)=>updateSubjectDraft(assignment.id,'areas_for_improvement',e.target.value)} rows={2} maxLength={10000} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm" placeholder="Which skills or concepts need more attention?" /></Field>
              <Field label="Recommendations"><textarea value={draft.recommendations} onChange={(e)=>updateSubjectDraft(assignment.id,'recommendations',e.target.value)} rows={2} maxLength={10000} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm" placeholder="Practical next steps for the learner and parent." /></Field>
            </div>
            <div className="flex justify-end gap-2 mt-3"><Button variant="secondary" disabled={savingSubject===assignment.id} onClick={()=>saveSubjectDraft(assignment.id,'DRAFT')}>Save draft</Button><Button disabled={savingSubject===assignment.id} onClick={()=>saveSubjectDraft(assignment.id,'PUBLISHED')}>{savingSubject===assignment.id?<Loader2Icon className="h-4 w-4 animate-spin" />:<SendIcon className="h-4 w-4" />} Publish feedback</Button></div>
          </section>;
        })}</div>
      </Card>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div><label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">{label}</label>{children}</div>; }
function Metric({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3"><p className="text-xs text-slate-400">{label}</p><p className="mt-1 font-display font-extrabold text-lg text-slate-800 dark:text-slate-100">{value}</p></div>; }
