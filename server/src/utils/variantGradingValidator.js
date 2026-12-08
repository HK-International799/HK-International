const validNumber = (n, max) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= max;
const validText = (s) => typeof s === "string" && s.length <= 800;
export const validateGradingResult = (data, scheme) => {
  if (!data || !Array.isArray(data.questions) || data.questions.length !== scheme.questions.length || !validText(data.overallFeedback) || !validNumber(data.confidence, 1)) throw new Error("Invalid result schema");
  const seen = new Set(); let total = 0;
  const questions = data.questions.map(q => {
    const expected = scheme.questions.find(x => x.id === q.id);
    if (!expected || seen.has(q.id) || q.maxScore !== expected.marks || !validNumber(q.score, expected.marks) || !validNumber(q.confidence, 1) || !validText(q.feedback)) throw new Error("Invalid question result");
    seen.add(q.id); total += q.score;
    return { id: q.id, score: q.score, maxScore: q.maxScore, confidence: q.confidence, feedback: q.feedback };
  });
  if (!validNumber(data.total, scheme.totalMarks) || Math.abs(total - data.total) > 0.000001) throw new Error("Invalid total");
  return { questions, total, confidence: data.confidence, overallFeedback: data.overallFeedback,
    suggestedPass: total >= scheme.passingMarks,
    needsHumanReview: data.confidence < 0.75 || questions.some(q => q.confidence < 0.75) || Math.abs(total - scheme.passingMarks) <= scheme.totalMarks * 0.05 };
};
