// 설정 화면의 "폰과 PC 맞추기" 줄: 접혀 있을 때는 상태만, 펼치면 로그인 칸이나 동기화 버튼
import type { AppContext } from './app';
import { h } from './dom';
import { foldRow, type Fold } from './fold';
import type { SyncState } from './sync';

function timeText(iso: string): string {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
  return today ? '오늘 ' + hm : d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' }) + ' ' + hm;
}

function statusText(s: SyncState): string {
  if (s.status === 'running') return '맞추는 중…';
  if (s.status === 'offline') return '인터넷이 없어요. 기록은 이 기기에 저장돼 있고, 연결되면 올라가요';
  if (s.status === 'error') return '동기화 못 함: ' + (s.error ?? '');
  return s.lastAt ? '마지막 동기화: ' + timeText(s.lastAt) : '아직 동기화 전';
}

/** 접힌 줄에 보이는 짧은 상태 */
const SHORT: Record<SyncState['status'], string> = { off: '로그인 안 함', idle: '맞춰져 있어요', running: '맞추는 중…', offline: '인터넷 없음', error: '문제가 있어요' };

export function syncSection(ctx: AppContext): Fold {
  const value = h('span', { class: 'val small' });
  const box = h('div', { class: 'sync-box' });
  const fold = foldRow('sync-body', '동기화', value, box);
  let shownOff: boolean | undefined;
  let msg: HTMLElement | undefined;

  const render = (s: SyncState) => {
    const off = s.status === 'off';
    value.textContent = s.status === 'idle' && s.pending ? `보낼 기록 ${s.pending}개` : SHORT[s.status];
    value.classList.toggle('bad', s.status === 'error');
    if (off && shownOff === true) return; // 로그인 칸에 입력 중인 내용을 지우지 않게
    shownOff = off;
    if (off) {
      const email = h('input', { type: 'email', id: 'sync-email', autocomplete: 'username', placeholder: 'Supabase에 만든 이메일' });
      const pw = h('input', { type: 'password', id: 'sync-password', autocomplete: 'current-password' });
      msg = h('p', { class: 'errors', role: 'alert' });
      const btn = h('button', { class: 'btn primary', type: 'submit' }, '로그인');
      const form = h('form', { novalidate: true, onsubmit: async (e) => {
        e.preventDefault();
        btn.setAttribute('disabled', '');
        msg!.textContent = '';
        const err = await ctx.sync.signIn(email.value, pw.value);
        btn.removeAttribute('disabled');
        if (err) msg!.textContent = err;
      } },
        h('label', { class: 'field', for: 'sync-email' }, h('span', {}, '이메일'), email),
        h('label', { class: 'field', for: 'sync-password' }, h('span', {}, '비밀번호'), pw),
        msg, btn);
      box.replaceChildren(
        h('p', { class: 'muted small', style: 'margin: 0' }, '같은 계정으로 로그인하면 단어장·복습·기록이 폰과 PC에서 같아져요. 로그인하지 않아도 이 기기에서는 그대로 쓸 수 있어요.'),
        form);
      return;
    }
    const now = h('button', { class: 'btn primary', type: 'button', onclick: () => void ctx.sync.syncNow() }, '지금 동기화');
    if (s.status === 'running') now.setAttribute('disabled', '');
    box.replaceChildren(
      h('p', { class: 'sync-who' }, h('b', {}, s.email ?? ''), ' 로 로그인됨'),
      h('p', { class: 'sync-status ' + s.status, role: 'status' }, statusText(s)),
      h('p', { class: 'muted small' }, s.pending ? `아직 보내지 않은 기록 ${s.pending}개` : '보낼 기록 없음'),
      h('div', { class: 'row' }, now,
        h('button', { class: 'btn', type: 'button', onclick: () => void ctx.sync.signOut() }, '로그아웃')));
  };

  render(ctx.sync.state());
  const stop = ctx.sync.subscribe((s) => {
    if (!box.isConnected) return stop();
    render(s);
  });
  return fold;
}
