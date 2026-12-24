// 화면 쪽에서 글자 인식을 부르는 창구. 시간 제한과 재시도를 여기서 맡는다.
import type { Picture, ScanResult } from '../domain/scan/types';

export interface ToWorker { base: string; data: ArrayBuffer; width: number; height: number; findTurn: boolean }
export type ScanDone = ScanResult & { turned: 0 | 1 | 2 | 3; enhanced: Picture };
export type Progress = { step: 'load' | 'read'; done: number; total: number };
export type FromWorker = ({ type: 'progress' } & Progress) | { type: 'done'; result: ScanDone } | { type: 'error'; message: string };

/** 이 시간 동안 아무 소식이 없으면 멈춘 것으로 본다. 파일 받기는 느린 인터넷을 생각해 길게 */
const QUIET_MS = { load: 180_000, read: 45_000 };

export interface Scanner {
  scan(pic: Picture, findTurn: boolean, onProgress: (p: Progress) => void): Promise<ScanDone>;
  close(): void;
}

export function createScanner(makeWorker: () => Worker = () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), quiet = QUIET_MS): Scanner {
  let worker: Worker | undefined;
  let cancel: (() => void) | undefined;
  let closed = false;
  const stop = () => { worker?.terminate(); worker = undefined; };

  const once = (pic: Picture, findTurn: boolean, onProgress: (p: Progress) => void) => new Promise<ScanDone>((resolve, reject) => {
    const w = (worker ??= makeWorker());
    let timer: ReturnType<typeof setTimeout>;
    const fail = (message: string) => { clearTimeout(timer); stop(); reject(new Error(message)); };
    const wait = (step: 'load' | 'read') => {
      clearTimeout(timer);
      timer = setTimeout(() => fail(step === 'load' ? '인식 파일을 받다가 멈췄어요. 인터넷 연결을 확인해 주세요' : '사진을 읽다가 멈췄어요'), quiet[step]);
    };
    cancel = () => fail('그만뒀어요');
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'progress') { wait(m.step); onProgress(m); return; }
      if (m.type === 'error') { fail(m.message); return; }
      clearTimeout(timer);
      resolve(m.result);
    };
    w.onerror = (e) => fail(e.message || '글자 인식을 시작하지 못했어요');
    wait('load');
    const data = pic.data.slice().buffer as ArrayBuffer; // 넘기면 사라지므로 복사본을 보낸다 (재시도용)
    w.postMessage({ base: new URL('./ocr/', document.baseURI).href, data, width: pic.width, height: pic.height, findTurn } satisfies ToWorker, [data]);
  });

  return {
    async scan(pic, findTurn, onProgress) {
      try {
        return await once(pic, findTurn, onProgress);
      } catch (e) {
        if (closed) throw e;
        return once(pic, findTurn, onProgress); // 새로 띄워서 한 번 더
      }
    },
    close() { closed = true; cancel?.(); stop(); },
  };
}
