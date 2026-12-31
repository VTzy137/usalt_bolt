import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/700-italic.css';
import '@fontsource/barlow-condensed/800-italic.css';
import './style.css';
import { Game } from './game.js';
import { loadAthletes } from './athlete.js';
import { loadCrowd } from './crowd.js';
import { Editor, PAGES, summary } from './editor.js';
import { Planner } from './planner.js';
import { cleanPrep, makePlan, planLine } from './plan.js';
import { clean, fit, tuned } from './me.js';
import { prepare } from './mannequin.js';
import { fmtTime } from './hud.js';
import { RACES } from './races.js';
import { SHOP_ITEMS } from './products.js';
import { bindTraining } from './training.js';

const $ = (id) => document.getElementById(id);

// ---------- lưu lựa chọn và kỷ lục ----------
const KEY = 'chay-di-3d';
const store = { mode: 'bnwalk', level: 'normal', time: 'dawn', sky: 'ngay', prep: null, training: null, me: null, muted: false, coins: 0, best: {} };
try {
  Object.assign(store, JSON.parse(localStorage.getItem(KEY)) ?? {});
} catch { /* dữ liệu hỏng hoặc bị chặn: dùng mặc định */ }
if (!RACES[store.mode] && store.mode !== 'free') store.mode = 'bnwalk';
if (store.sky !== 'ngay') store.sky = 'gio';
delete store.tourStart;
store.prep = cleanPrep(store.prep);
if (!store.me) { // bản cũ chỉ lưu màu áo; đổi luôn sang chạy sáng sớm như giải thật
  store.me = { color: store.jersey };
  store.time = 'dawn';
}
delete store.jersey;
store.me = clean(store.me);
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
    prepare(store.me),
    loadAthletes([]),
  ]);
} catch (e) {
  $('loading').textContent = 'Không tải được cảnh 3D. Kiểm tra mạng rồi tải lại trang.';
  throw e;
}

fit(store.me);

const game = new Game($('view'), store);
game.sound.setMuted(store.muted);
if (import.meta.env.DEV) window.__game = game; // tiện thử nghiệm trong console

