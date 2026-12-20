// 앱 시작점
// 글꼴은 앱에 넣어 둔다 (오프라인에서도 같은 글씨, N1). 영어 글자(latin)만.
import '@fontsource/arimo/latin-400.css';
import '@fontsource/arimo/latin-700.css';
import '@fontsource/source-serif-4/latin-400.css';
import '@fontsource/source-serif-4/latin-600.css';
import '@fontsource/literata/latin-400.css';
import '@fontsource/literata/latin-600.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/atkinson-hyperlegible/latin-400.css';
import '@fontsource/atkinson-hyperlegible/latin-700.css';
import '@fontsource/space-grotesk/latin-700.css';
import './ui/style.css';
import { startApp } from './ui/app';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) void startApp(root);
