import React, { useEffect, useState } from 'react';
import { Building2Icon, GlobeIcon, ImageIcon, KeyRoundIcon, Loader2Icon, SaveIcon } from 'lucide-react';
import { PageHeader } from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { useApp } from '../context/AppContext';
import { ImageCropDialog } from '../components/ui/ImageCropDialog';
import { updateSchoolLogo } from '../lib/api';
import { changeMyPassword, getMyProfile, updateMyProfile } from '../lib/profileApi';

export function Settings() {
  const { dark, toggleDark, refreshSession, school, role, t, setLanguage } = useApp();
  const [cropLogo, setCropLogo] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [timezone, setTimezone] = useState('Africa/Nairobi');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [password, setPassword] = useState({ current_password: '', new_password: '', confirm_password: '' });

  useEffect(() => {
    let cancelled = false;
    getMyProfile().then((data) => {
      if (cancelled) return;
      setPreferredLanguage(data.preferred_language || 'en');
      setTimezone(data.timezone || 'Africa/Nairobi');
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : t('settings.loadingError')); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const savePreferences = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setMessage(''); setError('');
    try {
      await updateMyProfile({ preferred_language: preferredLanguage, timezone });
      await refreshSession();
      setLanguage(preferredLanguage as 'en' | 'ko'); setMessage(t('settings.preferencesSaved'));
    } catch (err) { setError(err instanceof Error ? err.message : t('settings.preferencesError')); }
    finally { setSaving(false); }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault(); setPasswordSaving(true); setMessage(''); setError('');
    try {
      await changeMyPassword(password);
      setPassword({ current_password: '', new_password: '', confirm_password: '' });
      setMessage(t('settings.passwordChanged'));
    } catch (err) { setError(err instanceof Error ? err.message : t('settings.passwordError')); }
    finally { setPasswordSaving(false); }
  };

  if (loading) return <Card className="p-10 flex justify-center"><Loader2Icon className="h-7 w-7 animate-spin text-brand-600" /></Card>;
  return <div className="max-w-4xl">
    <PageHeader title={t('settings.title')} description={t('settings.description')} />
    {error && <Card className="mb-5 p-4 border-rose-200 dark:border-rose-900"><p className="text-sm text-rose-600 dark:text-rose-400">{error}</p></Card>}
    {message && <Card className="mb-5 p-4 border-emerald-200 dark:border-emerald-900"><p className="text-sm text-emerald-600 dark:text-emerald-400">{message}</p></Card>}
    <div className="space-y-5">
      {role === "admin" && school && <InstitutionBranding school={school} onCrop={() => setCropLogo(true)} />}
      {cropLogo && school && <ImageCropDialog title={t('settings.logoCropTitle')} description={t('settings.logoCropDescription')} onClose={() => setCropLogo(false)} onComplete={async (file) => { await updateSchoolLogo(school.id, file); await refreshSession(); setMessage(t('settings.logoUpdated')); setError(""); }} />}

      <Card className="p-6"><div className="flex items-center gap-3 mb-5"><GlobeIcon className="h-5 w-5 text-brand-600" /><div><h2 className="font-display font-bold">{t('settings.preferences')}</h2><p className="text-sm text-slate-400">{t('settings.preferencesDescription')}</p></div></div><form onSubmit={savePreferences} className="grid sm:grid-cols-2 gap-5"><Select label={t('settings.language')} value={preferredLanguage} onChange={setPreferredLanguage} options={[[ 'en', t('language.english') ], [ 'ko', t('language.korean') ]]} /><Select label={t('settings.timezone')} value={timezone} onChange={setTimezone} options={[["Africa/Nairobi", "Africa/Nairobi"], ["UTC", "UTC"]]} /><div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={saving}>{saving ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <SaveIcon className="h-4 w-4" />}{saving ? t('settings.saving') : t('settings.savePreferences')}</Button></div></form></Card>
      <Card className="p-6"><div className="flex items-center gap-3 mb-5"><span className="h-10 w-10 rounded-2xl bg-brand-50 dark:bg-slate-800 flex items-center justify-center text-brand-600"><KeyRoundIcon className="h-5 w-5" /></span><div><h2 className="font-display font-bold">{t('settings.password')}</h2><p className="text-sm text-slate-400">{t('settings.passwordDescription')}</p></div></div><form onSubmit={savePassword} className="grid sm:grid-cols-2 gap-5"><Password label={t('settings.currentPassword')} value={password.current_password} onChange={(value) => setPassword({ ...password, current_password: value })} /><Password label={t('settings.newPassword')} value={password.new_password} onChange={(value) => setPassword({ ...password, new_password: value })} /><Password label={t('settings.confirmPassword')} value={password.confirm_password} onChange={(value) => setPassword({ ...password, confirm_password: value })} /><div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={passwordSaving}>{passwordSaving ? <Loader2Icon className="h-4 w-4 animate-spin" /> : <KeyRoundIcon className="h-4 w-4" />}{passwordSaving ? t('settings.changingPassword') : t('settings.changePassword')}</Button></div></form></Card>
      <Card className="p-6 flex items-center justify-between gap-4"><div><h2 className="font-display font-bold">{t('settings.appearance')}</h2><p className="text-sm text-slate-400">{t('settings.appearanceDescription')}</p></div><Button variant="secondary" onClick={toggleDark}>{dark ? t('settings.lightMode') : t('settings.darkMode')}</Button></Card>
    </div>
  </div>;
}

function InstitutionBranding({ school, onCrop }: { school: import('../lib/api').School; onCrop: () => void }) {
  const { t } = useApp();
  return <Card className="p-6"><div className="mb-5 flex items-center gap-3"><Building2Icon className="h-5 w-5 text-brand-600" /><div><h2 className="font-display font-bold">{t('settings.branding')}</h2><p className="text-sm text-slate-400">{t('settings.brandingDescription')}</p></div></div><div className="flex flex-col gap-5 sm:flex-row sm:items-center"><div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">{school.logo ? <img src={school.logo} alt={school.name + ' logo'} className="h-full w-full object-contain p-2" /> : <ImageIcon className="h-8 w-8 text-slate-300" />}</div><div className="flex-1"><p className="font-semibold text-slate-800 dark:text-slate-100">{school.name}</p><p className="mt-1 text-sm text-slate-500">{t('settings.logoHint')}</p><Button className="mt-3" onClick={onCrop}><ImageIcon className="h-4 w-4" /> {school.logo ? t('settings.logoChange') : t('settings.logoUpload')}</Button></div></div></Card>;
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: string[][] }) { return <label><span className="block text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">{label}</span><select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-brand-200">{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>; }
function Password({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label><span className="block text-sm font-semibold text-slate-600 dark:text-slate-300 mb-2">{label}</span><input type="password" value={value} onChange={(event) => onChange(event.target.value)} required className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-brand-200" /></label>; }
