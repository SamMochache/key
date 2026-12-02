import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import type { TranslationKey } from '../lib/i18n';
import {
  completeLesson,
  listLessons,
  startLesson,
  syncLessonDay,
  type ApiLesson,
  type LessonStatus
} from '../lib/lessonsApi';

function localDateValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfWeek(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const daysSinceMonday = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - daysSinceMonday);
  return localDateValue(date);
}

function addDays(value: string, amount: number) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + amount);
  return localDateValue(date);
}

function defaultWeekStart() {
  const today = new Date();
  const monday = startOfWeek(localDateValue(today));
  // On Sunday, default to the upcoming teaching week rather than the week
  // that has just ended, so tomorrow's Monday lessons are visible.
  return today.getDay() === 0 ? addDays(monday, 7) : monday;
}

function formatDay(value: string, language: 'en' | 'ko') {
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(language === 'ko' ? 'ko-KR' : 'en', {
    weekday: 'long',
    day: 'numeric',
    month: 'short'
  }).format(new Date(year, month - 1, day));
}

function formatTime(value: string, language: 'en' | 'ko') {
  if (!value) return '—';
  const [hours, minutes] = value.split(':');
  const date = new Date();
  date.setHours(Number(hours), Number(minutes), 0, 0);
  return new Intl.DateTimeFormat(language === 'ko' ? 'ko-KR' : 'en', { hour: 'numeric', minute: '2-digit' }).format(date);
}

function statusTone(status: LessonStatus): 'brand' | 'emerald' | 'warm' | 'slate' | 'rose' {
  if (status === 'IN_PROGRESS') return 'brand';
  if (status === 'COMPLETED') return 'emerald';
  if (status === 'CANCELLED' || status === 'MISSED') return 'rose';
  return 'warm';
}

function statusLabel(status: LessonStatus, t: (key: TranslationKey) => string) {
  const keys: Record<LessonStatus, TranslationKey> = {
    SCHEDULED: 'lessons.status.scheduled', IN_PROGRESS: 'lessons.status.inProgress', COMPLETED: 'lessons.status.completed', CANCELLED: 'lessons.status.cancelled', MISSED: 'lessons.status.missed'
  };
  return t(keys[status]);
}