// ---------- màn hình chính ----------
const editor = new Editor(game, store, () => { refreshMenu(); $('meBtn').focus(); });
const planner = new Planner(game, store, { changed: refreshMenu, done: (menu) => { if (menu) $('planBtn').focus(); } });
$('meBtn').onclick = () => editor.open();
$('meTabs').innerHTML = PAGES.map(([k, t]) => `<button type="button" data-view="${k}">${t}</button>`).join('');
$('meTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) editor.open(b.dataset.view); });
$('planBtn').onclick = () => planner.open();
$('tourPlanBtn').onclick = () => planner.open();

// Các bảng đóng bằng nút, Esc hoặc bấm ra ngoài, rồi trả focus về nút mở.
let sheet = null;
const sheetBackground = ['menu', 'hud', 'touch', 'pause', 'adLink'];
function openSheet(id, from, onClose) {
  sheet = { id, from, onClose };
  for (const name of sheetBackground) $(name).inert = true;
  $(id).hidden = false;
  $(id).scrollTop = 0;
  $(id).querySelector('[data-shut]').focus({ preventScroll: true });
}
function shutSheet() {
  if (!sheet) return;
  const { id, from, onClose } = sheet;
  sheet = null;
  $(id).hidden = true;
  for (const name of sheetBackground) $(name).inert = false;
  onClose?.();
  $(from).focus({ preventScroll: true });
}
$('pickBtn').onclick = () => {
  $('pickExtras').open = !RACES[store.mode]?.solo;
  openSheet('picker', 'pickBtn');
};
$('pickGo').onclick = () => { shutSheet(); $('setup').requestSubmit(); };
function openHelp(from) {
  const home = from === 'helpBtn';
  if (!home && game.loading) return;
  const solo = game.tour.on;
  $('helpTour').hidden = !home && !solo;
  $('helpRun').hidden = home || solo;
  $('helpStart').hidden = !home;
  $('helpManual').hidden = home || !game.tour.followsPlan;
  $('helpFence').hidden = home || game.event.map !== 'bacninh';
  $('helpKeys').open = false;
  if (home) openSheet('help', from);
  else {
    game.setPaused(true);
    $('pause').hidden = true;
    openSheet('help', from, () => game.setPaused(false));
  }
}
$('helpBtn').onclick = () => openHelp('helpBtn');
$('btnHelp').onclick = () => openHelp('btnHelp');
$('shopBtn').onclick = () => openSheet('shop', 'shopBtn');
const showTraining = bindTraining(store);
$('trainingBtn').onclick = () => { showTraining(); openSheet('training', 'trainingBtn'); };
for (const id of ['picker', 'help', 'shop', 'training']) $(id).addEventListener('click', (e) => { if (e.target.id === id || e.target.closest('[data-shut]')) shutSheet(); });
document.addEventListener('keydown', (e) => {
  if (!sheet || e.key !== 'Tab') return;
  const controls = [...$(sheet.id).querySelectorAll('button, input, select, a[href], summary')]
    .filter((el) => !el.disabled && el.getClientRects().length);
  const from = e.shiftKey ? controls.at(0) : controls.at(-1);
  const to = e.shiftKey ? controls.at(-1) : controls.at(0);
  if (e.target !== from) return;
  e.preventDefault();
  to?.focus();
});
SHOP_ITEMS.forEach(({ name, link }) => {
  const item = document.createElement('li');
  const a = document.createElement('a');
  a.textContent = name;
  a.href = link;
  a.target = '_blank';
  a.rel = 'noopener nofollow sponsored';
  item.append(a);
  $('shopItems').append(item);
});
$('shopBtn').hidden = !SHOP_ITEMS.length;

const lasts = (s) => (s < 5400 ? `${Math.round(s / 60)} phút` : `${Math.floor(s / 3600)} giờ ${String(Math.round(s / 60) % 60).padStart(2, '0')} phút`);

function refreshMenu() {
  document.querySelectorAll('#picker .opts').forEach((g) => {
    g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === store[g.dataset.key])));
  });
  const free = store.mode === 'free';
  const event = free ? null : tuned(RACES[store.mode], store.me);
  const plan = makePlan(store.me, store.prep);
  $('meName').textContent = store.me.name || 'Bạn';
  $('meInfo').textContent = summary(store.me);
  $('meCard').style.setProperty('--c', store.me.color);
  $('planInfo').textContent = planLine(plan);
  const mode = event?.solo ? 'Xem trước bằng 3D' : event?.city ? 'Đua mô phỏng' : 'Sân vận động';
  const label = event?.label ?? 'Chạy tự do';
  const action = event?.solo ? 'Xem đường 3D' : 'Bắt đầu chạy';
  $('pickKind').textContent = mode;
  $('pickInfo').textContent = label;
  $('pickCurrent').textContent = `${mode} · ${label}`;
  $('routeHint').textContent = event?.solo
    ? 'Tự chạy từ vạch xuất phát. Kéo thanh km để tới bất kỳ đoạn nào.'
    : 'Tự điều khiển người chạy bằng bàn phím hoặc cần cảm ứng.';
  $('fsLevel').hidden = free || !!event.solo;
  $('fsSky').hidden = !event?.city;
  $('skyRace').textContent = event?.followPlan ? 'Đúng giờ và thời tiết ngày chạy' : 'Ánh sáng theo giờ chạy';
  $('fsTime').hidden = !!event?.city;
  $('goBtn').textContent = action;
  $('pickGo').textContent = action;
  const best = store.best[`${store.mode}-${store.level}`];
  $('record').textContent = best && event ? `Kỷ lục ${event.label}: ${fmtTime(best, event.long)}.` : '';
  $('pickNote').textContent = about(event, plan);
}

