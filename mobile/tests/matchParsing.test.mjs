// Match-the-following parsing: items must come out exactly as written (they used to lose their first letter or digit).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { parseMatchFromText } from '../src/components/question/parsing.js';

const require = createRequire(import.meta.url);
const word = require('../../backend/services/wordExport.js');

const q = (c1, c2) => ({ questionText: `Match the following.\n\nColumn I\n${c1.join('\n')}\n\nColumn II\n${c2.join('\n')}` });

const cases = {
    'items that start with A, B or I': [['Acetic acid', 'Ammonia', 'Benzene', 'Iron'], ['Weak acid', 'Weak base', 'Hydrocarbon', 'Metal']],
    'items with a decimal or locant': [['1.5 eV', '2.5 eV', 'p-nitrophenol', '2-butene'], ['Ground state', 'First excited', 'Acidic', 'Alkene']],
    'items that start with the word "with" or a capital I': [['Iodine', 'Isotope', 'Ion', 'Insulator'], ['Halogen', 'Same Z', 'Charged', 'No current']]
};

for (const [name, [left, right]] of Object.entries(cases)) {
    test(`browser parser: ${name}`, () => {
        const { pairs } = parseMatchFromText(q(left, right));
        assert.deepEqual(pairs.map(p => p.left), left);
        assert.deepEqual(pairs.map(p => p.right), right);
    });
    test(`Word export parser: ${name}`, () => {
        const { pairs } = word.parseMatchFromText(q(left, right));
        assert.deepEqual(pairs.map(p => p.left), left);
        assert.deepEqual(pairs.map(p => p.right), right);
    });
}

test('real labels and headers are still removed', () => {
    const labelled = { questionText: 'Match the following.\n\nColumn I\n(A) Acetic acid\n(B) Benzene\n(C) Iron\n\nColumn II\n(p) Weak acid\n(q) Hydrocarbon\n(r) Metal' };
    const { pairs } = parseMatchFromText(labelled);
    assert.deepEqual(pairs.map(p => p.left), ['Acetic acid', 'Benzene', 'Iron']);
    assert.deepEqual(pairs.map(p => p.right), ['Weak acid', 'Hydrocarbon', 'Metal']);
});

// Columns written as one LaTeX table (the question shows correctly on the card, but the printed paper and the Word export
// used to cut it at "Column-I" and print pieces such as "} &", "text{", "hline" inside a 2-column match table).
import { buildQuestionPreview } from '../src/components/question/previewModel.js';

const TABLE = String.raw`$$\begin{array}{|l|l|l|} \hline \text{Column-I} & \text{Column-II} & \text{Column-III} \\ \hline \text{(A) Commensalism} & \text{(i) One inhibited, other unaffected} & \text{(P) Orchid on mango} \\ \text{(B) Parasitism} & \text{(ii) One benefitted, other unaffected} & \text{(Q) Cuckoo and Crow} \\ \text{(C) Mutualism} & \text{(iii) Both are benefitted} & \text{(R) Mycorrhiza} \\ \text{(D) Amensalism} & \text{(iv) One benefitted, other harmed} & \text{(S) Parthenium} \\ \hline \end{array}$$`;
const latexMatch = {
    type: 'MATCH',
    questionText: `Match the column-I, II and III and select the correct one :\n${TABLE}`,
    options: ['A-(ii)-P, B-(iv)-Q, C-(iii)-R, D-(i)-S', 'A-(ii)-P, B-(iv)-Q, C-(i)-S, D-(i)-R', 'A-(iii)-R, B-(ii)-P, C-(iv)-Q, D-(i)-S', 'A-(iv)-P, B-(iii)-Q, C-(i)-R, D-(ii)-S'],
};
const wholeTable = String.raw`\begin{array}{|l|l|l|}` ;

test('LaTeX table columns: the browser parser keeps the whole table', () => {
    const { pairs, introText } = parseMatchFromText(latexMatch);
    assert.equal(pairs.length, 0);
    assert.ok(introText.includes(wholeTable) && introText.includes(String.raw`\end{array}`));
    assert.ok(introText.includes('(S) Parthenium'));
});

test('LaTeX table columns: the Word export parser keeps the whole table', () => {
    const { pairs, introText } = word.parseMatchFromText(latexMatch);
    assert.equal(pairs.length, 0);
    assert.ok(introText.includes(wholeTable) && introText.includes(String.raw`\end{array}`));
});

test('LaTeX table columns: the paper shows it as an ordinary question with the full table', () => {
    const m = buildQuestionPreview(latexMatch);
    assert.equal(m.kind, 'mcq');
    assert.equal(m.columns, null);
    assert.ok(m.stem.includes(wholeTable) && m.stem.includes(String.raw`\end{array}`));
    assert.ok(m.stem.includes('(D) Amensalism'));
    assert.equal(m.options.length, 4);
});

test('plain-text Column I / Column II questions still split into pairs', () => {
    const plain = { type: 'MATCH', questionText: 'Match the following.\n\nColumn I\n(A) Commensalism\n(B) Parasitism\n\nColumn II\n(p) Orchid on mango\n(q) Cuckoo and Crow' };
    assert.equal(parseMatchFromText(plain).pairs.length, 2);
    assert.equal(word.parseMatchFromText(plain).pairs.length, 2);
    assert.equal(buildQuestionPreview(plain).kind, 'match');
});
