import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/700-italic.css';
import '@fontsource/barlow-condensed/800-italic.css';
import './style.css';
import { CAST, Game } from './game.js';
import { loadAthletes } from './athlete.js';
import { loadCrowd } from './crowd.js';
import { fmtTime } from './hud.js';

const $ = (id) => document.getElementById(id);
const JERSEYS = ['#f7cf1d', '#ff6a3d', '#2f8fe0', '#e84a78', '#17a38a', '#f6f3ea'];

// ---------- lưu lựa chọn và kỷ lục ----------
const KEY = 'chay-di-3d';
const store = { mode: '400', level: 'normal', time: 'day', jersey: JERSEYS[0], muted: false, coins: 0, best: {} };
try {
  Object.assign(store, JSON.parse(localStorage.getItem(KEY)) ?? {});
} catch { /* dữ liệu hỏng hoặc bị chặn: dùng mặc định */ }
if (!JERSEYS.includes(store.jersey)) store.jersey = JERSEYS[0];
store.save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch { /* chế độ riêng tư: bỏ qua */ }
};

// Chữ trên bảng quảng cáo, áo số... được vẽ lên canvas nên phải chờ font tải xong.
const sampleText = 'CHẠY ĐI VỀ ĐÍCH ƯỚC TĂNG LỰC 0123';
await Promise.all(['italic 800 40px', '700 40px', 'italic 700 40px'].map((f) => document.fonts.load(`${f} "Barlow Condensed"`, sampleText)))
  .catch(() => {});

try {
  await Promise.all([
    loadCrowd(),
    loadAthletes(CAST, (k) => { $('loading').textContent = `Đang gọi vận động viên ra sân… ${Math.round(k * 100)}%`; }),
  ]);
} catch (e) {
  $('loading').textContent = 'Không tải được vận động viên. Kiểm tra mạng rồi tải lại trang.';
  throw e;
}

const game = new Game($('view'), store);
game.sound.setMuted(store.muted);
if (import.meta.env.DEV) window.__game = game; // tiện thử nghiệm trong console

// ---------- màn hình chính ----------
document.querySelector('.swatches').innerHTML = JERSEYS
  .map((c, i) => `<button type="button" data-v="${c}" style="--c:${c}" aria-label="Màu áo ${i + 1}"></button>`)
  .join('');

function refreshMenu() {
  document.querySelectorAll('.opts').forEach((g) => {
    g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === store[g.dataset.key])));
  });
  const free = store.mode === 'free';
  $('fsLevel').hidden = free;
  const best = store.best[`${store.mode}-${store.level}`];
  const coins = store.coins ? ` Tổng cộng ${store.coins} xu.` : '';
  $('record').textContent = free
    ? `Không đối thủ, chạy khắp sân, sút bóng vào khung thành.${coins}`
    : `${best ? `Kỷ lục ${store.mode} m: ${fmtTime(best)}.` : `Chưa có kỷ lục ${store.mode} m.`}${coins}`;
}
document.addEventListener('game:state', refreshMenu);

document.querySelectorAll('.opts').forEach((g) =>
  g.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    store[g.dataset.key] = b.dataset.v;
    store.save();
    refreshMenu();
    if (g.dataset.key === 'time') game.stadium.setTime(store.time);
    if (g.dataset.key === 'jersey') game.recolor();
  }));
$('setup').addEventListener('submit', (e) => {
  e.preventDefault();
  game.start();
});
document.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'resume') game.setPaused(false);
  if (act === 'restart') game.start();
  if (act === 'menu') game.toMenu();
});

// ---------- phím tắt và nút HUD ----------
function toggleMute() {
  store.muted = !store.muted;
  store.save();
  game.sound.setMuted(store.muted);
  $('btnMute').textContent = store.muted ? 'Bật tiếng' : 'Tắt tiếng';
}
$('btnMute').textContent = store.muted ? 'Bật tiếng' : 'Tắt tiếng';
$('btnMute').onclick = (e) => { toggleMute(); e.currentTarget.blur(); };
$('btnCam').onclick = (e) => { game.nextCamera(); e.currentTarget.blur(); };
$('btnPause').onclick = () => game.setPaused(true);

game.input.onKey = (code) => {
  const playing = game.state !== 'menu';
  if (code === 'KeyM') toggleMute();
  if (!playing) {
    if (code === 'Enter' && !document.activeElement?.closest('button')) game.start();
    return;
  }
  if (code === 'Escape' || code === 'KeyP') game.setPaused(!game.paused);
  if (game.paused) return;
  if (code === 'KeyC') game.nextCamera();
  if (code === 'KeyQ') game.toggleAuto();
  if (code === 'KeyR') game.start();
};
document.addEventListener('visibilitychange', () => { if (document.hidden) game.setPaused(true); });

// ---------- chuột: kéo để xoay, lăn để phóng ----------
let dragX = null;
const view = $('view');
view.addEventListener('pointerdown', (e) => { dragX = e.clientX; view.setPointerCapture(e.pointerId); });
view.addEventListener('pointermove', (e) => {
  if (dragX === null) return;
  game.drag(e.clientX - dragX);
  dragX = e.clientX;
});
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { dragX = null; });
view.addEventListener('wheel', (e) => game.zoom(e.deltaY), { passive: true });
view.addEventListener('dblclick', () => { game.orbit = { yaw: 0, zoom: 1 }; });

// ---------- cảm ứng ----------
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1) {
  document.body.classList.toggle('touch', matchMedia('(pointer: coarse)').matches || innerWidth < 900);
}
game.input.bindTouch({ stick: $('stick'), knob: $('knob'), sprint: $('tSprint'), jump: $('tJump') });
const syncTouch = () => { $('touch').hidden = !(document.body.classList.contains('touch') && game.state !== 'menu'); };
document.addEventListener('game:state', syncTouch);

addEventListener('resize', () => game.resize());

game.toMenu();
$('loading').classList.add('done');
setTimeout(() => $('loading').remove(), 500);
let last = performance.now();
requestAnimationFrame(function loop(now) {
  const dt = Math.max(0, (now - last) / 1000);
  last = now;
  game.frame(dt);
  requestAnimationFrame(loop);
});
