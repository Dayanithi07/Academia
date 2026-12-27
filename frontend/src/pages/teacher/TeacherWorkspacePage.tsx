import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, MessageSquare, Plus, Trash2, UserPlus, Users } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { CustomSelect } from '../../components/common/CustomSelect';
import { SectionSpinner, SkeletonList, Spinner } from '../../components/common/Loader';
import { StatusBadge } from '../../components/common/StatusBadge';
import { apiKey, useApi } from '../../lib/useApi';
import { queryClient } from '../../lib/queryClient';
import { useSessionState } from '../../lib/useSessionState';
import { getUserProfile } from '../../services/apiClient';
import { type Question } from '../../services/papers';
import {
  workspacesApi,
  type WorkspaceDetail,
  type WorkspaceDifficulty,
  type WorkspaceQuestionType,
  type WorkspaceStatus,
  type WorkspaceSummary,
} from '../../services/workspaces';
import { formatMathText } from '../../utils/mathText';
import { button, card, Field, input, Page, plain } from '../workflow/ui';
import { LoadError } from '../workflow/DataRoutes';

const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Science'];
const SECTIONS = ['A', 'B', 'C', 'All'];

const statusTone = (status: WorkspaceStatus): 'neutral' | 'warning' | 'success' | 'accent' => {
  if (status === 'Ready') return 'success';
  if (status === 'Submitted') return 'accent';
  if (status === 'Archived') return 'neutral';
  return 'warning';
};

export const TeacherWorkspacePage: React.FC = () => {
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  if (workspaceId) {
    return <WorkspaceEditor workspaceId={workspaceId} />;
  }
  return <WorkspaceDirectory />;
};

