export type Change = 'Added' | 'Removed' | 'Edited' | 'Moved' | 'Unchanged';
export interface Difference {
  key: string;
  change: Change;
  before?: string;
  after?: string;
}

function lines(text: string) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function words(line: string) {
  return line.toLowerCase().match(/[\p{L}\d+#.]+/gu) ?? [];
}

// Index each occurrence separately, including duplicate bullets. Exact matches
// take priority over edited lines that happen to share the same words.
function indexBy(values: string[], tokens: (line: string) => string[], used: Set<number>) {
  const index = new Map<string, number[]>();
  for (let i = values.length - 1; i >= 0; i--) {
    if (used.has(i)) continue;
    for (const token of tokens(values[i])) {
      const occurrences = index.get(token) ?? [];
      occurrences.push(i);
      index.set(token, occurrences);
    }
  }
  return (line: string) => {
    for (const token of tokens(line)) {
      const occurrences = index.get(token);
      while (occurrences?.length) {
        const position = occurrences.pop()!;
        if (used.has(position)) continue;
        used.add(position);
        return position;
      }
    }
    return undefined;
  };
}

export function compareResumeLines(original: string, revised: string, mode: 'text' | 'source' = 'text'): Difference[] {
  const split = mode === 'source' ? (text: string) => text.split('\n') : lines;
  const before = split(original);
  const after = split(revised);
  const used = new Set<number>();
  const exact = after.map(indexBy(before, line => [line], used));
  const edited = indexBy(before, words, used);
  // An insertion alone doesn't move the remaining bullets. Mark only inversions.
  let lowest = before.length;
  const minimum = [...exact].reverse().map(i => {
    lowest = Math.min(lowest, i ?? lowest);
    return lowest;
  }).reverse();
  let highest = -1;
  const changes: Difference[] = after.map((line, i) => {
    const key = 'new-' + i;
    const position = exact[i];
    if (position === undefined) {
      const previous = edited(line);
      return previous === undefined ? { key, change: 'Added', after: line }
        : { key, change: 'Edited', before: before[previous], after: line };
    }
    highest = Math.max(highest, position);
    const moved = position < highest || position > minimum[i];
    return { key, change: moved ? 'Moved' : 'Unchanged', before: line, after: line };
  });
  before.forEach((line, i) => {
    if (!used.has(i)) changes.push({ key: 'old-' + i, change: 'Removed', before: line });
  });
  return changes;
}