/** Vài lời về nội dung đang chọn. */
function about(event, plan) {
  if (!event) return 'Không đối thủ, chạy khắp sân, sút bóng vào khung thành.';
  if (event.map) return `Xuất phát ${event.start} · Đóng đường ${event.close} · Giới hạn ${event.limit}.${event.cots.length ? ` Chốt km ${event.cots[0][0]} lúc ${event.cots[0][1]}.` : ''} Vị trí mốc và trạm được ước lượng theo sơ đồ giải.`;
  const { label, long, distance, cruise, legs, scale } = event;
  if (legs) return `${legs.length} đoạn đáng xem nhất, chạy theo pace của kế hoạch, mất khoảng ${lasts(distance * plan.mean / 1000)}.`;
  if (event.city) return `Chạy đủ từng mét theo pace của kế hoạch, mất khoảng ${lasts(plan.total)}; dừng lúc nào cũng được.`;
  return long && scale > 1 ? `${label} rút gọn, chơi khoảng ${lasts(distance / cruise)}. Đồng hồ và số km vẫn tính như chạy thật.` : `Đua ${label} với bảy đối thủ.`;
}
document.addEventListener('game:state', refreshMenu);

document.querySelectorAll('#picker .opts').forEach((g) =>
  g.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    store[g.dataset.key] = b.dataset.v;
    store.save();
    refreshMenu();
    if (g.dataset.key === 'mode') $('routeStatus').textContent = '';
    if (g.dataset.key === 'time') game.relight();
  }));
$('setup').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (game.loading) return;
  $('routeStatus').textContent = 'Đang mở cung đường…';
  try {
    await game.start();
    $('routeStatus').textContent = game.state === 'menu' ? 'Không mở được cung đường. Hãy kiểm tra mạng và thử lại.' : '';
  } catch (error) {
    $('routeStatus').textContent = 'Có lỗi khi mở cung đường. Hãy thử tải lại trang.';
    console.error(error);
  }
});
document.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'resume') game.setPaused(false);
  if (act === 'restart') game.start();
  if (act === 'menu') {
    game.toMenu();
    $('goBtn').focus({ preventScroll: true });
  }
});

// ---------- phím tắt và nút HUD ----------
function toggleMute() {
  store.muted = !store.muted;
  store.save();
  game.sound.setMuted(store.muted);
  $('btnMute').textContent = store.muted ? 'Bật tiếng' : 'Tắt tiếng';
}
$('btnMute').textContent = store.muted ? 'Bật tiếng' : 'Tắt tiếng';
$('btnMute').onclick = () => toggleMute();
$('btnCam').onclick = () => game.nextCamera();
$('btnPause').onclick = () => game.setPaused(true);

const hudOptions = $('hudOptions');
function showHudOptions(open) { hudOptions.setAttribute('aria-expanded', String(open)); }
hudOptions.onclick = () => showHudOptions(hudOptions.getAttribute('aria-expanded') === 'false');
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#hudActions, #hudOptions, #help')) showHudOptions(false);
});
document.addEventListener('game:state', () => showHudOptions(false));

const ACTS = { KeyF: 'breath', KeyE: 'grab', KeyG: 'gel', KeyH: 'wave', KeyJ: 'J', KeyK: 'K', KeyL: 'L' };
game.input.onKey = (code) => {
  const playing = game.state !== 'menu';
  if (sheet || planner.on || editor.on) {
    if (code === 'Escape') sheet ? shutSheet() : planner.on ? planner.close() : editor.close();
    return;
  }
  if (code === 'KeyM') toggleMute();
  if (!playing) {
    if (code === 'Enter' && !document.activeElement?.closest('button, summary, a[href]')) $('setup').requestSubmit();
    return;
  }
  if (game.atlas.on) {
    game.atlas.key(code);
    return;
  }
  if (code === 'Escape' && hudOptions.getAttribute('aria-expanded') === 'true' && hudOptions.getClientRects().length) {
    showHudOptions(false);
    hudOptions.focus();
    return;
  }
  if (code === 'Escape' && $('tourExtras').open) {
    $('tourExtras').open = false;
    $('tourExtras').querySelector('summary').focus();
    return;
  }
  if (code === 'Escape' || code === 'KeyP') game.setPaused(!game.paused);
  if (game.paused) return;
  if (ACTS[code]) game.act(ACTS[code]);
  if (code === 'KeyC') game.nextCamera();
  if (code === 'KeyV') game.setMap(true);
  if (code === 'KeyQ') game.toggleAuto();
  if (code === 'KeyX') game.turnBack();
  if (code === 'KeyT' && game.tour.on) game.setSky(store.sky === 'gio' ? 'ngay' : 'gio');
  if (code === 'KeyR') game.start();
  if (code === 'KeyN') game.tour.next();
  if (code === 'KeyB') game.tour.next(-1);
  if (code === 'Period') game.tour.nudge(200);
  if (code === 'Comma') game.tour.nudge(-200);
};
document.addEventListener('visibilitychange', () => { if (document.hidden) game.setPaused(true); });

