import { useCallback, useEffect, useRef, useState } from 'react';
import { reportExamEvents, type ExamEventKind, type IntegrityState } from '../services/liveExam';

export const fullscreenSupported = () =>
  typeof document !== 'undefined' && Boolean(document.documentElement.requestFullscreen);

/** Called from a click handler: browsers only allow fullscreen after a user gesture. */
export const enterFullscreen = async (): Promise<boolean> => {
  if (!fullscreenSupported()) return false;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
    return true;
  } catch {
    return false;
  }
};

interface Options {
  examId: string;
  attemptId: string;
  maxViolations: number;
  policy: string;
  initialCount: number;
  /** Called when the server closed the attempt because the violation limit was reached. */
  onAutoSubmitted: () => void;
}

/**
 * Keeps the exam in fullscreen and records tab switches, fullscreen exits, copy/paste and right-click.
 * Events are queued and re-sent until the server accepts them, so a brief offline spell loses nothing.
 */
export function useExamIntegrity({ examId, attemptId, maxViolations, policy, initialCount, onAutoSubmitted }: Options) {
  const [count, setCount] = useState(initialCount);
  const [outOfFullscreen, setOutOfFullscreen] = useState(() => fullscreenSupported() && !document.fullscreenElement);
  const [notice, setNotice] = useState('');
  const queue = useRef<{ kind: ExamEventKind; duration_ms?: number }[]>([]);
  const sending = useRef(false);
  const hiddenAt = useRef<number | null>(null);
  const autoSubmitted = useRef(false);
  const onAutoSubmittedRef = useRef(onAutoSubmitted);
  onAutoSubmittedRef.current = onAutoSubmitted;

  const flush = useCallback(async () => {
    if (sending.current || queue.current.length === 0 || autoSubmitted.current) return;
    sending.current = true;
    const batch = queue.current.splice(0, 20);
    try {
      const res: IntegrityState = await reportExamEvents(examId, attemptId, batch);
      setCount(res.violation_count);
      if (res.auto_submitted) {
        autoSubmitted.current = true;
        onAutoSubmittedRef.current();
      }
    } catch {
      queue.current.unshift(...batch); // retry on the next event or tick
      queue.current = queue.current.slice(0, 100);
    } finally {
      sending.current = false;
    }
  }, [examId, attemptId]);

  const record = useCallback((kind: ExamEventKind, duration_ms?: number) => {
    queue.current.push({ kind, duration_ms });
    void flush();
  }, [flush]);

  useEffect(() => {
    if (!fullscreenSupported()) record('fullscreen_denied');
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt.current = Date.now();
      } else if (hiddenAt.current !== null) {
        record('tab_hidden', Date.now() - hiddenAt.current);
        hiddenAt.current = null;
        setNotice('Switching tabs is recorded and reported to your teacher.');
      }
    };
    const onFullscreen = () => {
      const out = fullscreenSupported() && !document.fullscreenElement;
      setOutOfFullscreen(out);
      if (out) record('fullscreen_exit');
    };
    const onBlur = () => { if (!document.hidden) record('window_blur'); };
    const block = (kind: ExamEventKind) => (e: Event) => { e.preventDefault(); record(kind); };
    const onCopy = block('copy');
    const onPaste = block('paste');
    const onMenu = block('contextmenu');
    const retry = window.setInterval(() => void flush(), 15000);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);
    window.addEventListener('blur', onBlur);
    document.addEventListener('copy', onCopy);
    document.addEventListener('paste', onPaste);
    document.addEventListener('contextmenu', onMenu);
    return () => {
      window.clearInterval(retry);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('copy', onCopy);
      document.removeEventListener('paste', onPaste);
      document.removeEventListener('contextmenu', onMenu);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [record, flush]);

  const returnToFullscreen = useCallback(async () => {
    if (await enterFullscreen()) setOutOfFullscreen(false);
  }, []);

  return { count, max: maxViolations, policy, outOfFullscreen, notice, returnToFullscreen };
}
