import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { CustomSelect } from '../common/CustomSelect';
import { Spinner } from '../common/Loader';
import { IMPORTANCE_LEVELS, type Importance } from '../../lib/questionBankFilters';
import { queryClient } from '../../lib/queryClient';
import { papersApi, type Question } from '../../services/papers';

interface Props {
  questionId: string;
  isImportant: boolean;
  importance?: Importance | null;
  disabled?: boolean;
  onSaved?: (q: Question) => void;
}

/** Star toggle plus priority select for teachers and HODs. Saves straight away; the lists refetch afterwards. */
export const ImportanceControl: React.FC<Props> = ({ questionId, isImportant, importance, disabled, onSaved }) => {
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<{ is_important: boolean; importance?: Importance | null } | null>(null);
  const [error, setError] = useState('');

  const save = async (body: { is_important: boolean; importance?: Importance | null }) => {
    setSaving(true);
    setPending(body);
    setError('');
    try {
      const updated = await papersApi.setImportance(questionId, body);
      onSaved?.(updated);
      await queryClient.invalidateQueries({ queryKey: ['api'] });
    } catch (e) {
      setError((e as Error).message || 'Could not update importance');
    } finally {
      setSaving(false);
      setPending(null);
    }
  };

  const shownImportant = pending ? pending.is_important : isImportant;
  const shownImportance = pending ? (pending.importance ?? null) : (importance ?? null);
  const busy = saving || disabled;
  return (
    <div className="inline-flex flex-col gap-1">
      <div className="inline-flex items-center gap-2">
        <button
          type="button"
          aria-pressed={shownImportant}
          aria-label={shownImportant ? 'Unmark as important' : 'Mark as important'}
          title={shownImportant ? 'Unmark as important' : 'Mark as important'}
          disabled={busy}
          onClick={() => void save(shownImportant ? { is_important: false } : { is_important: true, importance: shownImportance ?? 'Medium' })}
          className="p-1 rounded cursor-pointer disabled:opacity-60 hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover"
        >
          <Star className={`w-4 h-4 ${shownImportant ? 'fill-amber-400 text-amber-500' : ''}`} aria-hidden="true" />
        </button>
        {shownImportant && (
          <div className="w-28">
            <CustomSelect
              size="sm"
              ariaLabel="Importance priority"
              value={shownImportance ?? 'Medium'}
              disabled={busy}
              onChange={(v) => void save({ is_important: true, importance: v as Importance })}
              options={IMPORTANCE_LEVELS.map((l) => ({ value: l, label: l }))}
            />
          </div>
        )}
        {saving && <Spinner size="xs" />}
      </div>
      {error && <p role="alert" className="text-label-sm text-light-error dark:text-dark-error">{error}</p>}
    </div>
  );
};
