// 사진 글자 인식 파일을 public/ocr/에 준비한다 (git에는 올리지 않는다).
// 버전(커밋 번호)과 파일 지문(sha256)을 고정해서, 받은 파일이 다르면 멈춘다.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const OUT = 'public/ocr/';
const HF = 'https://huggingface.co/PaddlePaddle/';
// PP-OCRv5 모바일 모델, Apache License 2.0, PaddlePaddle
const FILES = [
  { url: 'PP-OCRv5_mobile_det_onnx/resolve/e6f4fa85f00e168c862bc462aebca69eef9b3d3d/inference.onnx', as: 'detect.onnx', sha: 'a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d' },
  { url: 'korean_PP-OCRv5_mobile_rec_onnx/resolve/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.onnx', as: 'korean.onnx', sha: '92f0b7785e64fc9090106a241cf4c1eb97472824558272751b88a2a4476d3a08' },
  { url: 'korean_PP-OCRv5_mobile_rec_onnx/resolve/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.yml', as: 'korean.yml', sha: 'f757fa1c40e99edcf27e9cce879b93eb2a51fa46f5ef39095689b8c37dd75998' },
  { url: 'en_PP-OCRv5_mobile_rec_onnx/resolve/3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b/inference.onnx', as: 'english.onnx', sha: 'b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f' },
  { url: 'en_PP-OCRv5_mobile_rec_onnx/resolve/3fafbc3b5dcf93dd72add9f48368be8a3a2cd33b/inference.yml', as: 'english.yml', sha: '27e91d0582f40168aa218303c76e184bc78fa7a5d105aad0cfbad8458b441067' },
];

const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
mkdirSync(OUT, { recursive: true });

await Promise.all(FILES.map(async (f) => {
  if (existsSync(OUT + f.as) && sha(readFileSync(OUT + f.as)) === f.sha) return;
  for (let tries = 1; ; tries++) {
    try {
      const res = await fetch(HF + f.url, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = new Uint8Array(await res.arrayBuffer());
      if (sha(body) !== f.sha) throw new Error('파일 지문이 다릅니다');
      writeFileSync(OUT + f.as, body);
      console.log(`받음: ${f.as} (${(body.length / 1e6).toFixed(1)}MB)`);
      return;
    } catch (e) {
      if (tries >= 3) throw new Error(`${f.as}를 받지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}));

// 모델 설정 파일의 글자 목록만 꺼낸다 (한 줄에 "  - 가" 꼴)
for (const name of ['korean', 'english']) {
  const list = readFileSync(`${OUT}${name}.yml`, 'utf8').split('character_dict:')[1]!.split(/\r?\n/).filter((l) => /^\s*- /.test(l)).map((l) => {
    const v = l.replace(/^\s*- /, '');
    return /^'.*'$/.test(v) ? v.slice(1, -1).replace(/''/g, "'") : /^".*"$/.test(v) ? (JSON.parse(v) as string) : v;
  });
  writeFileSync(`${OUT}${name}.json`, JSON.stringify(list));
}

// 철자 확인용 단어 목록 (SCOWL, 흔한 단어부터). 저작권 문구를 같이 둔다
const require = createRequire(import.meta.url);
const src = require('wordlist-english') as Record<string, string[]>;
const words = new Set<string>();
for (const level of [10, 20, 35, 40, 50, 55, 60]) {
  for (const kind of ['english', 'english/american', 'english/british']) for (const w of src[`${kind}/${level}`]!) words.add(w.toLowerCase());
}
writeFileSync(OUT + 'words.txt', [...words].join('\n'));
copyFileSync('node_modules/wordlist-english/Copyright', OUT + 'words-copyright.txt');
copyFileSync('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', OUT + 'runtime.wasm');
console.log(`글자 인식 파일 준비 끝 (단어 ${words.size}개)`);
