import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Pencil, Power, Search, X } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { listDepartments, createDepartment, updateDepartment, type ApiDepartment } from '../lib/api';
import { useApp } from '../context/AppContext';

type DepartmentForm = { name: string; code: string; description: string };
const emptyForm: DepartmentForm = { name: '', code: '', description: '' };

export function Departments() {
  const { school, t } = useApp();
  const [departments, setDepartments] = useState<ApiDepartment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ApiDepartment | null>(null);
  const [form, setForm] = useState<DepartmentForm>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // The API scopes this list to the signed-in institution.
      setDepartments(await listDepartments());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('departments.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm(emptyForm); setError(''); setModalOpen(true); };
  const openEdit = (department: ApiDepartment) => {
    setEditing(department);
    setForm({ name: department.name, code: department.code, description: department.description || '' });
    setError('');
    setModalOpen(true);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { school: school?.id, name: form.name.trim(), code: form.code.trim().toUpperCase(), description: form.description.trim() };
      if (!payload.school) throw new Error(t('departments.identifyError'));
      if (!payload.name || !payload.code) throw new Error(t('departments.requiredError'));
      if (editing) await updateDepartment(editing.id, payload);
      else await createDepartment(payload);
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('departments.saveError'));
    } finally {
      setSaving(false);
    }
  };
  const toggle = async (department: ApiDepartment) => {
    setError('');
    try {
      await updateDepartment(department.id, { is_active: !department.is_active });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('departments.updateError'));
    }
  };

  const filtered = departments.filter((department) =>
    [department.name, department.code, department.description].join(' ').toLowerCase().includes(query.toLowerCase())
  );

  return <div>
    <PageHeader
      title={t('departments.title')}
      description={t('departments.description')}
      actions={<Button onClick={openCreate}><Plus className="h-4 w-4" />{t('departments.add')}</Button>}
    />

    {error && !modalOpen && <div role="alert" className="mb-4 rounded-2xl bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
      <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('departments.total')}</p><p className="mt-1 text-2xl font-extrabold">{departments.length}</p></Card>
      <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('departments.active')}</p><p className="mt-1 text-2xl font-extrabold text-emerald-600">{departments.filter((d) => d.is_active).length}</p></Card>
      <Card className="p-4"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{t('departments.inactive')}</p><p className="mt-1 text-2xl font-extrabold text-slate-500">{departments.filter((d) => !d.is_active).length}</p></Card>
    </div>

    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 p-4 border-b border-slate-100 dark:border-slate-800">
        <Search className="h-4 w-4 text-slate-400" />
        <input aria-label={t('departments.searchLabel')} value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('departments.search')} className="flex-1 bg-transparent text-sm outline-none text-slate-700 dark:text-slate-200" />
      </div>
      {loading ? <div className="p-10 text-center text-sm text-slate-500">{t('departments.loading')}</div>
        : filtered.length === 0 ? <div className="p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-slate-300" />
          <p className="mt-3 font-semibold text-slate-700 dark:text-slate-200">{query ? t('departments.noMatch') : t('departments.none')}</p>
          <p className="mt-1 text-sm text-slate-500">{query ? t('departments.trySearch') : t('departments.examples')}</p>
          {!query && <Button className="mt-4" onClick={openCreate}><Plus className="h-4 w-4" />{t('departments.createFirst')}</Button>}
        </div> : <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800">
              <th className="px-5 py-3">{t('departments.department')}</th><th className="px-5 py-3">{t('departments.code')}</th><th className="px-5 py-3 hidden md:table-cell">{t('departments.descriptionLabel')}</th><th className="px-5 py-3">{t('departments.status')}</th><th className="px-5 py-3 text-right">{t('departments.actions')}</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((department) => <tr key={department.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                <td className="px-5 py-4 font-semibold text-slate-800 dark:text-slate-100">{department.name}</td>
                <td className="px-5 py-4"><span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 font-mono text-xs">{department.code}</span></td>
                <td className="px-5 py-4 hidden md:table-cell text-slate-500">{department.description || '—'}</td>
                <td className="px-5 py-4"><Badge tone={department.is_active ? 'emerald' : 'slate'}>{department.is_active ? t('departments.active') : t('departments.inactive')}</Badge></td>
                <td className="px-5 py-4"><div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => openEdit(department)} aria-label={t('departments.edit')}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" onClick={() => void toggle(department)} aria-label={department.is_active ? t('departments.deactivate') : t('departments.activate')}><Power className="h-4 w-4" /></Button>
                </div></td>
              </tr>)}
            </tbody>
          </table>
        </div>}
    </Card>

    {modalOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
      <Card className="w-full max-w-xl overflow-y-auto p-0">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-6 py-4">
          <div><h2 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">{editing ? t('departments.editTitle') : t('departments.createTitle')}</h2><p className="text-sm text-slate-400">{t('departments.belongs')}</p></div>
          <button type="button" onClick={() => setModalOpen(false)} aria-label={t('departments.cancel')} className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
        </div>
        <form onSubmit={save} className="space-y-4 p-6">
          <Field label={t('departments.name')}><input required maxLength={100} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder={t('departments.namePlaceholder')} /></Field>
          <Field label={t('departments.codeLabel')}><input required maxLength={20} value={form.code} onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))} placeholder={t('departments.codePlaceholder')} /></Field>
          <Field label={t('departments.optionalDescription')}><textarea rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder={t('departments.descriptionPlaceholder')} /></Field>
          {error && <div role="alert" className="rounded-2xl bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">{error}</div>}
          <div className="flex justify-end gap-3 pt-2"><Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>{t('departments.cancel')}</Button><Button type="submit" disabled={saving}>{saving ? t('departments.saving') : editing ? t('departments.saveChanges') : t('departments.create')}</Button></div>
        </form>
      </Card>
    </div>}
  </div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const child = React.cloneElement(children as React.ReactElement, { className: 'w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-200' });
  return <label className="block text-sm font-semibold text-slate-600 dark:text-slate-300">{label}<span className="mt-1.5 block">{child}</span></label>;
}
