// 앱 시작점
import './ui/style.css';
import { startApp } from './ui/app';

const root = document.querySelector<HTMLDivElement>('#app');
if (root) void startApp(root);
