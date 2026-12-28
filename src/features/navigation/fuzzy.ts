export interface FuzzyMatch {
  score: number;
  /** Positions in the text that matched, for highlighting. */
  indices: number[];
}

const SEPARATORS = new Set(["/", "\\", "-", "_", " ", "."]);

/**
 * Matches the query's characters in order, ignoring case. Ranks matches in
 * the file name above matches in folders, and consecutive characters and
 * word starts above scattered ones. Returns null when there is no match.
 */
export function fuzzyMatch(query: string, text: string): FuzzyMatch | null {
  const needle = query.toLowerCase().replace(/\s+/g, "");
  if (!needle) return { score: 0, indices: [] };
  const haystack = text.toLowerCase();
  const nameStart = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\")) + 1;

  // Prefer a match entirely inside the file name, then anywhere.
  const indices = matchFrom(needle, haystack, nameStart) ?? matchFrom(needle, haystack, 0);
  if (!indices) return null;

  let score = 0;
  indices.forEach((index, i) => {
    score += 1;
    if (i > 0 && indices[i - 1] === index - 1) score += 5;
    if (index === 0 || SEPARATORS.has(text[index - 1])) score += 8;
    if (index >= nameStart) score += 3;
  });
  // Shorter paths win ties.
  score -= text.length * 0.01;
  return { score, indices };
}

function matchFrom(needle: string, haystack: string, from: number): number[] | null {
  const indices: number[] = [];
  let position = from;
  for (const char of needle) {
    const found = haystack.indexOf(char, position);
    if (found < 0) return null;
    indices.push(found);
    position = found + 1;
  }
  return indices;
}
