import type { Dictionary } from './dictionary';
import type { UserWord } from './types';

export interface NewWordContext {
  id: string; // 기기에서 만든 UUID
  userId: string;
  now: string; // ISO 시각
}

/** 사전의 뜻 하나를 단어장에 담는다. 읽던 글·문장을 같이 저장한다 (공부 원리: 단어는 문장 속에서). */
export function wordFromSense(
  senseId: string,
  ctx: NewWordContext,
  source?: { passageId: string; sentenceNo: number },
): UserWord {
  return {
    id: ctx.id,
    userId: ctx.userId,
    senseId,
    addedAt: ctx.now,
    ...(source ? { sourcePassageId: source.passageId, sourceSentenceNo: source.sentenceNo } : {}),
  };
}

/** 사전에 없는 단어를 직접 입력한다. 영어와 뜻이 모두 있어야 한다. */
export function customWord(text: string, ko: string, ctx: NewWordContext, example?: { en: string; ko: string }): UserWord | { error: string } {
  const en = text.trim();
  const meaning = ko.trim();
  if (!/^[A-Za-z][A-Za-z '’-]*$/.test(en)) return { error: '영어 단어(또는 표현)를 입력하세요' };
  if (!meaning) return { error: '뜻을 입력하세요' };
  return { id: ctx.id, userId: ctx.userId, customText: en, customKo: meaning, addedAt: ctx.now,
    ...(example?.en.trim() ? { customExample: example.en.trim(), ...(example.ko.trim() ? { customExampleKo: example.ko.trim() } : {}) } : {}) };
}

/** 이미 담은 뜻인가 (같은 뜻을 두 번 담지 않는다) */
export function isSaved(words: UserWord[], senseId: string): boolean {
  return words.some((w) => w.senseId === senseId);
}

/** 이미 직접 입력한 단어인가 (대소문자 무시) */
export function isCustomSaved(words: UserWord[], text: string): boolean {
  const t = text.trim().toLowerCase();
  return words.some((w) => w.customText?.toLowerCase() === t);
}

/** 화면에 보일 영어·뜻 */
export function displayOf(w: UserWord, dict: Dictionary): { en: string; ko: string } {
  if (w.senseId) {
    const sense = dict.sense(w.senseId);
    const lexeme = sense ? dict.lexeme(sense.lexemeId) : undefined;
    return { en: lexeme?.lemma ?? w.senseId, ko: sense?.ko ?? '(사전에서 지워진 뜻)' };
  }
  return { en: w.customText ?? '', ko: w.customKo ?? '' };
}

/** 단어장 정렬: 최근에 담은 것부터 */
export function newestFirst(words: UserWord[]): UserWord[] {
  return [...words].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}
