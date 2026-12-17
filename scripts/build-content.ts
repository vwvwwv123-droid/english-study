// 콘텐츠 원본(content-src/) → 검사 → public/content/*.json
// 오류가 하나라도 있으면 파일을 만들지 않고 실패한다 (설계 6장, N5).
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkDictionary, compilePassage, type DictionarySource, type PassageSource } from '../src/domain/content';

const SRC = 'content-src';
const OUT = join('public', 'content');
const CONTENT_VERSION = 1;

const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, 'utf8')) as T;

const dict = await readJson<DictionarySource>(join(SRC, 'dictionary.json'));
const errors = checkDictionary(dict);

const files = (await readdir(join(SRC, 'passages'))).filter((f) => f.endsWith('.json')).sort();
const passages = [];
for (const f of files) {
  const src = await readJson<PassageSource>(join(SRC, 'passages', f));
  if (src.id + '.json' !== f) errors.push(`파일 이름과 글 id가 다름: ${f} / ${src.id}`);
  const r = compilePassage(src, dict);
  errors.push(...r.errors);
  passages.push(r.passage);
}

if (errors.length) {
  console.error(`콘텐츠 검사 실패 (${errors.length}건)`);
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}

await mkdir(join(OUT, 'passages'), { recursive: true });
await writeFile(join(OUT, 'dictionary.json'), JSON.stringify({ version: CONTENT_VERSION, ...dict }));
await writeFile(
  join(OUT, 'passages.json'),
  JSON.stringify({
    version: CONTENT_VERSION,
    passages: passages.map(({ sentences, ...meta }) => meta),
  }),
);
for (const p of passages) await writeFile(join(OUT, 'passages', p.id + '.json'), JSON.stringify(p));
console.log(`콘텐츠 검사 통과: 단어 ${dict.lexemes.length}, 뜻 ${dict.senses.length}, 글 ${passages.length}`);
