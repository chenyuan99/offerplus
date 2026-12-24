import assert from "node:assert/strict";
import {
  analyzeResume,
  cosineEmbeddingSimilarity,
  rankJobs,
} from "./resume-match.ts";

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-explainable-resume-matching
//# The system SHALL compare a resume and job description using deterministic token similarity and report matched and missing keywords, with scores clearly labeled as similarity rather than hiring probability.
Deno.test("lexical cosine retains term frequency and measures unique keyword coverage separately", () => {
  // Legacy ResumeGPT used CountVectorizer followed by cosine_similarity.
  // Vectors over Java, Python, Scala are (2,1,0) and (1,0,1).
  assert.deepEqual(analyzeResume("Java JAVA Python", "java Scala"), {
    similarityScore: 63.25,
    keywordCoverage: 50,
    matchedKeywords: ["java"],
    missingKeywords: ["scala"],
    resumeOnlyKeywords: ["python"],
  });
  assert.equal(analyzeResume("Java", "JAVA java java").keywordCoverage, 100);
});

Deno.test("technical punctuation and case remain meaningful", () => {
  const result = analyzeResume(
    "C++ C# .NET NODE.JS Java",
    "C++, c#, .net, Node.js, JavaScript, C and NET",
  );
  assert.deepEqual(result.matchedKeywords, [".net", "c#", "c++", "node.js"]);
  assert.deepEqual(result.missingKeywords, ["c", "javascript", "net"]);
  assert.deepEqual(result.resumeOnlyKeywords, ["java"]);
  assert.equal(result.keywordCoverage, 57.14);
});

Deno.test("keyword lists use consistent alphabetical ordering for accented words", () => {
  const result = analyzeResume(
    "zebra éclair zulu äther",
    "zebra éclair mango ábaco",
  );
  assert.deepEqual(result.matchedKeywords, ["éclair", "zebra"]);
  assert.deepEqual(result.missingKeywords, ["ábaco", "mango"]);
  assert.deepEqual(result.resumeOnlyKeywords, ["äther", "zulu"]);
});

Deno.test("identical terms have full similarity; no overlap has zero similarity", () => {
  assert.equal(
    analyzeResume("Java Python Python", "PYTHON Java Python").similarityScore,
    100,
  );
  assert.equal(analyzeResume("Java", "JavaScript").similarityScore, 0);
  assert.equal(analyzeResume("Java", "JavaScript").keywordCoverage, 0);
});

Deno.test("common function words and numbers do not inflate scores; Unicode words are supported", () => {
  assert.deepEqual(
    analyzeResume("This is a résumé for 2026", "RÉSUMÉ and the 2025"),
    {
      similarityScore: 100,
      keywordCoverage: 100,
      matchedKeywords: ["résumé"],
      missingKeywords: [],
      resumeOnlyKeywords: [],
    },
  );
  assert.equal(analyzeResume("Go C R", "Go C R").similarityScore, 100);
});

Deno.test("empty or tokenless inputs produce zero scores without NaN", () => {
  assert.deepEqual(analyzeResume("", " and ... "), {
    similarityScore: 0,
    keywordCoverage: 0,
    matchedKeywords: [],
    missingKeywords: [],
    resumeOnlyKeywords: [],
  });
  assert.deepEqual(analyzeResume("", "Java").missingKeywords, ["java"]);
  assert.deepEqual(analyzeResume("Java", "").resumeOnlyKeywords, ["java"]);
});

Deno.test("ranking returns the best jobs first, keeps ties stable and preserves inputs", () => {
  const jobs = [
    { id: "unrelated", description: "React" },
    { id: "partial", description: "Java Scala" },
    { id: "best", description: "Java Java Python" },
    { id: "tied", description: "python java java" },
  ];
  const ranked = rankJobs("Java Java Python", jobs);
  assert.deepEqual(ranked.map((job) => job.id), [
    "best",
    "tied",
    "partial",
    "unrelated",
  ]);
  assert.deepEqual(ranked.map((job) => job.similarityScore), [
    100,
    100,
    63.25,
    0,
  ]);
  assert.equal(ranked[0].keywordCoverage, 100);
  assert.deepEqual(jobs.map((job) => job.id), [
    "unrelated",
    "partial",
    "best",
    "tied",
  ]);
  assert.deepEqual(rankJobs("Java", []), []);
});

//= openspec/changes/integrate-resumegpt/specs/resume-analysis/spec.md#requirement-semantic-similarity
//# The system SHALL support optional embedding-based similarity separately from lexical similarity and SHALL reject incompatible or invalid vectors.
Deno.test("embedding similarity represents cosine separately and preserves negative similarity", () => {
  assert.ok(Math.abs(cosineEmbeddingSimilarity([1, 1], [1, 1]) - 1) < 1e-12);
  assert.equal(cosineEmbeddingSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineEmbeddingSimilarity([1, 0], [-1, 0]), -1);
  assert.ok(
    Math.abs(cosineEmbeddingSimilarity([1, 1], [1, 0]) - Math.SQRT1_2) < 1e-12,
  );
  assert.equal(cosineEmbeddingSimilarity([1e308, 0], [1e-300, 0]), 1);
});

Deno.test("embedding similarity rejects invalid dimensions, nonfinite values and zero vectors", () => {
  for (
    const [left, right] of [
      [[], []],
      [[1], [1, 2]],
      [[NaN], [1]],
      [[1], [Infinity]],
      [[0, 0], [1, 2]],
      [[1], [0]],
    ]
  ) {
    assert.throws(() => cosineEmbeddingSimilarity(left, right), RangeError);
  }
});

//= openspec/changes/improve-resume-workflows/specs/resume-workflows/spec.md#requirement-skill-matching
//# Resume matching SHALL preserve technical phrases, distinguish labeled qualifications and ignore unrelated hiring boilerplate.
Deno.test("section-aware matches ignore hiring copy and preserve domain skills", () => {
  const resume = "Java Spring Boot SQL";
  const job = "Required: Java, Spring Boot, SQL, Kafka.";
  const match = analyzeResume(resume, job);
  assert.deepEqual(analyzeResume(resume, "Required: Java, Spring Boot, SQL, Kafka. We offer competitive benefits. We are an equal opportunity employer."), match);
  assert.equal(match.keywordCoverage, 75);
  assert.deepEqual(match.missingKeywords, ["kafka"]);
  assert.deepEqual(match.requiredKeywords, ["java", "spring boot", "sql", "kafka"]);
  const labeled = analyzeResume(resume, "Benefits:\nHealth insurance\nRequired skills:\nBuilding employee benefits systems\nPreferred: C++");
  assert.ok(labeled.requiredKeywords?.includes("benefits"));
  assert.deepEqual(labeled.preferredKeywords, ["c++"]);
  assert.ok(!labeled.missingKeywords.includes("insurance"));
});
