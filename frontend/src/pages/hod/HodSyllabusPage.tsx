import React, { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SkeletonList, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { apiKey, useApi } from '../../lib/useApi';
import { useSessionState } from '../../lib/useSessionState';
import { queryClient } from '../../lib/queryClient';
import { getUserProfile } from '../../services/apiClient';
import { hodSyllabusApi, type HodSyllabusEntry } from '../../services/papers';
import { button, card, Field, input, Page } from '../workflow/ui';

interface SyllabusOutline {
  boards?: Record<string, Record<string, Record<string, Record<string, string[]>>>>;
}

const SUBJECTS_BY_CLASS: Record<number, string[]> = {
  10: ['Science', 'Mathematics', 'Social Science', 'English'],
  12: ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'English'],
};

export const HodSyllabusPage: React.FC<{ onToast?: (msg: string) => void }> = ({ onToast }) => {
  const profile = getUserProfile();
  const [classLevel, setClassLevel] = useSessionState<10 | 12>('hod_syllabus.classLevel', profile.classLevel ?? 12);
  const [subject, setSubject] = useSessionState('hod_syllabus.subject', profile.subject ?? 'Physics');
  const [chapter, setChapter] = useSessionState('hod_syllabus.chapter', '');
  const [topic, setTopic] = useSessionState('hod_syllabus.topic', '');
  const [keywordsText, setKeywordsText] = useSessionState('hod_syllabus.keywordsText', '');
  const [description, setDescription] = useSessionState('hod_syllabus.description', '');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const outlineQuery = useApi<SyllabusOutline>('/syllabus');
  const customQuery = useApi<HodSyllabusEntry[]>('/hod/syllabus');

  const customEntries = customQuery.data ?? [];
  const filteredCustom = useMemo(
    () => customEntries.filter((e) => e.class_level === classLevel && e.subject === subject),
    [customEntries, classLevel, subject]
  );

  const baseChapters = useMemo(() => {
    const map = outlineQuery.data?.boards?.CBSE?.[String(classLevel)]?.[subject] ?? {};
    return Object.entries(map);
  }, [outlineQuery.data, classLevel, subject]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: apiKey('/hod/syllabus') }),
      queryClient.invalidateQueries({ queryKey: apiKey('/syllabus') }),
    ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chapter.trim() || !topic.trim()) {
      setErrorMsg('Chapter and topic names are required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const keywords = keywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      await hodSyllabusApi.upsert({
        board: 'CBSE',
        class_level: classLevel,
        subject,
        chapter: chapter.trim(),
        topic: topic.trim(),
        description: description.trim(),
        keywords,
      });
      setChapter('');
      setTopic('');
      setKeywordsText('');
      setDescription('');
      await refresh();
      onToast?.(`Saved "${topic.trim()}" under ${subject}`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (entry: HodSyllabusEntry) => {
    setDeletingId(entry.id);
    setErrorMsg('');
    try {
      await hodSyllabusApi.remove(entry.id);
      await refresh();
      onToast?.(`Removed custom topic "${entry.topic}"`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const subjectOptions = (SUBJECTS_BY_CLASS[classLevel] ?? SUBJECTS_BY_CLASS[12]).map((s) => ({
    value: s,
    label: s,
  }));

  return (
    <Page title="Syllabus Manager" back="/hod">
      <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Frame school-specific chapters, topics, and keywords on top of the CBSE baseline. Uploads and question bank filters use this merged syllabus.
      </p>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        <form onSubmit={handleSave} className={`${card} lg:col-span-5`}>
          <h2 className="font-headline text-headline-sm">Add / Update School Syllabus Topic</h2>
          <div className="grid grid-cols-2 gap-gutter-sm">
            <Field label="Class">
              <CustomSelect
                ariaLabel="Class"
                value={String(classLevel)}
                onChange={(val) => {
                  const next = Number(val) === 10 ? 10 : 12;
                  setClassLevel(next);
                  const allowed = SUBJECTS_BY_CLASS[next];
                  if (!allowed.includes(subject)) setSubject(allowed[0]);
                }}
                options={[
                  { value: '10', label: 'Class 10' },
                  { value: '12', label: 'Class 12' },
                ]}
              />
            </Field>
            <Field label="Subject">
              <CustomSelect
                ariaLabel="Subject"
                value={subject}
                onChange={setSubject}
                options={subjectOptions}
              />
            </Field>
          </div>

          <Field label="Chapter Name">
            <input
              className={input}
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="e.g. Semiconductor Electronics"
            />
          </Field>

          <Field label="Topic Name">
            <input
              className={input}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. P-N Junction Diode"
            />
          </Field>

          <Field label="Classifier Keywords (comma-separated)">
            <input
              className={input}
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="e.g. diode, forward bias, reverse bias, depletion layer"
            />
          </Field>

          <Field label="Short Description (optional)">
            <input
              className={input}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief syllabus note for teachers"
            />
          </Field>

          {errorMsg && (
            <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">
              {errorMsg}
            </p>
          )}

          <button type="submit" disabled={saving} className={button}>
            {saving && <Spinner size="sm" />}
            Save Syllabus Topic
          </button>
        </form>

        <div className="lg:col-span-7 flex flex-col gap-gutter-md">
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-headline-sm">
                School Custom Topics ({filteredCustom.length})
              </h2>
              <StatusBadge label={`Class ${classLevel} · ${subject}`} tone="accent" />
            </div>
            {customQuery.isLoading ? (
              <SkeletonList items={3} variant="row" />
            ) : filteredCustom.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No custom topics added for Class {classLevel} {subject} yet. Add one on the left to extend the CBSE baseline.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredCustom.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-light-outline dark:border-dark-outline p-3"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="font-label text-label-md font-medium text-light-on-surface dark:text-dark-on-surface">
                        {entry.chapter} — {entry.topic}
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Keywords: {entry.keywords.join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={deletingId === entry.id}
                      onClick={() => void handleDelete(entry)}
                      className="p-1.5 rounded text-light-error dark:text-dark-error hover:bg-light-surface-variant dark:hover:bg-dark-surface-variant cursor-pointer"
                      aria-label={`Remove ${entry.topic}`}
                    >
                      {deletingId === entry.id ? <Spinner size="sm" /> : <Trash2 size={15} />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={card}>
            <h2 className="font-headline text-headline-sm">
              Active Merged Syllabus ({baseChapters.length} chapters)
            </h2>
            {outlineQuery.isLoading ? (
              <SkeletonList items={4} variant="row" />
            ) : baseChapters.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No baseline chapters found for Class {classLevel} {subject}.
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {baseChapters.map(([chap, topics]) => (
                  <div
                    key={chap}
                    className="rounded-md border border-light-outline dark:border-dark-outline p-2.5"
                  >
                    <div className="font-label text-label-md font-medium">{chap}</div>
                    <div className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {topics.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </Page>
  );
};
