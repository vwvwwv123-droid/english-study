// 앱 시작점. 지금(M1)은 콘텐츠가 제대로 실리는지만 보여 주는 빈 화면.
import './ui/style.css';
import { renderHome } from './ui/home';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) void renderHome(root);
