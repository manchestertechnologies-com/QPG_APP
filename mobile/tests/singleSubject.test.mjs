import test from 'node:test';
import assert from 'node:assert/strict';
import { singleSubjectPattern, planSubjectOf, subjectNamesFor } from '../src/papers/examTypes.js';

test('one-subject papers follow the exam patterns: NEET 45, JEE 25, CET 60', () => {
    assert.deepEqual(singleSubjectPattern('NEET', 'Physics'), { subjects: ['Physics'], duration: 45, questions: 45 });
    assert.deepEqual(singleSubjectPattern('NEET', 'Biology'), { subjects: ['Botany', 'Zoology'], duration: 90, questions: 90 });
    assert.deepEqual(singleSubjectPattern('JEE', 'Mathematics'), { subjects: ['Mathematics'], duration: 60, questions: 25 });
    assert.deepEqual(singleSubjectPattern('CET', 'Biology'), { subjects: ['Biology'], duration: 80, questions: 60 });
    assert.equal(singleSubjectPattern('NEET', 'Mathematics'), null);
    assert.equal(singleSubjectPattern('JEE', 'Biology'), null);
    assert.deepEqual(singleSubjectPattern('ASSIGNMENT', 'Chemistry').subjects, ['Chemistry']);
});

test('subject names map to the account subject', () => {
    assert.equal(planSubjectOf('Maths'), 'Mathematics');
    assert.equal(planSubjectOf('Zoology'), 'Biology');
    assert.deepEqual(subjectNamesFor('Biology'), ['Biology', 'Botany', 'Zoology']);
    assert.deepEqual(subjectNamesFor('Physics'), ['Physics']);
});
