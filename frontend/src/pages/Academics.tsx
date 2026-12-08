import React, { useEffect, useMemo, useState } from 'react';
import * as Icons from 'lucide-react';
import { TargetIcon } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { useApp } from '../context/AppContext';
import { ApiAcademicYear, ApiCambridgeStage, ApiCurriculum, ApiMontessoriLevel, ApiStageSubject, ApiSubject, ApiTerm, listAcademicYears, listSchools, listSubjects, listTerms } from '../lib/api';
import { ApiProgramme, createAcademicYear, createCambridgeStage, createCurriculum, createMontessoriLevel, createProgramme, createStageSubject, createSubject, createTerm, listAcademicYearsAdmin, listCambridgeStagesAdmin, listCurriculaAdmin, listMontessoriLevelsAdmin, listProgrammesAdmin, listStageSubjectsAdmin, listSubjectsAdmin, listTermsAdmin, setCurrentAcademicYear, setCurrentTerm, updateAcademicYear, updateCambridgeStage, updateCurriculum, updateMontessoriLevel, updateProgramme, updateStageSubject, updateSubject, updateTerm } from '../lib/academicAdminApi';
import { cn } from '../lib/utils';

const tone: Record<string, string> = { brand: 'bg-brand-50 text-brand-600 dark:bg-brand-600/20 dark:text-brand-300', emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-300', warm: 'bg-warm-50 text-warm-600 dark:bg-warm-500/20 dark:text-warm-300' };
const tones = ['emerald', 'warm', 'brand', 'brand', 'emerald', 'warm'];
type AdminData = { years: (ApiAcademicYear & { is_active: boolean })[]; terms: ApiTerm[]; curricula: ApiCurriculum[]; programmes: ApiProgramme[]; subjects: ApiSubject[]; stages: ApiCambridgeStage[]; levels: ApiMontessoriLevel[]; stageSubjects: ApiStageSubject[]; schools: { id: string; name: string }[] };
type Resource = 'year' | 'term' | 'curriculum' | 'programme' | 'subject' | 'stage' | 'level' | 'stageSubject';

export function Academics() {
  const { role, t } = useApp();
  const isAdmin = role === 'admin';
  const [subjects, setSubjects] = useState<ApiSubject[]>([]);
  const [academicYears, setAcademicYears] = useState<ApiAcademicYear[]>([]);
  const [terms, setTerms] = useState<ApiTerm[]>([]);
  const [adminData, setAdminData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<Resource | 'overview'>('overview');
  const [modal, setModal] = useState<{ resource: Resource; item?: any } | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = async () => {
    setError('');
    if (!isAdmin) {
      const [subjectData, yearData] = await Promise.all([listSubjects({ active: true }), listAcademicYears({ current: true })]);
      setSubjects(subjectData);
      setAcademicYears(yearData);
      setTerms(yearData[0] ? await listTerms({ academicYear: yearData[0].id }) : []);
      return;
    }
    const results = await Promise.allSettled([
      listAcademicYearsAdmin(),
      listTermsAdmin(),
      listCurriculaAdmin(),
      listSubjectsAdmin(),
      listCambridgeStagesAdmin(),
      listMontessoriLevelsAdmin(),
      listSchools(),
      listProgrammesAdmin(),
      listStageSubjectsAdmin(),
    ]);
    const failures: string[] = [];
    const value = <T,>(index: number, label: string, fallback: T): T => {
      const result = results[index];
      if (result.status === 'fulfilled') return result.value as T;
      failures.push(`${label}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
      return fallback;
    };
    const years = value(0, 'Academic years', []);
    const allTerms = value(1, 'Terms', []);
    const curricula = value(2, 'Curricula', []);
    const subjectsData = value(3, 'Subjects', []);
    const stages = value(4, 'Cambridge stages', []);
    const levels = value(5, 'Montessori levels', []);
    const schools = value(6, 'Institutions', []);
    const programmes = value(7, 'Programmes', []);
    const stageSubjects = value(8, 'Stage subjects', []);
    setAdminData({ years: years as AdminData['years'], terms: allTerms, curricula, programmes, subjects: subjectsData, stages, levels, stageSubjects, schools });
    setSubjects(subjectsData);
    setAcademicYears(years);
    setTerms(allTerms);
    if (failures.length) setError(`Some academic data could not be loaded. ${failures.join(' | ')}`);
  };

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    reload()
      .catch((err) => mounted && setError(err instanceof Error ? err.message : t('academics.error.load')))
      .finally(() => mounted && setLoading(false));
    return () => { mounted = false; };
  }, [isAdmin]);

  const currentYear = academicYears.find((year) => year.is_current) ?? academicYears[0];
  const currentTerm = terms.find((term) => term.is_current) ?? terms[0];

  const save = async (resource: Resource, values: Record<string, unknown>, id?: string) => {
    setSaving(true);
    try {
      const edit = Boolean(id);
      if (resource === 'year') edit ? await updateAcademicYear(id!, values) : await createAcademicYear(values);
      if (resource === 'term') edit ? await updateTerm(id!, values) : await createTerm(values);
      if (resource === 'curriculum') edit ? await updateCurriculum(id!, values) : await createCurriculum(values);
      if (resource === 'programme') edit ? await updateProgramme(id!, values) : await createProgramme(values);
      if (resource === 'subject') edit ? await updateSubject(id!, values) : await createSubject(values);
      if (resource === 'stage') edit ? await updateCambridgeStage(id!, values) : await createCambridgeStage(values);
      if (resource === 'level') edit ? await updateMontessoriLevel(id!, values) : await createMontessoriLevel(values);
      if (resource === 'stageSubject') edit ? await updateStageSubject(id!, values) : await createStageSubject(values);
      setModal(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('academics.error.save'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (resource: Resource, item: any) => {
    try {
      const payload = { is_active: !item.is_active };
      if (resource === 'year') await updateAcademicYear(item.id, payload);
      if (resource === 'term') await updateTerm(item.id, payload);
      if (resource === 'curriculum') await updateCurriculum(item.id, payload);
      if (resource === 'programme') await updateProgramme(item.id, payload);
      if (resource === 'subject') await updateSubject(item.id, payload);
      if (resource === 'stage') await updateCambridgeStage(item.id, payload);
      if (resource === 'level') await updateMontessoriLevel(item.id, payload);
      if (resource === 'stageSubject') await updateStageSubject(item.id, payload);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('academics.error.status'));
    }
  };

  const setCurrent = async (resource: 'year' | 'term', id: string) => {
    try {
      if (resource === 'year') await setCurrentAcademicYear(id);
      else await setCurrentTerm(id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('academics.error.current'));
    }
  };

  return (
    <div>
      <PageHeader title={t('academics.title')} description={t('academics.description')} />
      {error && <Card className="p-5 mb-6"><p className="text-sm font-semibold text-red-600 dark:text-red-400">Academics needs attention</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{error}</p></Card>}
      {isAdmin && <AdminTabs active={activeTab} onChange={setActiveTab} />}
      {isAdmin && activeTab !== 'overview'
        ? <AdminPanel resource={activeTab} data={adminData} loading={loading} onAdd={() => setModal({ resource: activeTab })} onEdit={(item) => setModal({ resource: activeTab, item })} onToggle={toggle} onSetCurrent={setCurrent} />
        : <Overview loading={loading} subjects={subjects} currentYear={currentYear} currentTerm={currentTerm} />}
      {modal && adminData && <EditorModal resource={modal.resource} item={modal.item} data={adminData} saving={saving} onClose={() => setModal(null)} onSave={save} />}
    </div>
  );
}

function Overview({ loading, subjects, currentYear, currentTerm }: { loading: boolean; subjects: ApiSubject[]; currentYear?: ApiAcademicYear; currentTerm?: ApiTerm }) {
  const { t } = useApp();
  const curriculumSummary = useMemo(
    () => Array.from(new Map(subjects.map((subject) => [subject.curriculum_name || subject.curriculum || 'Curriculum', subject.curriculum_name || subject.curriculum || 'Curriculum'])).values()),
    [subjects]
  );

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {loading && [1, 2, 3].map((item) => <Card key={item} className="h-24 animate-pulse bg-slate-100 dark:bg-slate-800/60" />)}
        {!loading && subjects.map((subject, index) => {
          const Icon = (Icons as any)[index % 2 === 0 ? 'BookOpen' : 'Shapes'] ?? Icons.BookOpen;
          return <Card key={subject.id} className="p-5 hover:-translate-y-0.5 transition-transform"><div className="flex items-center gap-3"><span className={cn('flex h-12 w-12 items-center justify-center rounded-2xl', tone[tones[index % tones.length]])}><Icon className="h-5 w-5" /></span><div className="min-w-0"><h3 className="font-display font-bold text-slate-800 dark:text-slate-100 truncate">{subject.name}</h3><p className="text-xs text-slate-400">{subject.code} · {subject.is_core ? t('academics.core') : t('academics.elective')} · {t('academics.continuousAssessment')}</p></div></div></Card>;
        })}
        {!loading && !subjects.length && <Card className="p-6 sm:col-span-2 lg:col-span-3 text-center"><p className="font-semibold text-slate-800 dark:text-slate-100">{t('academics.noSubjects')}</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('academics.noSubjectsDescription')}</p></Card>}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader title={t('academics.currentPeriod')} action={<TargetIcon className="h-5 w-5 text-emerald-500" />} />
          <div className="px-5 pb-5 mt-2 space-y-3">
            <PeriodRow label={t('academics.academicYear')} value={currentYear?.name ?? t('academics.notConfigured')} />
            <PeriodRow label={t('academics.currentTerm')} value={currentTerm ? `${t('academics.termSingular')} ${currentTerm.term_number}` : t('academics.notConfiguredText')} />
            {currentTerm && <PeriodRow label={t('academics.termDates')} value={`${formatDate(currentTerm.start_date)} – ${formatDate(currentTerm.end_date)}`} />}
            {currentYear && <PeriodRow label={t('academics.schoolYear')} value={`${formatDate(currentYear.start_date)} – ${formatDate(currentYear.end_date)}`} />}
          </div>
        </Card>
        <Card>
          <CardHeader title={t('academics.curriculumCoverage')} action={<Icons.LibraryBig className="h-5 w-5 text-slate-300" />} />
          <div className="px-5 pb-5 mt-2 space-y-3">
            {curriculumSummary.map((curriculum) => {
              const count = subjects.filter((subject) => (subject.curriculum_name || subject.curriculum || 'Curriculum') === curriculum).length;
              return <div key={curriculum} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-3"><span className="min-w-0 truncate text-sm font-medium text-slate-700 dark:text-slate-200">{curriculum}</span><Badge tone="brand">{count} {count === 1 ? t('academics.subjectCountSingular') : t('academics.subjectsCount')}</Badge></div>;
            })}
            {!curriculumSummary.length && <p className="text-sm text-slate-500 dark:text-slate-400">{t('academics.curriculumPending')}</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

function AdminTabs({ active, onChange }: { active: Resource | 'overview'; onChange: (tab: Resource | 'overview') => void }) {
  const { t } = useApp();
  const tabs: Array<[Resource | 'overview', string, any]> = [
    ['overview', t('academics.overview'), Icons.LayoutDashboard], ['year', t('academics.years'), Icons.CalendarDays], ['term', t('academics.terms'), Icons.CalendarRange], ['curriculum', t('academics.curricula'), Icons.LibraryBig], ['programme', t('academics.programmes'), Icons.Layers], ['subject', t('academics.subjects'), Icons.BookOpen], ['stage', t('academics.cambridgeStages'), Icons.Layers3], ['level', t('academics.montessoriLevels'), Icons.Shapes], ['stageSubject', t('academics.stageSubjects'), Icons.ListChecks]
  ];
  return <div className="mb-6 flex gap-2 overflow-x-auto pb-1">{tabs.map(([key, label, Icon]) => <button key={key} onClick={() => onChange(key)} className={cn('shrink-0 rounded-2xl px-4 py-2.5 text-sm font-semibold transition-colors flex items-center gap-2', active === key ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700')}><Icon className="h-4 w-4" />{label}</button>)}</div>;
}

function AdminPanel({ resource, data, loading, onAdd, onEdit, onToggle, onSetCurrent }: { resource: Resource; data: AdminData | null; loading: boolean; onAdd: () => void; onEdit: (item: any) => void; onToggle: (resource: Resource, item: any) => void; onSetCurrent: (resource: 'year' | 'term', id: string) => void }) {
  const { t } = useApp();
  const config: Record<Resource, { title: string; add: string; items: any[] }> = {
    year: { title: t('academics.years'), add: t('academics.addYear'), items: data?.years ?? [] }, term: { title: t('academics.terms'), add: t('academics.addTerm'), items: data?.terms ?? [] }, curriculum: { title: t('academics.curricula'), add: t('academics.addCurriculum'), items: data?.curricula ?? [] }, programme: { title: t('academics.programmes'), add: t('academics.addProgramme'), items: data?.programmes ?? [] }, subject: { title: t('academics.subjects'), add: t('academics.addSubject'), items: data?.subjects ?? [] }, stage: { title: t('academics.cambridgeStages'), add: t('academics.addStage'), items: data?.stages ?? [] }, level: { title: t('academics.montessoriLevels'), add: t('academics.addLevel'), items: data?.levels ?? [] }, stageSubject: { title: t('academics.stageSubjects'), add: t('academics.assignSubject'), items: data?.stageSubjects ?? [] }
  };
  const current = config[resource];
  return <Card><CardHeader title={current.title} action={<button onClick={onAdd} className="rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-700">+ {current.add}</button>} /><div className="overflow-x-auto">{loading ? <div className="p-6 text-sm text-slate-500">{t('academics.loading')}</div> : !current.items.length ? <div className="p-8 text-center text-sm text-slate-500">{t('academics.nothingConfigured')}</div> : <table className="w-full text-left text-sm"><thead><tr className="border-b border-slate-100 dark:border-slate-800 text-xs uppercase tracking-wide text-slate-400"><th className="px-5 py-3">{t('academics.name')}</th><th className="px-5 py-3">{t('academics.details')}</th><th className="px-5 py-3">{t('academics.status')}</th><th className="px-5 py-3 text-right">{t('academics.actions')}</th></tr></thead><tbody>{current.items.map((item) => <tr key={item.id} className="border-b border-slate-50 dark:border-slate-800/60"><td className="px-5 py-4 font-semibold text-slate-800 dark:text-slate-100">{displayName(resource, item)}</td><td className="px-5 py-4 text-slate-500 dark:text-slate-400">{displayDetails(resource, item, t)}</td><td className="px-5 py-4"><Badge tone={item.is_active === false ? 'warm' : 'emerald'}>{item.is_active === false ? t('academics.inactive') : item.is_current ? t('academics.current') : t('academics.active')}</Badge></td><td className="px-5 py-4"><div className="flex justify-end gap-2"><button onClick={() => onEdit(item)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-500/10">{t('academics.edit')}</button><button onClick={() => onToggle(resource, item)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800">{item.is_active ? t('academics.deactivate') : t('academics.activate')}</button>{(resource === 'year' || resource === 'term') && !item.is_current && item.is_active !== false && <button onClick={() => onSetCurrent(resource, item.id)} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/10">{t('academics.setCurrent')}</button>}</div></td></tr>)}</tbody></table>}</div></Card>;
}

function displayName(resource: Resource, item: any) { if (resource === 'stageSubject') return item.subject_name; if (resource === 'year') return item.name; return item.name || `Term ${item.term_number}`; }
function displayDetails(resource: Resource, item: any, t: (key: any) => string) { if (resource === 'year') return `${item.start_date} → ${item.end_date}`; if (resource === 'term') return `${item.academic_year_name} · ${item.start_date} → ${item.end_date}`; if (resource === 'curriculum') return `${item.version || t('academics.noVersion')} · ${item.subject_count} ${t('academics.subjectsCount')}`; if (resource === 'programme') return item.curriculum_name; if (resource === 'subject') return `${item.code} · ${item.curriculum_name} · ${item.is_core ? t('academics.core') : t('academics.elective')}`; if (resource === 'stage') return `${item.programme_name} · ${t('academics.stageSingular')} ${item.stage_number}`; if (resource === 'level') return `${item.code} · ${t('academics.ages')} ${item.minimum_age}–${item.maximum_age}`; return `${item.stage_name} · ${item.weekly_lessons} ${t('academics.weeklyLessons')} · ${item.is_core ? t('academics.core') : t('academics.elective')}`; }

function EditorModal({ resource, item, data, saving, onClose, onSave }: { resource: Resource; item?: any; data: AdminData; saving: boolean; onClose: () => void; onSave: (resource: Resource, values: Record<string, unknown>, id?: string) => Promise<void> }) {
  const { t } = useApp();
  const initial = useMemo(() => getInitial(resource, item, data), [resource, item, data]);
  const [values, setValues] = useState<Record<string, any>>(initial);
  const set = (key: string, value: any) => setValues((prev) => ({ ...prev, [key]: value }));
  const fields = fieldsFor(resource, data);
  const fieldLabels: Record<string, string> = { 'Academic year': t('academics.academicYear'), 'Start date': t('academics.startDate'), 'End date': t('academics.endDate'), Institution: t('academics.institution'), 'Term number': t('academics.termNumber'), 'Curriculum name': t('academics.curriculumName'), Version: t('academics.version'), Description: t('academics.descriptionField'), Curriculum: t('academics.curriculumSingular'), 'Programme name': t('academics.programmeName'), 'Display order': t('academics.displayOrder'), 'Subject name': t('academics.subjectName'), Code: t('academics.code'), 'Core subject': t('academics.coreSubject'), 'Stage name': t('academics.stageName'), 'Stage number': t('academics.stageNumber'), 'Level name': t('academics.levelName'), 'Minimum age': t('academics.minimumAge'), 'Maximum age': t('academics.maximumAge'), 'Cambridge stage': t('academics.cambridgeStage'), Subject: t('academics.subjectSingular'), 'Weekly lessons': t('academics.weeklyLessons'), Active: t('academics.active') };
  const submit = async (e: React.FormEvent) => { e.preventDefault(); await onSave(resource, normalizeValues(values), item?.id); };
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"><Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto"><CardHeader title={`${item ? t('academics.edit') : t('academics.add')} ${resourceLabel(resource, t)}`} action={<button onClick={onClose} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><Icons.X className="h-5 w-5" /></button>} /><form onSubmit={submit} className="px-5 pb-5 space-y-4"><div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{fields.map((field: any) => field.type === 'checkbox' ? <label key={field.name} className="sm:col-span-2 flex items-center gap-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3"><input type="checkbox" checked={Boolean(values[field.name])} onChange={(e) => set(field.name, e.target.checked)} /><span className="text-sm font-medium text-slate-700 dark:text-slate-200">{fieldLabels[field.label] || field.label}</span></label> : <label key={field.name} className={cn('block', field.full ? 'sm:col-span-2' : '')}><span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">{fieldLabels[field.label] || field.label}</span>{field.options ? <select value={values[field.name] ?? ''} onChange={(e) => set(field.name, e.target.value)} required={field.required !== false} className={inputClass}><option value="">{t('academics.select')}</option>{field.options.map((option: any) => <option key={option.id} value={option.id}>{option.label ?? option.name}</option>)}</select> : <input className={inputClass} type={field.type || 'text'} value={values[field.name] ?? ''} onChange={(e) => set(field.name, e.target.value)} required={field.required !== false} min={field.min} />}</label>)}</div><div className="flex justify-end gap-3 pt-3"><button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">{t('academics.cancel')}</button><button disabled={saving} className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? t('academics.saving') : item ? t('academics.saveChanges') : t('academics.create')}</button></div></form></Card></div>;
}

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
function resourceLabel(resource: Resource, t: (key: any) => string) { return ({ year: t('academics.academicYearSingular'), term: t('academics.termSingular'), curriculum: t('academics.curriculumSingular'), programme: t('academics.programmeSingular'), subject: t('academics.subjectSingular'), stage: t('academics.cambridgeStageSingular'), level: t('academics.montessoriLevelSingular'), stageSubject: t('academics.stageSubjectSingular') })[resource]; }
function getInitial(resource: Resource, item: any | undefined, data: AdminData) { if (item) return { ...item }; const base: Record<Resource, any> = { year: { name: '', start_date: '', end_date: '', school: '' }, term: { academic_year: '', term_number: 1, start_date: '', end_date: '', is_active: true }, curriculum: { school: data.schools.length === 1 ? data.schools[0].id : '', name: '', description: '', version: '', is_active: true }, programme: { curriculum: '', name: '', description: '', display_order: 1, is_active: true }, subject: { curriculum: '', name: '', code: '', description: '', is_core: true, display_order: 1, is_active: true }, stage: { programme: '', name: '', stage_number: 1, display_order: 1, is_active: true }, level: { name: '', code: '', minimum_age: 3, maximum_age: 6, description: '', display_order: 1, is_active: true }, stageSubject: { cambridge_stage: '', subject: '', weekly_lessons: 1, is_core: true, display_order: 1, is_active: true } }; return base[resource]; }
function fieldsFor(resource: Resource, data: AdminData) { const select = (name: string, label: string, options: any[], full = false) => ({ name, label, options, full }); if (resource === 'year') return [{ name: 'name', label: 'Academic year' }, { name: 'start_date', label: 'Start date', type: 'date' }, { name: 'end_date', label: 'End date', type: 'date' }, select('school', 'Institution', data.schools)]; if (resource === 'term') return [select('academic_year', 'Academic year', data.years), { name: 'term_number', label: 'Term number', type: 'number', min: 1 }, { name: 'start_date', label: 'Start date', type: 'date' }, { name: 'end_date', label: 'End date', type: 'date' }]; if (resource === 'curriculum') return [select('school', 'Institution', data.schools), { name: 'name', label: 'Curriculum name' }, { name: 'version', label: 'Version', required: false }, { name: 'description', label: 'Description', required: false, full: true }, { name: 'is_active', label: 'Active', type: 'checkbox' }]; if (resource === 'programme') return [select('curriculum', 'Curriculum', data.curricula), { name: 'name', label: 'Programme name' }, { name: 'display_order', label: 'Display order', type: 'number', min: 1 }, { name: 'description', label: 'Description', required: false, full: true }, { name: 'is_active', label: 'Active', type: 'checkbox' }]; if (resource === 'subject') return [select('curriculum', 'Curriculum', data.curricula), { name: 'name', label: 'Subject name' }, { name: 'code', label: 'Code' }, { name: 'display_order', label: 'Display order', type: 'number', min: 1 }, { name: 'description', label: 'Description', required: false, full: true }, { name: 'is_core', label: 'Core subject', type: 'checkbox' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]; if (resource === 'stage') return [select('programme', 'Programme', data.programmes), { name: 'name', label: 'Stage name' }, { name: 'stage_number', label: 'Stage number', type: 'number', min: 1 }, { name: 'display_order', label: 'Display order', type: 'number', min: 1 }, { name: 'is_active', label: 'Active', type: 'checkbox' }]; if (resource === 'level') return [{ name: 'name', label: 'Level name' }, { name: 'code', label: 'Code' }, { name: 'minimum_age', label: 'Minimum age', type: 'number', min: 0 }, { name: 'maximum_age', label: 'Maximum age', type: 'number', min: 0 }, { name: 'display_order', label: 'Display order', type: 'number', min: 1 }, { name: 'description', label: 'Description', required: false, full: true }, { name: 'is_active', label: 'Active', type: 'checkbox' }]; return [select('cambridge_stage', 'Cambridge stage', data.stages), select('subject', 'Subject', data.subjects), { name: 'weekly_lessons', label: 'Weekly lessons', type: 'number', min: 1 }, { name: 'display_order', label: 'Display order', type: 'number', min: 1 }, { name: 'is_core', label: 'Core subject', type: 'checkbox' }, { name: 'is_active', label: 'Active', type: 'checkbox' }]; }
function normalizeValues(values: any) { const result = { ...values }; for (const key of ['term_number', 'display_order', 'stage_number', 'minimum_age', 'maximum_age', 'weekly_lessons']) if (key in result) result[key] = Number(result[key]); return result; }
function PeriodRow({ label, value }: { label: string; value: string }) { return <div className="flex items-center justify-between gap-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-3"><span className="text-sm text-slate-500 dark:text-slate-400">{label}</span><Badge tone="brand">{value}</Badge></div>; }
function formatDate(value: string) { const language = document.documentElement.lang || 'en'; return new Intl.DateTimeFormat(language === 'ko' ? 'ko-KR' : 'en', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)); }
