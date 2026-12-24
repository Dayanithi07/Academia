import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { parseLocalInput, toLocalInput } from '../../lib/examStructure';

export interface DateTimePreset {
  label: string;
  getDate: () => Date;
}

interface DateTimePickerProps {
  value: string;
  onChange: (nextValue: string) => void;
  ariaLabel: string;
  presets?: DateTimePreset[];
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const QUICK_MINUTES = [0, 15, 30, 45];

export const DateTimePicker: React.FC<DateTimePickerProps> = ({
  value,
  onChange,
  ariaLabel,
  presets = [],
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const selectedDate = useMemo(() => parseLocalInput(value) ?? new Date(), [value]);
  const [viewYear, setViewYear] = useState(selectedDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());

  const hours24 = selectedDate.getHours();
  const isPm = hours24 >= 12;
  const hour12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  const minute = selectedDate.getMinutes();

  const [hourText, setHourText] = useState(String(hour12).padStart(2, '0'));
  const [minuteText, setMinuteText] = useState(String(minute).padStart(2, '0'));

  useEffect(() => {
    setHourText(String(hour12).padStart(2, '0'));
    setMinuteText(String(minute).padStart(2, '0'));
  }, [hour12, minute]);

  useEffect(() => {
    if (open) {
      setViewYear(selectedDate.getFullYear());
      setViewMonth(selectedDate.getMonth());
    }
  }, [open, selectedDate]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = Array(firstDay).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const today = new Date();
  const isSameDay = (d: Date, day: number) =>
    d.getFullYear() === viewYear && d.getMonth() === viewMonth && d.getDate() === day;

  const updateDate = (mutate: (next: Date) => void) => {
    const next = new Date(selectedDate.getTime());
    mutate(next);
    next.setSeconds(0, 0);
    onChange(toLocalInput(next));
  };

  const applyHour12 = (h12: number, pm: boolean) => {
    const clamped = Math.min(12, Math.max(1, h12));
    updateDate((d) => {
      d.setHours((clamped % 12) + (pm ? 12 : 0));
    });
  };

  const applyMinute = (m: number) => {
    const clamped = Math.min(59, Math.max(0, m));
    updateDate((d) => d.setMinutes(clamped));
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formattedDisplay = useMemo(() => {
    const parsed = parseLocalInput(value);
    if (!parsed) return 'Select date & time';
    const datePart = parsed.toLocaleDateString([], {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timePart = parsed.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
  }, [value]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString([], {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="w-full h-10 px-gutter-sm rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body text-body-md flex items-center justify-between gap-2 hover:border-light-primary dark:hover:border-dark-primary focus:outline-none focus:ring-2 focus:ring-light-primary/30 dark:focus:ring-dark-primary/30 cursor-pointer"
      >
        <span className="truncate tabular-nums">{formattedDisplay}</span>
        <Calendar className="w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`${ariaLabel} picker`}
          className="absolute left-0 mt-1.5 z-50 w-[310px] sm:w-[330px] rounded-md border border-light-outline dark:border-dark-outline bg-light-surface-container dark:bg-dark-surface-container shadow-lg p-3 flex flex-col gap-3"
        >
          {presets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pb-2 border-b border-light-outline dark:border-dark-outline">
              {presets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    const next = preset.getDate();
                    next.setSeconds(0, 0);
                    onChange(toLocalInput(next));
                  }}
                  className="px-2 py-1 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline hover:border-light-primary dark:hover:border-dark-primary font-label text-label-sm text-light-on-surface dark:text-dark-on-surface cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          {/* Month Header */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="p-1 rounded hover:bg-light-surface dark:hover:bg-dark-surface cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-label text-label-md font-semibold">{monthLabel}</span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="p-1 rounded hover:bg-light-surface dark:hover:bg-dark-surface cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w) => (
              <span
                key={w}
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant py-0.5"
              >
                {w}
              </span>
            ))}
            {calendarDays.map((day, idx) => {
              if (day === null) return <span key={`empty-${idx}`} />;
              const isSelected = isSameDay(selectedDate, day);
              const isToday = isSameDay(today, day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => updateDate((d) => d.setFullYear(viewYear, viewMonth, day))}
                  className={`h-8 rounded text-body-sm tabular-nums cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-semibold'
                      : isToday
                      ? 'border border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary hover:bg-light-surface dark:hover:bg-dark-surface'
                      : 'hover:bg-light-surface dark:hover:bg-dark-surface text-light-on-surface dark:text-dark-on-surface'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Direct Editable Time Selector */}
          <div className="pt-2 border-t border-light-outline dark:border-dark-outline flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                Time
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Hour"
                  maxLength={2}
                  value={hourText}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, '');
                    setHourText(raw);
                    if (raw !== '') {
                      const n = Number(raw);
                      if (n >= 1 && n <= 12) applyHour12(n, isPm);
                    }
                  }}
                  onBlur={() => {
                    const n = Number(hourText);
                    if (!hourText || Number.isNaN(n) || n < 1 || n > 12) {
                      const fixed = Math.min(12, Math.max(1, n || hour12));
                      applyHour12(fixed, isPm);
                      setHourText(String(fixed).padStart(2, '0'));
                    } else {
                      setHourText(String(n).padStart(2, '0'));
                    }
                  }}
                  className="w-12 h-8 text-center rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-mono text-mono-sm focus:outline-none focus:ring-2 focus:ring-light-primary/30"
                />
                <span className="font-mono text-mono-sm">:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  aria-label="Minute"
                  maxLength={2}
                  value={minuteText}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/[^0-9]/g, '');
                    setMinuteText(raw);
                    if (raw !== '') {
                      const n = Number(raw);
                      if (n >= 0 && n <= 59) applyMinute(n);
                    }
                  }}
                  onBlur={() => {
                    const n = Number(minuteText);
                    if (minuteText === '' || Number.isNaN(n) || n < 0 || n > 59) {
                      const fixed = Math.min(59, Math.max(0, Number.isNaN(n) ? minute : n));
                      applyMinute(fixed);
                      setMinuteText(String(fixed).padStart(2, '0'));
                    } else {
                      setMinuteText(String(n).padStart(2, '0'));
                    }
                  }}
                  className="w-12 h-8 text-center rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface font-mono text-mono-sm focus:outline-none focus:ring-2 focus:ring-light-primary/30"
                />
                <div className="inline-flex rounded border border-light-outline dark:border-dark-outline overflow-hidden">
                  {(['AM', 'PM'] as const).map((period) => {
                    const active = (period === 'PM') === isPm;
                    return (
                      <button
                        key={period}
                        type="button"
                        onClick={() => applyHour12(hour12, period === 'PM')}
                        className={`px-2 h-8 font-label text-label-sm cursor-pointer ${
                          active
                            ? 'bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary'
                            : 'bg-light-surface dark:bg-dark-surface text-light-on-surface-variant dark:text-dark-on-surface-variant'
                        }`}
                      >
                        {period}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {QUICK_MINUTES.map((qm) => (
                  <button
                    key={qm}
                    type="button"
                    onClick={() => applyMinute(qm)}
                    className={`px-2 py-0.5 rounded border font-mono text-mono-sm cursor-pointer ${
                      minute === qm
                        ? 'bg-light-accent-tint dark:bg-dark-accent-tint border-light-accent dark:border-dark-accent'
                        : 'border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface hover:bg-light-surface-container-hover'
                    }`}
                  >
                    :{String(qm).padStart(2, '0')}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1 rounded bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm cursor-pointer hover:opacity-90"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