export function Lessons() {
  const { role, t, language } = useApp();
  const [selectedDate, setSelectedDate] = useState(defaultWeekStart);
  const [lessons, setLessons] = useState<ApiLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(selectedDate, index)),
    [selectedDate]
  );

  const loadLessons = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const dayErrors: string[] = [];
      const results = await Promise.all(weekDates.map(async (lessonDate) => {
        const [year, month, day] = lessonDate.split('-').map(Number);
        const weekday = new Date(year, month - 1, day).getDay();
        if ((role === 'teacher' || role === 'admin') && weekday !== 0 && weekday !== 6) {
          try {
            await syncLessonDay(lessonDate);
          } catch (syncError) {
            dayErrors.push(syncError instanceof Error ? syncError.message : t('lessons.syncError'));
          }
        }
        try {
          return await listLessons({ lessonDate });
        } catch (listError) {
          dayErrors.push(listError instanceof Error ? listError.message : t('lessons.loadDateError', { date: lessonDate }));
          return [];
        }
      }));
      setLessons(results.flat());
      if (dayErrors.length) setError(dayErrors[0]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessons.loadError'));
      setLessons([]);
    } finally {
      setLoading(false);
    }
  }, [role, weekDates, t]);

  useEffect(() => {
    loadLessons();
  }, [loadLessons]);

  const lessonsByDate = useMemo(() => {
    const grouped = new Map<string, ApiLesson[]>();
    weekDates.forEach((day) => grouped.set(day, []));
    lessons.forEach((lesson) => {
      const dayLessons = grouped.get(lesson.lesson_date);
      if (dayLessons) dayLessons.push(lesson);
    });
    grouped.forEach((dayLessons) => dayLessons.sort((a, b) => a.start_time.localeCompare(b.start_time)));
    return grouped;
  }, [lessons, weekDates]);

  const completedCount = lessons.filter((lesson) => lesson.status === 'COMPLETED').length;
  const activeCount = lessons.filter((lesson) => lesson.status === 'IN_PROGRESS').length;

  async function handleStart(lesson: ApiLesson) {
    setActionId(lesson.id);
    setError(null);
    try {
      const updated = await startLesson(lesson.id);
      setLessons((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessons.startError'));
    } finally {
      setActionId(null);
    }
  }

  async function handleComplete(lesson: ApiLesson) {
    setActionId(lesson.id);
    setError(null);
    try {
      const updated = await completeLesson(lesson.id);
      setLessons((current) => current.map((item) => item.id === updated.id ? updated : item));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('lessons.completeError'));
    } finally {
      setActionId(null);
    }
  }

  return (
    <div>
      <PageHeader
        title={t('lessons.title')}
        description={t('lessons.description')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm font-semibold text-slate-500" htmlFor="lessons-week-start">{t('lessons.weekStarting')}</label>
            <input
              id="lessons-week-start"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(startOfWeek(event.target.value))}
              className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 outline-none focus:border-brand-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            />
            <Button variant="secondary" onClick={loadLessons} disabled={loading}>{t('lessons.refresh')}</Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('lessons.thisWeek')}</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">{lessons.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('lessons.inProgress')}</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">{activeCount}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{t('lessons.completed')}</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">{completedCount}</p>
        </Card>
      </div>

      {error && (
        <div className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {loading ? (
          <Card className="px-5 py-12 text-center text-sm text-slate-400">{t('lessons.loading')}</Card>
        ) : weekDates.map((day) => {
          const dayLessons = lessonsByDate.get(day) || [];
          return (
            <Card key={day} className="overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
                <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">{formatDay(day, language)}</h2>
                <Badge tone={dayLessons.length ? 'brand' : 'slate'}>{dayLessons.length} {dayLessons.length === 1 ? t('lessons.lesson') : t('lessons.lessons')}</Badge>
              </div>
              {dayLessons.length === 0 ? (
                <p className="px-5 py-4 text-sm text-slate-400">{t('lessons.noneScheduled')}</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dayLessons.map((lesson) => (
                    <div key={lesson.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex items-start gap-4 min-w-0">
                        <div className="shrink-0 rounded-2xl bg-slate-100 px-3 py-2 text-center dark:bg-slate-800">
                          <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">{formatTime(lesson.start_time, language)}</p>
                          <p className="text-xs text-slate-400">{formatTime(lesson.end_time, language)}</p>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">{lesson.subject_name}</h3>
                            <Badge tone={statusTone(lesson.status)}>{statusLabel(lesson.status, t)}</Badge>
                          </div>
                          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                            {lesson.classroom_name} · {lesson.teacher_name}
                            {lesson.room ? ` · ${lesson.room}` : ''}
                          </p>
                          {(lesson.started_at || lesson.ended_at) && (
                            <p className="mt-1 text-xs text-slate-400">
                              {lesson.started_at ? `${t('lessons.started')} ${new Date(lesson.started_at).toLocaleTimeString(language === 'ko' ? 'ko-KR' : undefined, { hour: '2-digit', minute: '2-digit' })}` : ''}
                              {lesson.started_at && lesson.ended_at ? ' · ' : ''}
                              {lesson.ended_at ? `${t('lessons.completedAt')} ${new Date(lesson.ended_at).toLocaleTimeString(language === 'ko' ? 'ko-KR' : undefined, { hour: '2-digit', minute: '2-digit' })}` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      {role === 'teacher' && (
                        <div className="flex items-center gap-2 shrink-0">
                          {lesson.status === 'SCHEDULED' && (
                            <Button onClick={() => handleStart(lesson)} disabled={actionId === lesson.id}>{t('lessons.start')}</Button>
                          )}
                          {lesson.status === 'IN_PROGRESS' && (
                            <Button variant="emerald" onClick={() => handleComplete(lesson)} disabled={actionId === lesson.id}>{t('lessons.complete')}</Button>
                          )}
                          {lesson.status === 'COMPLETED' && (
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">{t('lessons.lessonCompleted')}</span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
