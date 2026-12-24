// 사진으로 단어 담기 (설계 D21)에서 주고받는 데이터 모양.

/** 화면에서 읽은 그림. data는 RGBA 순서 */
export interface Picture {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** 글자 줄 하나의 자리. 기울어진 네모(중심·크기·각도) + 휘어진 정도 */
export interface LineBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
  angle: number; // 라디안. 글이 흐르는 방향
  /** 가운데가 양 끝보다 아래로 처진 높이(px). 펼친 책의 휘어진 줄 */
  bend: number;
}

/** 읽은 글자 하나 */
export interface ReadChar {
  ch: string;
  conf: number; // 0~1
  at: number; // 줄 안에서의 가로 위치 0~1
  alt?: string; // 두 번째로 그럴듯한 글자
}

export interface ReadLine {
  box: LineBox;
  chars: ReadChar[];
  /** 형광펜이 칠해진 줄인가 */
  highlighted: boolean;
}

export type FieldName = 'en' | 'ko' | 'example' | 'exampleKo';

/** 단어 카드의 칸 하나 (단어 / 뜻 / 예문 / 예문 해석) */
export interface Field {
  /** 사진에서 읽은 그대로. 고치지 않는다 */
  raw: string;
  /** 지금 화면의 값 (사용자가 고치면 바뀐다) */
  text: string;
  confidence: number;
  uncertain: boolean;
  /** 다른 가능성. 자동으로 바꾸지 않고 고르게 한다 */
  candidates: string[];
  /** 사진 속 자리 */
  boxes: LineBox[];
}

export interface ScanEntry {
  en: Field;
  ko: Field;
  example: Field;
  exampleKo: Field;
  highlighted: boolean;
}

export interface ScanResult {
  /** 읽은 줄 전부, 읽은 그대로 */
  rawLines: string[];
  entries: ScanEntry[];
  /** 어느 단어에도 넣지 못한 줄 */
  unused: string[];
}

/** 글자 인식 엔진. 다른 엔진으로 바꾸려면 이 모양만 맞추면 된다 */
export interface OcrEngine {
  /** 바로 선 그림으로 맞춘 뒤 줄을 읽는다. turned: 시계 방향으로 돌린 횟수(90도 단위) */
  read(pic: Picture, opts: ReadOptions): Promise<{ lines: ReadLine[]; turned: 0 | 1 | 2 | 3; enhanced: Picture }>;
  /** 영어로만 다시 읽는다 (단어 칸 대조용) */
  readEnglish(pic: Picture, boxes: LineBox[]): Promise<ReadChar[][]>;
}

export interface ReadOptions {
  /** 방향을 스스로 찾을지 (일부만 다시 읽을 때는 끈다) */
  findTurn: boolean;
  onProgress?: (done: number, total: number) => void;
}