const WorkspaceDirectory: React.FC = () => {
  const navigate = useNavigate();
  const [subjectFilter, setSubjectFilter] = useSessionState('teacher_ws.subjectFilter', 'All');
  const [sectionFilter, setSectionFilter] = useSessionState('teacher_ws.sectionFilter', 'All');
  const [classFilter, setClassFilter] = useSessionState('teacher_ws.classFilter', 'All');

  const queryPath = useMemo(() => {
    const p = new URLSearchParams();
    if (subjectFilter !== 'All') p.set('subject', subjectFilter);
    if (sectionFilter !== 'All') p.set('section', sectionFilter);
    if (classFilter !== 'All') p.set('class_level', classFilter);
    const qs = p.toString();
    return qs ? `/teacher/workspaces?${qs}` : '/teacher/workspaces';
  }, [subjectFilter, sectionFilter, classFilter]);

  const listQuery = useApi<WorkspaceSummary[]>(queryPath);
  const workspaces = listQuery.data ?? [];

  // New workspace form
  const profile = getUserProfile();
  const [showCreate, setShowCreate] = useSessionState('teacher_ws.showCreate', false);
  const [title, setTitle] = useSessionState('teacher_ws.createTitle', '');
  const [classLevel, setClassLevel] = useSessionState<10 | 12>('teacher_ws.createClass', profile.classLevel ?? 12);
  const [subject, setSubject] = useSessionState('teacher_ws.createSubject', profile.subject ?? 'Physics');
  const [section, setSection] = useSessionState('teacher_ws.createSection', profile.section ?? 'A');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) {
      setError('Enter a workspace title (at least 3 characters).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = await workspacesApi.create({
        title: title.trim(),
        class_level: classLevel,
        subject,
        section: section.trim() || 'A',
      });
      await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/workspaces') });
      navigate(`/teacher/workspace/${created.id}`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title="Shared Teacher Workspace" back="/teacher">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-headline text-headline-sm">Co-Author Question Papers</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Collaborate with teachers in your school handling the same subject and section to assemble, review, and finalize question papers together.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((prev) => !prev)}
            className={`${button} inline-flex items-center gap-1.5`}
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{showCreate ? 'Close Form' : 'New Workspace'}</span>
          </button>
        </div>

        {showCreate && (
          <form onSubmit={handleCreate} className="pt-gutter-sm border-t border-light-outline/60 dark:border-dark-outline/60 flex flex-col gap-gutter-sm">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-sm">
              <div className="sm:col-span-2">
                <Field label="Workspace Title">
                  <input
                    className={input}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Class 12 Physics · Section A Unit Test"
                    required
                  />
                </Field>
              </div>
              <Field label="Class">
                <CustomSelect
                  ariaLabel="Workspace Class"
                  value={String(classLevel)}
                  onChange={(v) => setClassLevel(Number(v) as 10 | 12)}
                  options={[
                    { value: '12', label: 'Class 12' },
                    { value: '10', label: 'Class 10' },
                  ]}
                />
              </Field>
              <Field label="Subject">
                <CustomSelect
                  ariaLabel="Workspace Subject"
                  value={subject}
                  onChange={setSubject}
                  options={SUBJECTS.map((s) => ({ value: s, label: s }))}
                />
              </Field>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-sm items-end">
              <Field label="Section">
                <input
                  className={input}
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="A, B, or All"
                />
              </Field>
              <div className="sm:col-span-3 flex items-center gap-gutter-sm">
                <button type="submit" disabled={busy} className={`${button} inline-flex items-center gap-1.5`}>
                  {busy && <Spinner size="xs" />}
                  <span>Create Shared Workspace</span>
                </button>
              </div>
            </div>
            {error && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">⚠ {error}</p>}
          </form>
        )}
      </div>

      <div className={card}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <CustomSelect
            ariaLabel="Filter by Subject"
            value={subjectFilter}
            onChange={setSubjectFilter}
            options={[{ value: 'All', label: 'All Subjects' }, ...SUBJECTS.map((s) => ({ value: s, label: s }))]}
          />
          <CustomSelect
            ariaLabel="Filter by Class"
            value={classFilter}
            onChange={setClassFilter}
            options={[
              { value: 'All', label: 'All Classes' },
              { value: '12', label: 'Class 12' },
              { value: '10', label: 'Class 10' },
            ]}
          />
          <CustomSelect
            ariaLabel="Filter by Section"
            value={sectionFilter}
            onChange={setSectionFilter}
            options={[
              { value: 'All', label: 'All Sections' },
              ...SECTIONS.filter((s) => s !== 'All').map((s) => ({ value: s, label: `Section ${s}` })),
            ]}
          />
        </div>

        {listQuery.isLoading ? (
          <SkeletonList items={3} variant="row" />
        ) : listQuery.error ? (
          <LoadError error={listQuery.error} onRetry={() => void listQuery.refetch()} />
        ) : workspaces.length === 0 ? (
          <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-md text-center">
            No shared workspaces found for your school. Create one above to start co-authoring with fellow teachers.
          </p>
        ) : (
          <div className="flex flex-col gap-gutter-sm">
            {workspaces.map((ws) => (
              <div
                key={ws.id}
                className="flex flex-wrap items-center justify-between gap-gutter-sm p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-title text-title-sm truncate">{ws.title}</span>
                    <StatusBadge label={ws.status} tone={statusTone(ws.status)} />
                  </div>
                  <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Class {ws.class_level} {ws.subject} · Section {ws.section} · {ws.item_count} Qs · {ws.total_marks} Marks · {ws.member_count} {ws.member_count === 1 ? 'Teacher' : 'Teachers'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/teacher/workspace/${ws.id}`)}
                  className={`${plain} shrink-0`}
                >
                  {ws.is_member ? 'Open Workspace' : 'View / Join'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </Page>
  );
};

const WorkspaceEditor: React.FC<{ workspaceId: string }> = ({ workspaceId }) => {
  const navigate = useNavigate();
  const detailQuery = useApi<WorkspaceDetail>(`/teacher/workspaces/${workspaceId}`);
  const ws = detailQuery.data;

  const bankPath = ws
    ? `/question-bank?class_level=${ws.class_level}&subject=${encodeURIComponent(ws.subject)}`
    : null;
  const bankQuery = useApi<Question[]>(bankPath ?? '/question-bank', undefined, { enabled: Boolean(bankPath) });
  const bank: Question[] = bankQuery.data ?? [];

  const [tab, setTab] = useSessionState<'paper' | 'bank' | 'author'>(`teacher_ws_ed:${workspaceId}.tab`, 'paper');
  const [bankSearch, setBankSearch] = useSessionState(`teacher_ws_ed:${workspaceId}.bankSearch`, '');
  const [commentBody, setCommentBody] = useSessionState(`teacher_ws_ed:${workspaceId}.comment`, '');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Custom question state
  const [qType, setQType] = useSessionState<WorkspaceQuestionType>(`teacher_ws_ed:${workspaceId}.qType`, 'mcq');
  const [stem, setStem] = useSessionState(`teacher_ws_ed:${workspaceId}.stem`, '');
  const [optionsText, setOptionsText] = useSessionState(`teacher_ws_ed:${workspaceId}.options`, '');
  const [correctOpt, setCorrectOpt] = useSessionState(`teacher_ws_ed:${workspaceId}.correctOpt`, 0);
  const [marks, setMarks] = useSessionState(`teacher_ws_ed:${workspaceId}.marks`, 1);
  const [chapter, setChapter] = useSessionState(`teacher_ws_ed:${workspaceId}.chapter`, 'General');
  const [topic, setTopic] = useSessionState(`teacher_ws_ed:${workspaceId}.topic`, 'General');
  const [difficulty, setDifficulty] = useSessionState<WorkspaceDifficulty>(`teacher_ws_ed:${workspaceId}.difficulty`, 'Medium');

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: apiKey(`/teacher/workspaces/${workspaceId}`) });
    await queryClient.invalidateQueries({ queryKey: apiKey('/teacher/workspaces') });
  };

  if (detailQuery.isLoading) return <SectionSpinner label="Loading shared workspace..." />;
  if (detailQuery.error || !ws) {
    return <LoadError error={detailQuery.error ?? new Error('Workspace not found.')} onRetry={() => void detailQuery.refetch()} />;
  }

  const existingSourceIds = new Set(ws.items.map((i) => i.source_question_id).filter(Boolean));
  const filteredBank = bank.filter((q) => {
    const term = bankSearch.trim().toLowerCase();
    return !term || q.stem.toLowerCase().includes(term) || q.chapter.toLowerCase().includes(term);
  });

  const handleJoin = async () => {
    setBusy(true);
    setError('');
    try {
      await workspacesApi.join(ws.id);
      setNotice('Joined workspace as Editor.');
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddFromBank = async (q: Question) => {
    setBusy(true);
    setError('');
    try {
      await workspacesApi.addItem(ws.id, { source_question_id: q.id });
      setNotice('Added question from bank.');
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAuthorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const opts =
        qType === 'mcq'
          ? optionsText.split('\n').map((l) => l.trim()).filter(Boolean)
          : undefined;
      await workspacesApi.addItem(ws.id, {
        stem,
        question_type: qType,
        options: opts,
        correct_option: qType === 'mcq' ? correctOpt : undefined,
        marks,
        chapter,
        topic,
        difficulty,
      });
      setStem('');
      setOptionsText('');
      setNotice('Added new question to shared paper.');
      setTab('paper');
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleMove = async (index: number, dir: -1 | 1) => {
    const target = ws.items[index + dir];
    const current = ws.items[index];
    if (!current || !target) return;
    setBusy(true);
    try {
      await workspacesApi.updateItem(ws.id, current.id, { order_index: target.order_index });
      await workspacesApi.updateItem(ws.id, target.id, { order_index: current.order_index });
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setBusy(true);
    try {
      await workspacesApi.addComment(ws.id, commentBody.trim());
      setCommentBody('');
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title={ws.title} back="/teacher/workspace">
      <div className={card}>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={ws.status} tone={statusTone(ws.status)} />
              <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Class {ws.class_level} {ws.subject} · Section {ws.section} · {ws.items.length} Qs · {ws.total_marks} Marks
              </span>
            </div>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Created by {ws.created_by_name}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-xs">
            {!ws.is_member && (
              <button type="button" disabled={busy} onClick={() => void handleJoin()} className={`${button} inline-flex items-center gap-1.5`}>
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                <span>Join Workspace</span>
              </button>
            )}
            <div className="w-36">
              <CustomSelect
                ariaLabel="Workspace Status"
                value={ws.status}
                onChange={(v) => {
                  void workspacesApi.updateStatus(ws.id, v as WorkspaceStatus).then(refresh);
                }}
                options={[
                  { value: 'Draft', label: 'Draft' },
                  { value: 'Ready', label: 'Ready' },
                  { value: 'Submitted', label: 'Submitted' },
                  { value: 'Archived', label: 'Archived' },
                ]}
              />
            </div>
            <button
              type="button"
              onClick={() => navigate(`/teacher/exams/new?class=${ws.class_level}&subject=${encodeURIComponent(ws.subject)}`)}
              className={plain}
            >
              Open Exam Builder
            </button>
          </div>
        </div>
        {notice && <p role="status" className="font-body text-body-sm text-light-success dark:text-dark-success">{notice}</p>}
        {error && <p role="alert" className="font-body text-body-sm text-light-error dark:text-dark-error">⚠ {error}</p>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-md items-start">
        <div className="lg:col-span-2 flex flex-col gap-gutter-md">
          <div className="flex flex-wrap gap-gutter-xs" role="tablist">
            {(
              [
                { id: 'paper', label: `Shared Paper (${ws.items.length})` },
                { id: 'bank', label: 'Add from School Bank' },
                { id: 'author', label: 'Author New Question' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={tab === t.id ? button : plain}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'paper' && (
            <div className={card}>
              {ws.items.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-gutter-md text-center">
                  No questions in this shared paper yet. Pick approved questions from your school bank or author new ones.
                </p>
              ) : (
                <div className="flex flex-col gap-gutter-sm">
                  {ws.items.map((item, idx) => (
                    <div key={item.id} className="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Q{idx + 1} · {item.question_type.toUpperCase()} · {item.chapter} · Added by {item.added_by_name}
                          </span>
                          <p className="font-body text-body-md mt-0.5">{formatMathText(item.stem)}</p>
                          {item.options && item.options.length > 0 && (
                            <ul className="mt-1 pl-4 text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant list-disc">
                              {item.options.map((opt, oi) => (
                                <li key={oi} className={item.correct_option === oi ? 'font-semibold text-light-success dark:text-dark-success' : ''}>
                                  {formatMathText(opt)}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min={1}
                            max={50}
                            aria-label={`Marks for Q${idx + 1}`}
                            defaultValue={item.marks}
                            onBlur={(e) => {
                              const next = Number(e.target.value);
                              if (next >= 1 && next <= 50 && next !== item.marks) {
                                void workspacesApi.updateItem(ws.id, item.id, { marks: next }).then(refresh);
                              }
                            }}
                            className="w-14 h-8 text-center rounded border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container font-mono text-mono-sm"
                          />
                          <button type="button" disabled={idx === 0 || busy} onClick={() => void handleMove(idx, -1)} className="p-1.5 rounded border border-light-outline dark:border-dark-outline disabled:opacity-40 cursor-pointer" aria-label="Move up">
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button type="button" disabled={idx === ws.items.length - 1 || busy} onClick={() => void handleMove(idx, 1)} className="p-1.5 rounded border border-light-outline dark:border-dark-outline disabled:opacity-40 cursor-pointer" aria-label="Move down">
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void workspacesApi.deleteItem(ws.id, item.id).then(refresh)}
                            className="p-1.5 rounded border border-light-error/40 dark:border-dark-error/40 text-light-error dark:text-dark-error cursor-pointer"
                            aria-label="Remove question"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'bank' && (
            <div className={card}>
              <input
                type="search"
                className={input}
                value={bankSearch}
                onChange={(e) => setBankSearch(e.target.value)}
                placeholder={`Search Class ${ws.class_level} ${ws.subject} approved questions...`}
              />
              {bankQuery.isLoading ? (
                <SkeletonList items={3} variant="question" />
              ) : filteredBank.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No approved questions match this search.
                </p>
              ) : (
                <div className="flex flex-col gap-2 max-h-[60vh] overflow-y-auto">
                  {filteredBank.map((q) => {
                    const already = existingSourceIds.has(q.id);
                    return (
                      <div key={q.id} className="p-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {q.marks}M · {q.chapter} · {q.difficulty}
                          </span>
                          <p className="font-body text-body-sm">{formatMathText(q.stem)}</p>
                        </div>
                        <button
                          type="button"
                          disabled={already || busy}
                          onClick={() => void handleAddFromBank(q)}
                          className={`${already ? plain : button} shrink-0`}
                        >
                          {already ? 'Added' : 'Add'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'author' && (
            <form onSubmit={handleAuthorSubmit} className={card}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                <Field label="Question Type">
                  <CustomSelect
                    ariaLabel="Question Type"
                    value={qType}
                    onChange={(v) => {
                      const next = v as WorkspaceQuestionType;
                      setQType(next);
                      setMarks(next === 'mcq' ? 1 : next === 'short' ? 3 : 5);
                    }}
                    options={[
                      { value: 'mcq', label: 'MCQ (Objective)' },
                      { value: 'short', label: 'Short Answer' },
                      { value: 'detailed', label: 'Detailed / Long Answer' },
                    ]}
                  />
                </Field>
                <Field label="Marks">
                  <input className={input} type="number" min={1} max={50} value={marks} onChange={(e) => setMarks(Number(e.target.value) || 1)} />
                </Field>
                <Field label="Difficulty">
                  <CustomSelect
                    ariaLabel="Difficulty"
                    value={difficulty}
                    onChange={(v) => setDifficulty(v as WorkspaceDifficulty)}
                    options={[
                      { value: 'Easy', label: 'Easy' },
                      { value: 'Medium', label: 'Medium' },
                      { value: 'Hard', label: 'Hard' },
                    ]}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                <Field label="Chapter">
                  <input className={input} value={chapter} onChange={(e) => setChapter(e.target.value)} />
                </Field>
                <Field label="Topic">
                  <input className={input} value={topic} onChange={(e) => setTopic(e.target.value)} />
                </Field>
              </div>
              <Field label="Question Stem">
                <textarea className={input} rows={3} value={stem} onChange={(e) => setStem(e.target.value)} placeholder="Write the question stem..." required />
              </Field>
              {qType === 'mcq' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
                  <div className="sm:col-span-2">
                    <Field label="Options (one per line)">
                      <textarea className={input} rows={4} value={optionsText} onChange={(e) => setOptionsText(e.target.value)} placeholder={"Option A\nOption B\nOption C\nOption D"} />
                    </Field>
                  </div>
                  <Field label="Correct Option Index (0-based)">
                    <input className={input} type="number" min={0} max={7} value={correctOpt} onChange={(e) => setCorrectOpt(Number(e.target.value) || 0)} />
                  </Field>
                </div>
              )}
              <button type="submit" disabled={busy} className={`${button} self-start`}>
                Add to Shared Paper
              </button>
            </form>
          )}
        </div>

        {/* Right column: Collaborators + Comments */}
        <div className="flex flex-col gap-gutter-md">
          <div className={card}>
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-light-accent dark:text-dark-accent" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm">Collaborators ({ws.members.length})</h2>
            </div>
            <div className="flex flex-col gap-1.5">
              {ws.members.map((m) => (
                <div key={m.id} className="flex items-center justify-between text-body-sm">
                  <span>{m.user_name}</span>
                  <StatusBadge label={m.role} tone={m.role === 'Owner' ? 'accent' : 'neutral'} />
                </div>
              ))}
            </div>
          </div>

          <div className={card}>
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-light-accent dark:text-dark-accent" aria-hidden="true" />
              <h2 className="font-headline text-headline-sm">Discussion ({ws.comments.length})</h2>
            </div>
            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
              {ws.comments.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No notes yet. Leave a comment for your co-authors.
                </p>
              ) : (
                ws.comments.map((c) => (
                  <div key={c.id} className="p-2 rounded bg-light-surface dark:bg-dark-surface border border-light-outline/60 dark:border-dark-outline/60">
                    <span className="font-label text-label-sm">{c.author_name}</span>
                    <p className="font-body text-body-sm mt-0.5">{c.body}</p>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleComment} className="flex gap-2">
              <input
                className={input}
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Add a note for co-authors..."
              />
              <button type="submit" disabled={busy || !commentBody.trim()} className={button}>
                Post
              </button>
            </form>
          </div>
        </div>
      </div>
    </Page>
  );
};
