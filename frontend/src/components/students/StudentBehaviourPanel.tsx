import React, { useEffect, useState } from 'react';
import { AlertTriangleIcon, CheckCircle2Icon, HeartHandshakeIcon, PlusIcon, ShieldAlertIcon } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { createBehaviourRecord, deleteBehaviourRecord, listBehaviourRecords, updateBehaviourRecord, type ApiBehaviourRecord } from '../lib/api';

const inputClass = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100';
const today = () => { const date = new Date(); const year = date.getFullYear(); const month = String(date.getMonth() + 1).padStart(2, '0'); const day = String(date.getDate()).padStart(2, '0'); return `${year}-${month}-${day}`; };

export function StudentBehaviourPanel({ studentId, role, currentUserId }: { studentId: string; role: string; currentUserId: string }) {
  const [records, setRecords] = useState<ApiBehaviourRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ record_type: 'POSITIVE', category: 'RESPECT', title: '', description: '', occurred_on: today(), severity: 'LOW', action_taken: '', follow_up_status: 'NOT_REQUIRED', follow_up_date: '' });

  const reload = async () => {
    setLoading(true);
    try { setRecords(await listBehaviourRecords(studentId)); setError(''); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to load behaviour records.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { let active = true; listBehaviourRecords(studentId).then(data => { if (active) setRecords(data); }).catch(err => { if (active) setError(err instanceof Error ? err.message : 'Unable to load behaviour records.'); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [studentId]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError('');
    try {
      await createBehaviourRecord({ ...form, follow_up_date: form.follow_up_date || null, severity: form.record_type === 'POSITIVE' ? 'LOW' : form.severity });
      setForm({ record_type: 'POSITIVE', category: 'RESPECT', title: '', description: '', occurred_on: today(), severity: 'LOW', action_taken: '', follow_up_status: 'NOT_REQUIRED', follow_up_date: '' });
      setShowForm(false); await reload();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save this record.'); }
    finally { setSaving(false); }
  };
  const resolve = async (record: ApiBehaviourRecord) => {
    try { await updateBehaviourRecord(record.id, { follow_up_status: 'RESOLVED' }); await reload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to update follow-up.'); }
  };
  const remove = async (record: ApiBehaviourRecord) => {
    if (!window.confirm('Remove this behaviour record? It will be retained as a deleted record for audit purposes.')) return;
    try { await deleteBehaviourRecord(record.id); await reload(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to remove this record.'); }
  };

  return <Card>
    <CardHeader title="Behaviour records" subtitle="Confidential observations and follow-up for this learner" action={<Button type="button" onClick={() => setShowForm(v => !v)}><PlusIcon className="h-4 w-4" />{showForm ? 'Close' : 'Record observation'}</Button>} />
    <div className="p-5">
      <div className="mb-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-200"><ShieldAlertIcon className="mt-0.5 h-4 w-4 shrink-0" /><p>Confidential school record. Visible only to authorised school administrators and teachers with access to this learner.</p></div>
      {error && <p role="alert" className="mb-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700 dark:bg-rose-950/20 dark:text-rose-300">{error}</p>}
      {showForm && <form onSubmit={submit} className="mb-6 space-y-3 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/50">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Observation type<select className={inputClass} value={form.record_type} onChange={e => setForm({...form, record_type:e.target.value, severity:e.target.value === 'POSITIVE' ? 'LOW' : 'MODERATE'})}><option value="POSITIVE">Positive observation</option><option value="CONCERN">Behaviour concern</option></select></label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Category<select className={inputClass} value={form.category} onChange={e => setForm({...form, category:e.target.value})}>{['RESPECT','RESPONSIBILITY','PUNCTUALITY','TEAMWORK','LEADERSHIP','BULLYING','MISCONDUCT','SAFETY','OTHER'].map(v => <option key={v} value={v}>{v.replaceAll('_',' ')}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Title<input required maxLength={160} className={inputClass} value={form.title} onChange={e => setForm({...form,title:e.target.value})} placeholder="Brief, factual title" /></label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Date observed<input required type="date" className={inputClass} value={form.occurred_on} onChange={e => setForm({...form,occurred_on:e.target.value})} /></label>
          {form.record_type === 'CONCERN' && <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Severity<select className={inputClass} value={form.severity} onChange={e => setForm({...form,severity:e.target.value})}><option value="LOW">Low</option><option value="MODERATE">Moderate</option><option value="HIGH">High</option></select></label>}
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Follow-up status<select className={inputClass} value={form.follow_up_status} onChange={e => setForm({...form,follow_up_status:e.target.value})}><option value="NOT_REQUIRED">Not required</option><option value="PENDING">Pending</option><option value="IN_PROGRESS">In progress</option><option value="RESOLVED">Resolved</option></select></label>
          <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">Follow-up date<input type="date" className={inputClass} value={form.follow_up_date} onChange={e => setForm({...form,follow_up_date:e.target.value})} /></label>
        </div>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Factual observation<textarea required maxLength={4000} rows={3} className={inputClass} value={form.description} onChange={e => setForm({...form,description:e.target.value})} placeholder="Describe what was observed, without assumptions or labels." /></label>
        <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Action taken / support offered<textarea maxLength={2000} rows={2} className={inputClass} value={form.action_taken} onChange={e => setForm({...form,action_taken:e.target.value})} /></label>
        <div className="flex justify-end"><Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save observation'}</Button></div>
      </form>}
      {loading ? <p className="py-8 text-center text-sm text-slate-500">Loading behaviour history…</p> : records.length === 0 ? <EmptyState icon="Heart" title="No behaviour records yet" description="When an authorised teacher or administrator records an observation, it will appear here." /> : <div className="space-y-3">{records.map(record => <article key={record.id} className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2">{record.record_type === 'POSITIVE' ? <HeartHandshakeIcon className="h-4 w-4 text-emerald-600" /> : <AlertTriangleIcon className="h-4 w-4 text-amber-600" />}<h3 className="font-semibold text-slate-900 dark:text-white">{record.title}</h3></div><Badge tone={record.record_type === 'POSITIVE' ? 'emerald' : 'warm'}>{record.record_type === 'POSITIVE' ? 'Positive' : 'Concern'}</Badge></div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{record.description}</p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500"><span>{record.occurred_on}</span><span>{record.category.replaceAll('_',' ')}</span>{record.record_type === 'CONCERN' && <span>Severity: {record.severity.toLowerCase()}</span>}<span>Recorded by {record.recorded_by_name}</span></div>
        {record.action_taken && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300"><strong>Action taken:</strong> {record.action_taken}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800"><span className="text-xs text-slate-500">Follow-up: {record.follow_up_status.replaceAll('_',' ').toLowerCase()}{record.follow_up_date ? ` · ${record.follow_up_date}` : ''}</span><div className="flex gap-2">{record.follow_up_status !== 'RESOLVED' && (role === 'admin' || record.recorded_by === currentUserId) && <Button className="px-3 py-1.5 text-xs" variant="secondary" onClick={() => resolve(record)}><CheckCircle2Icon className="h-3.5 w-3.5" />Mark resolved</Button>}{(role === 'admin' || record.recorded_by === currentUserId) && <Button className="px-3 py-1.5 text-xs" variant="ghost" onClick={() => remove(record)}>Remove</Button>}</div></div>
      </article>)}</div>}
    </div>
  </Card>;
}
