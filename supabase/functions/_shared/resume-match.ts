/** Shared lexical analysis for ResumeGPT. This module has no runtime dependencies. */
export const MAX_RESUME_MATCH_TEXT_LENGTH = 20_000;

export interface ResumeMatch {
  /** Term-frequency cosine similarity, expressed as a percentage. */
  similarityScore: number;
  /** Percentage of unique job-description keywords present in the resume. */
  keywordCoverage: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  resumeOnlyKeywords: string[];
}

export interface MatchJob {
  id: string;
  description: string;
}

export interface RankedJob extends ResumeMatch {
  id: string;
}

// Remove common English function words, while preserving technical names such
// as Go, C and R. Do not stem keywords: Java and JavaScript are distinct skills.
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "for",
  "from",
  "had",
  "has",
  "have",
  "he",
  "her",
  "here",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "me",
  "more",
  "my",
  "of",
  "on",
  "or",
  "our",
  "ours",
  "she",
  "should",
  "so",
  "some",
  "than",
  "that",
  "the",
  "their",
  "them",
  "these",
  "they",
  "this",
  "those",
  "to",
  "too",
  "up",
  "us",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "who",
  "will",
  "with",
  "would",
  "you",
  "your",
]);

function countTerms(text: string): Map<string, number> {
  const normalized = text.normalize("NFKC").toLowerCase();
  // Match words, dotted names (Node.js), and suffixes used by C++ and C#.
  // .NET is a special case because its leading dot is part of its name.
  const terms = normalized.matchAll(
    /\.net\b|[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*(?:\+\+|#)?/gu,
  );
  const counts = new Map<string, number>();
  for (const [term] of terms) {
    if (!/\p{L}/u.test(term) || STOP_WORDS.has(term)) continue;
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  return counts;
}

function sumSquares(counts: Map<string, number>): number {
  let sum = 0;
  for (const count of counts.values()) sum += count * count;
  return sum;
}

function percent(ratio: number): number {
  return Math.round(Math.max(0, Math.min(1, ratio)) * 10_000) / 100;
}

function compareTerms(
  resume: Map<string, number>,
  job: Map<string, number>,
): ResumeMatch {
  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];
  let dot = 0;

  for (const [term, jobCount] of job) {
    const resumeCount = resume.get(term);
    if (resumeCount !== undefined) {
      matchedKeywords.push(term);
      dot += resumeCount * jobCount;
    } else {
      missingKeywords.push(term);
    }
  }

  const denominator = Math.sqrt(sumSquares(resume)) *
    Math.sqrt(sumSquares(job));
  // An explicit locale keeps keyword ordering consistent across environments.
  const compareKeywords = (left: string, right: string): number =>
    left.localeCompare(right, "en");
  matchedKeywords.sort(compareKeywords);
  missingKeywords.sort(compareKeywords);
  const resumeOnlyKeywords = Array.from(resume.keys()).filter((term) =>
    !job.has(term)
  );
  resumeOnlyKeywords.sort(compareKeywords);
  return {
    similarityScore: denominator === 0 ? 0 : percent(dot / denominator),
    keywordCoverage: job.size === 0
      ? 0
      : percent(matchedKeywords.length / job.size),
    matchedKeywords,
    missingKeywords,
    resumeOnlyKeywords,
  };
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-explainable-resume-matching
//# The system SHALL compare a resume and job description using deterministic token similarity and report matched and missing keywords, with scores clearly labeled as similarity rather than hiring probability.
export function analyzeResume(
  resumeText: string,
  jobDescription: string,
): ResumeMatch {
  return compareTerms(countTerms(resumeText), countTerms(jobDescription));
}

/** Rank candidate jobs by lexical similarity; equal scores retain the input order. */
export function rankJobs(
  resumeText: string,
  jobs: readonly MatchJob[],
): RankedJob[] {
  const resume = countTerms(resumeText);
  return jobs
    .map((job) => ({
      id: job.id,
      ...compareTerms(resume, countTerms(job.description)),
    }))
    .sort((left, right) => right.similarityScore - left.similarityScore);
}

function vectorScale(vector: readonly number[]): number {
  let scale = 0;
  for (const value of vector) {
    if (!Number.isFinite(value)) {
      throw new RangeError(
        "Embedding vectors must contain only finite numbers",
      );
    }
    scale = Math.max(scale, Math.abs(value));
  }
  if (scale === 0) {
    throw new RangeError("Embedding vectors must have nonzero magnitude");
  }
  return scale;
}

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-semantic-similarity
//# The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.
/** Raw cosine similarity in [-1, 1], separate from lexical similarity percentages. */
export function cosineEmbeddingSimilarity(
  left: readonly number[],
  right: readonly number[],
): number {
  if (
    !Array.isArray(left) || !Array.isArray(right) || left.length === 0 ||
    left.length !== right.length
  ) {
    throw new RangeError(
      "Embedding vectors must have the same nonzero dimension",
    );
  }

  // Scale before squaring to avoid overflow or underflow on finite numbers.
  const leftScale = vectorScale(left);
  const rightScale = vectorScale(right);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index++) {
    const a = left[index] / leftScale;
    const b = right[index] / rightScale;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  const similarity = dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
  return Math.max(-1, Math.min(1, similarity));
}
