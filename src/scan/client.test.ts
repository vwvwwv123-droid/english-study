import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createScanner, type FromWorker, type ScanDone } from './client';

const pic = { data: new Uint8ClampedArray(4), width: 1, height: 1 };
const result = { entries: [], rawLines: [], unused: [], turned: 0, enhanced: pic } as ScanDone;

/** plan: 띄울 때마다 보낼 답. 빈 배열이면 멈춘 일꾼 */
function fake(plan: FromWorker[][]) {
  const made: { terminate: ReturnType<typeof vi.fn> }[] = [];
  const make = () => {
    const replies = plan[made.length] ?? [];
    const w = { onmessage: null as ((e: { data: FromWorker }) => void) | null, onerror: null, terminate: vi.fn(),
      postMessage: () => { for (const data of replies) queueMicrotask(() => w.onmessage?.({ data })); } };
    made.push(w);
    return w as unknown as Worker;
  };
  return { make, made };
}

beforeAll(() => { vi.stubGlobal('document', { baseURI: 'http://x/' }); });

describe('글자 인식 부르기', () => {
  it('멈추면 끄고 새로 띄워 한 번 더 한다', async () => {
    const f = fake([[], [{ type: 'done', result }]]);
    await expect(createScanner(f.make, { load: 10, read: 10 }).scan(pic, true, () => undefined)).resolves.toBe(result);
    expect(f.made).toHaveLength(2);
    expect(f.made[0]!.terminate).toHaveBeenCalled();
  });
  it('두 번 다 실패하면 이유를 알려 준다', async () => {
    const f = fake([[{ type: 'error', message: '첫 번째' }], [{ type: 'error', message: '파일 없음' }]]);
    await expect(createScanner(f.make).scan(pic, true, () => undefined)).rejects.toThrow('파일 없음');
    expect(f.made).toHaveLength(2);
  });
  it('그만두면 다시 시도하지 않는다', async () => {
    const f = fake([[]]);
    const s = createScanner(f.make);
    const p = s.scan(pic, true, () => undefined);
    s.close();
    await expect(p).rejects.toThrow('그만뒀어요');
    expect(f.made).toHaveLength(1);
  });
});
