import React, { useEffect, useState } from 'react';
import { PageHeader } from '../components/ui/PageHeader';
import { StatCard } from '../components/ui/StatCard';
import { Card, CardHeader } from '../components/ui/Card';
import { AttendanceAreaChart, GrowthLineChart, ClassCompareBar, CompetencyRadarChart } from '../components/charts/Charts';
import { getAnalytics, AnalyticsData } from '../lib/api';
import { useApp } from '../context/AppContext';

const metric = (value: number | null, suffix = '') => value === null ? '—' : `${value}${suffix}`;

export function Analytics() {\n  const { t } = useApp();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getAnalytics().then((result) => { if (active) setData(result); }).catch((err) => { if (active) setError(err instanceof Error ? err.message : t('analytics.loadError')); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const summary = data?.summary;
  const noData = Boolean(data && summary?.students === 0 && data.class_compare.length === 0 && data.competency_radar.length === 0);

  return <div>
    <PageHeader title={t('analytics.title')} description={t('analytics.description')} />
    {error && <Card><div className="p-5 text-sm text-red-600">{t('analytics.error', { error })}</div></Card>}
    {loading ? <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">{[1,2,3,4].map((item) => <div key={item} className="h-28 rounded-2xl bg-slate-100 animate-pulse" />)}</div> : <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard label={t('analytics.growthIndex')} value={metric(summary?.growth_index ?? null)} icon="TrendingUp" tone="emerald" />
        <StatCard label={t('analytics.attendance')} value={metric(summary?.attendance_rate ?? null, '%')} icon="CalendarCheck" tone="brand" />
        <StatCard label={t('analytics.assignmentCompletion')} value={metric(summary?.assignment_completion ?? null, '%')} icon="ClipboardCheck" tone="warm" />
        <StatCard label={t('analytics.outcomesSecure')} value={metric(summary?.outcomes_secure ?? null, '%')} icon="Award" tone="emerald" />
      </div>
      {noData ? <Card><div className="p-8 text-center"><h3 className="text-sm font-semibold text-slate-900">{t('analytics.noData')}</h3><p className="mt-1 text-sm text-slate-500">{t('analytics.noDataDescription')}</p></div></Card> : <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card><CardHeader title={t('analytics.attendanceTrends')} subtitle={t('analytics.schoolWide')} /><div className="px-3 pb-4 pt-2"><AttendanceAreaChart height={240} data={data?.attendance_trend} /></div></Card>
        <Card><CardHeader title={t('analytics.studentGrowth')} subtitle={t('analytics.learningAreas')} /><div className="px-3 pb-4 pt-2"><GrowthLineChart height={240} data={data?.growth_trend} /></div></Card>
        <Card><CardHeader title={t('analytics.classComparisons')} subtitle={t('analytics.growthVsAttendance')} /><div className="px-3 pb-4 pt-2"><ClassCompareBar height={240} data={data?.class_compare} /></div></Card>
        <Card><CardHeader title={t('analytics.learningOutcomes')} subtitle={t('analytics.competencyProfile')} /><div className="px-3 pb-4 pt-2"><CompetencyRadarChart height={240} data={data?.competency_radar} /></div></Card>
      </div>}
    </>}
  </div>;
}
