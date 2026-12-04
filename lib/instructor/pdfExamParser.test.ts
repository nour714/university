import { describe, expect, it } from 'vitest';
import { parseSolvedExamPdfText } from './pdfExamParser';

describe('parseSolvedExamPdfText', () => {
  it('parses English MCQ with Answer lines and points', () => {
    const sample = `
1. What is the time complexity of binary search? (2 marks)
A) O(n)
B) O(log n)
C) O(n^2)
D) O(1)
Answer: B
Explanation: Binary search halves the search space each step.

2. Which data structure uses FIFO order?
A) Stack
B) Queue *
C) Tree
D) Graph
`;

    const result = parseSolvedExamPdfText(sample);
    expect(result.warnings).toHaveLength(0);
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]).toMatchObject({
      questionType: 'mcq',
      points: 2,
      correctOptionId: 'opt_b',
      explanation: 'Binary search halves the search space each step.',
    });
    expect(result.questions[1]).toMatchObject({
      questionType: 'mcq',
      correctOptionId: 'opt_b',
    });
  });

  it('parses Arabic MCQ and True/False with Answer Key section', () => {
    const sample = `
س1: ما هي لغة برمجة الويب الأساسية في المتصفح؟
أ) Python
ب) JavaScript
ج) C++
د) Rust

س2: خوارزمية الترتيب السريع تعمل دائماً بتعقيد O(n) في أسوأ حالة. (صح / خطأ)
أ) صح
ب) خطأ

نموذج الإجابة
1. ب
2. خطأ
`;

    const result = parseSolvedExamPdfText(sample);
    expect(result.warnings).toHaveLength(0);
    expect(result.questions).toHaveLength(2);
    expect(result.questions[0]).toMatchObject({
      questionType: 'mcq',
      correctOptionId: 'opt_b',
    });
    expect(result.questions[1]).toMatchObject({
      questionType: 'true_false',
      correctOptionId: 'opt_b',
    });
  });

  it('preserves semantic answer key when False/خطأ is listed before True/صح (DOC-01)', () => {
    const sample = `
1. HTTP is a stateful protocol.
A) False
B) True
Answer: A

2. بايثون لغة برمجة مفسرة.
أ) خطأ
ب) صح
الإجابة: ب
`;

    const result = parseSolvedExamPdfText(sample);
    expect(result.warnings).toHaveLength(0);
    expect(result.questions).toHaveLength(2);
    // Question 1: A) False was marked correct -> normalized options ['صح', 'خطأ'] -> opt_b ('خطأ')
    expect(result.questions[0]).toMatchObject({
      questionType: 'true_false',
      correctOptionId: 'opt_b',
    });
    // Question 2: ب) صح was marked correct -> normalized options ['صح', 'خطأ'] -> opt_a ('صح')
    expect(result.questions[1]).toMatchObject({
      questionType: 'true_false',
      correctOptionId: 'opt_a',
    });
  });
});