// Lời nhắc trên màn hình bấm hoặc chạm vào được luôn, không cần nhớ phím.
const tap = (id, what) => $(id).addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const act = what(e);
  if (act) game.act(act);
});
tap('prompt', () => $('prompt').dataset.act);
tap('breath', () => 'breath');
tap('troubleKeys', (e) => e.target.closest('b')?.textContent);
tap('troublePad', (e) => e.target.closest('button')?.textContent);
tap('tWave', () => 'wave');
$('tTurn').addEventListener('pointerdown', (e) => { e.preventDefault(); game.turnBack(); });
tap('gelBtn', () => 'gel');
tap('tGel', () => 'gel');

// ---------- chuột: kéo để xoay, lăn để phóng ----------
let dragX = null;
let press = null; // chỗ vừa nhấn xuống; nhả ra gần đó là bấm chứ không phải kéo
const view = $('view');
view.addEventListener('pointerdown', (e) => {
  dragX = e.clientX;
  press = [e.clientX, e.clientY, e.pointerType === 'touch' ? game.adAt(e.clientX, e.clientY, true) : null];
  view.setPointerCapture(e.pointerId);
});
view.addEventListener('pointermove', (e) => {
  if (dragX === null) {
    view.style.cursor = game.adAt(e.clientX, e.clientY) ? 'pointer' : '';
    return;
  }
  game.drag(e.clientX - dragX);
  dragX = e.clientX;
});
for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, (e) => {
  dragX = null;
  if (t === 'pointerup' && press && Math.hypot(e.clientX - press[0], e.clientY - press[1]) < 8) {
    const ad = press[2] || game.adAt(e.clientX, e.clientY, e.pointerType === 'touch');
    showAd(e.clientX, e.clientY, ad);
  }
  press = null;
});
// Bấm vào biển quảng cáo thì hiện nút mở trang, không mở thẳng: lỡ tay chạm lúc đang chạy cũng không sao.
let adTimer = 0;
function showAd(x, y, ad) {
  const a = $('adLink');
  clearTimeout(adTimer);
  a.hidden = !ad;
  if (!ad) return;
  a.href = ad.link;
  a.textContent = `${ad.ten || new URL(ad.link).hostname} · ${ad.marketplace ? 'Mở Shopee' : 'Mở liên kết'} ↗`;
  const half = a.offsetWidth / 2 + 12;
  const bottom = $('tour').hidden ? innerHeight : $('tour').getBoundingClientRect().top;
  a.style.left = `${Math.max(half, Math.min(innerWidth - half, x))}px`;
  a.style.top = `${Math.max(10, Math.min(bottom - a.offsetHeight - 24, y))}px`;
  adTimer = setTimeout(() => { if (document.activeElement !== a) a.hidden = true; }, 10000);
}
$('adLink').addEventListener('click', () => { $('adLink').hidden = true; });
document.addEventListener('game:state', () => { $('adLink').hidden = true; });
view.addEventListener('wheel', (e) => game.zoom(e.deltaY), { passive: true });
view.addEventListener('dblclick', () => { game.orbit = { yaw: game.way ? game.orbit.yaw : 0, target: 0, zoom: 1 }; });

// ---------- cảm ứng ----------
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1) {
  document.body.classList.toggle('touch', matchMedia('(pointer: coarse)').matches || innerWidth < 900);
}
game.input.bindTouch({ stick: $('stick'), knob: $('knob'), sprint: $('tSprint'), jump: $('tJump') });
document.addEventListener('game:state', () => {
  const touch = document.body.classList.contains('touch');
  $('touch').hidden = !touch || game.state === 'menu';
  $('touch').classList.toggle('tour-touch', !!game.event.solo);
  $('tTurn').hidden = !!game.event.city;
  $('btnPause').hidden = !!game.event.solo;
});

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
