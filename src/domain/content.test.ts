import { describe, expect, it } from 'vitest';
import { checkDictionary, checkGrammar, checkPart5, checkQuestion, compilePassage, countWords, findWord, type DictionarySource, type PassageSource, type GrammarSource, type Part5Source } from './content';

const dict: DictionarySource = {
  lexemes: [
    { id: 'order.n', lemma: 'order', pos: 'n', level: 'A2', tags: ['toeic'] },
    { id: 'ship.v', lemma: 'ship', pos: 'v', level: 'B1', tags: ['toeic'] },
  ],
  forms: [{ form: 'shipped', lexemeId: 'ship.v' }],
  senses: [
    { id: 'order.n.1', lexemeId: 'order.n', ko: '주문' },
    { id: 'ship.v.1', lexemeId: 'ship.v', ko: '배송하다' },
  ],
  families: [],
};

const passage = (words: PassageSource['sentences'][0]['words']): PassageSource => ({
  id: 'p-test', title: 't', level: 'A2', genre: 'email', topic: 'order', source: '직접 작성', license: 'own',
  sentences: [{ text: 'We shipped your order to the border.', ko: '주문하신 물건을 보냈습니다.', words }],
});

describe('사전 검사', () => {
  it('올바른 사전은 통과', () => {
    expect(checkDictionary(dict)).toEqual([]);
  });
  it('없는 단어를 가리키는 뜻을 잡는다', () => {
    const bad = { ...dict, senses: [...dict.senses, { id: 'go.v.1', lexemeId: 'go.v', ko: '가다' }] };
    expect(checkDictionary(bad).length).toBeGreaterThan(0);
  });
});

describe('글 만들기', () => {
  it('낱말 자리(token)를 계산한다', () => {
    const { passage: p, errors } = compilePassage(passage([{ text: 'shipped', sense: 'ship.v.1' }, { text: 'order', sense: 'order.n.1' }]), dict);
    expect(errors).toEqual([]);
    const s = p.sentences[0]!;
    expect(s.tokens.map((t) => s.text.slice(t.start, t.end))).toEqual(['shipped', 'order']);
    expect(p.wordCount).toBe(7);
  });
  it('order가 border 안에서 잡히지 않는다', () => {
    expect(findWord('to the border', 'order')).toBe(-1);
  });
  it('단어와 뜻이 안 맞으면 잡는다 (shipped에 주문 뜻)', () => {
    const { errors } = compilePassage(passage([{ text: 'shipped', sense: 'order.n.1' }]), dict);
    expect(errors).toHaveLength(1);
  });
  it('출처가 비면 잡는다', () => {
    const { errors } = compilePassage({ ...passage([]), source: '' }, dict);
    expect(errors).toHaveLength(1);
  });
  it("단어 수: it's 는 한 단어", () => {
    expect(countWords("It's a well-known store.")).toBe(4);
  });
});

describe('문제 검사', () => {
  it('정답 번호가 보기 밖이면 잡는다', () => {
    expect(checkQuestion({ id: 'q1', target: { examPointId: 'e1' }, part: 5, skill: 'pos', stem: 's', choices: ['a', 'b'], answer: 2, explanation: 'x' })).toHaveLength(1);
  });
});

describe('Part 5 검사', () => {
  const d: DictionarySource = {
    lexemes: [
      { id: 'success.n', lemma: 'success', pos: 'n', level: 'B1', tags: [] },
      { id: 'succeed.v', lemma: 'succeed', pos: 'v', level: 'B1', tags: [] },
      { id: 'successful.adj', lemma: 'successful', pos: 'adj', level: 'B1', tags: [] },
      { id: 'order.n', lemma: 'order', pos: 'n', level: 'A2', tags: [] },
    ],
    forms: [{ form: 'succeeded', lexemeId: 'succeed.v' }],
    senses: [],
    families: [{ familyId: 'success', lexemeId: 'success.n' }, { familyId: 'success', lexemeId: 'succeed.v' }, { familyId: 'success', lexemeId: 'successful.adj' }],
  };
  const src = (choices: string[], examPointId = 'ep.success'): Part5Source => ({
    source: '직접 작성', license: 'own',
    examPoints: [{ id: 'ep.success', lexemeId: 'success.n', exam: 'TOEIC', part: 5, type: 'pos-slot', note: '' }],
    questions: [{ id: 'q1', target: { examPointId }, part: 5, skill: 'pos', stem: 'The _____ of', choices, answer: 0, explanation: '명사 자리' }],
  });
  it('보기가 모두 단어 가족(변형 포함)이면 통과', () => {
    expect(checkPart5(src(['success', 'succeeded', 'successful']), d)).toEqual([]);
  });
  it('가족이 아닌 보기를 잡는다', () => {
    expect(checkPart5(src(['success', 'order']), d)).toHaveLength(1);
  });
  it('없는 출제 포인트를 잡는다', () => {
    expect(checkPart5(src(['success', 'succeed'], 'ep.none'), d)).toHaveLength(1);
  });
});

describe('문법 문제 검사', () => {
  const src = (over: Partial<GrammarSource['questions'][0]> = {}): GrammarSource => ({
    source: '직접 작성', license: 'own', lessons: [{ no: 7, title: '조동사', rule: '뒤는 맨몸' }],
    questions: [{ id: 'g1', target: { lessonNo: 7 }, part: 5, skill: 'verb', stem: 'You must _____ it.', choices: ['wear', 'wears'], answer: 0, explanation: '맨몸', ko: '입어야 한다', ...over }],
  });
  it('올바르면 통과', () => expect(checkGrammar(src())).toEqual([]));
  it('없는 강의를 가리키면 잡는다 (그 강의에 문제가 없는 것도)', () => expect(checkGrammar(src({ target: { lessonNo: 9 } }))).toHaveLength(2));
  it('같은 보기가 두 번이면 잡는다', () => expect(checkGrammar(src({ choices: ['wear', 'wear'] }))).toHaveLength(1));
  it('해석이 비면 잡는다', () => expect(checkGrammar(src({ ko: '' }))).toHaveLength(1));
});
