export interface DiffSegment {
  kind: 'same' | 'removed' | 'added';
  text: string;
}

/** Word-level LCS diff for highlighting only the edited part of a question stem/option. */
export function diffWords(oldText: string, newText: string): DiffSegment[] {
  const a = oldText.split(/(\s+)/).filter((t) => t.length > 0);
  const b = newText.split(/(\s+)/).filter((t) => t.length > 0);
  const m = a.length;
  const n = b.length;

  // Guard against very long texts; fall back to full replace diff
  if (m * n > 20_000) {
    if (oldText === newText) return [{ kind: 'same', text: newText }];
    return [
      ...(oldText ? [{ kind: 'removed' as const, text: oldText }] : []),
      ...(newText ? [{ kind: 'added' as const, text: newText }] : []),
    ];
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? 1 + dp[i + 1][j + 1] : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const raw: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ kind: 'removed', text: a[i] });
      i++;
    } else {
      raw.push({ kind: 'added', text: b[j] });
      j++;
    }
  }
  while (i < m) raw.push({ kind: 'removed', text: a[i++] });
  while (j < n) raw.push({ kind: 'added', text: b[j++] });

  const merged: DiffSegment[] = [];
  for (const seg of raw) {
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === seg.kind) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}
