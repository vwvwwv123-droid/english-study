import { familyOf, type DictionarySource } from './content';
import { buildLemmaIndex, findLexemes, type LemmaIndex } from './lemma';
import type { Lexeme, Sense } from './types';

/** 앱 사전. 기기에 받아 둔 dictionary.json으로 만들고, 서버에 묻지 않는다 (N2). */
export class Dictionary {
  private readonly senses: Map<string, Sense>;
  private readonly lexemes: Map<string, Lexeme>;
  private readonly sensesByLexeme = new Map<string, Sense[]>();
  private readonly index: LemmaIndex;
  private readonly families: DictionarySource['families'];

  constructor(src: DictionarySource) {
    this.senses = new Map(src.senses.map((s) => [s.id, s]));
    this.lexemes = new Map(src.lexemes.map((l) => [l.id, l]));
    for (const s of src.senses) {
      const list = this.sensesByLexeme.get(s.lexemeId) ?? [];
      list.push(s);
      this.sensesByLexeme.set(s.lexemeId, list);
    }
    this.index = buildLemmaIndex(src.lexemes, src.forms);
    this.families = src.families;
  }

  /** 단어 가족 (예: success → success, succeed, successful, successfully). 사전 순서대로 */
  familyOf(lexemeId: string): Lexeme[] {
    const ids = familyOf(lexemeId, this.families);
    return [...ids].map((id) => this.lexemes.get(id)).filter((l): l is Lexeme => l !== undefined);
  }

  sense(id: string): Sense | undefined {
    return this.senses.get(id);
  }

  lexeme(id: string): Lexeme | undefined {
    return this.lexemes.get(id);
  }

  /** 모든 뜻 (뜻 고르기 퀴즈의 다른 보기용) */
  allSenses(): Sense[] {
    return [...this.senses.values()];
  }

  sensesOf(lexemeId: string): Sense[] {
    return this.sensesByLexeme.get(lexemeId) ?? [];
  }

  /** 글에 나온 모양으로 찾기 (예: "went" → go의 뜻들). 없으면 빈 배열. */
  lookup(raw: string): { lexeme: Lexeme; senses: Sense[] }[] {
    return findLexemes(raw, this.index)
      .map((id) => this.lexemes.get(id))
      .filter((l): l is Lexeme => l !== undefined)
      .map((lexeme) => ({ lexeme, senses: this.sensesOf(lexeme.id) }));
  }
}
