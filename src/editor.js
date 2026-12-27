import { CHOICES, COLORS, GOALS, PRESETS, RANGES, cleanBib, cleanName, fit, shuffle, subOf, subPace, subText, wearPreset } from './me.js';
import { massRange, prepare } from './mannequin.js';
import { fmtTime } from './hud.js';
import { PRODUCTS, linkOf } from './products.js';

// Phòng thay đồ: bảng chỉnh người chơi, xem ngay trên người đang đứng trước mặt.

const $ = (id) => document.getElementById(id);
const metres = (cm) => `${Math.floor(cm / 100)}m${String(cm % 100).padStart(2, '0')}`;
const pace = (s) => `${fmtTime(s, true)}/km`;
const finish = (me, km) => fmtTime(me.pace * km, true);
const sub = (me) => `${GOALS[me.goal].name} sub ${subText(subOf(me.goal, me.pace))}`;

/** Một dòng tóm tắt cho nút ở màn hình chính. */
export const summary = (me) => `${me.sex === 'nu' ? 'Nữ' : 'Nam'}, ${metres(me.height)}, ${me.weight} kg · bib ${me.bib} · ${sub(me)}, pace ${pace(me.pace)}`;

const pick = (key, label, when) => ({ kind: 'pick', key, label, when });
const color = (key, label, when) => ({ kind: 'color', key, label, when });
const range = (key, label, show) => ({ kind: 'range', key, label, show });
const has = (key) => (me) => me[key] !== 'khong';
const is = (key, v) => (me) => me[key] === v;
const plain = (me) => !PRODUCTS[me.shoes]; // giày bán thật có màu riêng của nó
const shop = (of) => ({ kind: 'shop', of });

const TABS = [
  ['nguoi', 'Dáng người', [
    { kind: 'presets', label: 'Chọn mẫu có sẵn' },
    { kind: 'text', key: 'name', label: 'Tên', hint: 'Tên in trên bib', max: 16 },
    pick('sex', 'Giới tính'),
    range('age', 'Tuổi', (me) => `${me.age}`),
    range('height', 'Chiều cao', (me) => metres(me.height)),
    range('weight', 'Cân nặng', (me) => `${me.weight} kg`),
    range('muscle', 'Cơ bắp', (me) => (me.muscle < 0.2 ? 'ít' : me.muscle < 0.5 ? 'vừa' : me.muscle < 0.8 ? 'săn chắc' : 'nhiều')),
    color('skin', 'Màu da'),
  ]],
  ['mat', 'Mặt, tóc', [
    pick('hair', 'Kiểu tóc'), color('hairColor', 'Màu tóc'),
    pick('face', 'Khuôn mặt'), pick('eye', 'Mắt'), pick('nose', 'Mũi'), pick('mouth', 'Môi'), pick('brow', 'Lông mày'),
  ]],
  ['ao', 'Trang phục', [
    pick('top', 'Áo'), shop((me) => me.top), pick('pattern', 'Kiểu phối'), color('color', 'Màu áo'), color('trim', 'Màu phối'),
    pick('pants', 'Quần'), shop((me) => me.pants), color('pantsColor', 'Màu quần'),
    pick('arms', 'Ống tay'), shop((me) => me.arms), color('armColor', 'Màu ống tay', has('arms')),
    pick('hat', 'Mũ'), shop((me) => me.hat), color('hatColor', 'Màu mũ', has('hat')),
    pick('glasses', 'Kính'), color('glassColor', 'Màu tròng', has('glasses')), shop((me) => has('glasses')(me) && 'glasses'),
  ]],
  ['giay', 'Giày, gel', [
    pick('shoes', 'Giày'), { kind: 'note', text: (me) => CHOICES.shoes.find(([k]) => k === me.shoes)[2] },
    shop((me) => me.shoes), pick('plusTone', 'Phối màu', is('shoes', 'goyaplus')),
    color('shoeColor', 'Màu thân giày', plain), color('soleColor', 'Màu đế', plain),
    pick('socks', 'Tất'), color('sockColor', 'Màu tất'), shop(() => 'socks'),
    range('gels', 'Gel mang theo', (me) => (me.gels ? `${me.gels} gói` : 'không')), { kind: 'note', text: () => 'Dùng cho cự ly từ 10K. Gel nằm ở đai sau lưng, bấm G để ăn khi sắp hết năng lượng.' },
    shop((me) => me.gels > 0 && 'gel'), color('beltColor', 'Màu đai gel', (me) => me.gels > 0), shop((me) => me.gels > 0 && 'belt'),
  ]],
  ['dua', 'Bib, pace', [
    { kind: 'text', key: 'bib', label: 'Số bib', hint: 'Tối đa 5 chữ hoặc số', max: 5 },
    pick('goal', 'Cự ly nhắm tới'), { kind: 'subs', label: 'Sub mục tiêu' },
    range('sub', 'Về đích dưới', (me) => subText(subOf(me.goal, me.pace))),
    range('pace', 'Pace mục tiêu', (me) => pace(me.pace)),
    { kind: 'note', text: (me) => `Giữ đúng pace này thì 10K hết ${finish(me, 10)}, HM ${finish(me, 21.0975)}, FM ${finish(me, 42.195)}. Cự ly từ 10K, chạy đều là đúng pace mục tiêu; đối thủ cũng tính theo đó.` },
    pick('watch', 'Đồng hồ'), shop((me) => me.watch), pick('fitTone', 'Màu dây', is('watch', 'fit4')), color('watchColor', 'Màu dây', (me) => me.watch !== 'fit4' && has('watch')(me)),
    { kind: 'note', text: (me) => (me.watch === 'khong' ? 'Không đeo đồng hồ thì khi chạy không có bảng pace, nhịp tim, giờ về đích dự kiến.' : 'Khi chạy từ 10K, đồng hồ báo pace, chênh với mục tiêu, giờ về đích dự kiến và nhịp tim ước tính.') },
  ]],
];

// chỉnh món nào thì camera lại gần món đó
const LOOK = {
  shoes: 'giay', plusTone: 'giay', shoeColor: 'giay', soleColor: 'giay', socks: 'giay', sockColor: 'giay', gels: 'gel', beltColor: 'gel',
  watch: 'dongho', fitTone: 'dongho', watchColor: 'dongho', bib: 'dua',
};

const row = (c) => {
  const head = (extra = '') => `<legend>${c.label}${extra}</legend>`;
  if (c.kind === 'pick') return `<fieldset data-pick="${c.key}">${head()}<div class="opts n${Math.min(CHOICES[c.key].length, 5)}" data-key="${c.key}">${CHOICES[c.key].map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div></fieldset>`;
  if (c.kind === 'color') return `<fieldset data-color="${c.key}">${head()}<div class="opts swatches" data-key="${c.key}">${COLORS[c.key].map((v, i) => `<button type="button" data-v="${v}" style="--c:${v}" aria-label="${c.label} ${i + 1}"></button>`).join('')}</div></fieldset>`;
  if (c.kind === 'range') {
    const [a, b, step] = RANGES[c.key] ?? [0, 1, 1];
    const nudge = (by, sign, what) => `<button type="button" data-nudge="${by}" aria-label="${what} ${c.label.toLowerCase()}">${sign}</button>`;
    return `<div class="slide"><span><label for="r-${c.key}">${c.label}</label><output data-out="${c.key}"></output></span><div>${nudge(-1, '−', 'Giảm')}<input type="range" id="r-${c.key}" data-range="${c.key}" min="${a}" max="${b}" step="${step}" />${nudge(1, '+', 'Tăng')}</div></div>`;
  }
  if (c.kind === 'text') return `<label class="type"><span>${c.label}</span><input type="text" data-text="${c.key}" maxlength="${c.max}" placeholder="${c.hint}" autocomplete="off" spellcheck="false" enterkeyhint="done" /></label>`;
  if (c.kind === 'presets') return `<fieldset>${head()}<div class="opts n3" id="edPresets">${PRESETS.map(([t], i) => `<button type="button" data-preset="${i}">${t}</button>`).join('')}</div></fieldset>`;
  if (c.kind === 'subs') return `<fieldset>${head()}<div class="opts n3" id="edSubs"></div></fieldset>`;
  if (c.kind === 'shop') return '<a class="shop" target="_blank" rel="noopener nofollow sponsored" hidden></a>';
  return '<p class="note"></p>';
};

/** Các trang chỉnh, để màn hình chính mở thẳng tới từng trang. */
export const PAGES = TABS.map(([k, t]) => [k, t]);

export class Editor {
  /** done: gọi khi đóng phòng thay đồ. */
  constructor(game, store, done) {
    Object.assign(this, { game, store, done, on: false, view: 'nguoi', job: 0, busy: false });
    $('edTabs').innerHTML = TABS.map(([k, t]) => `<button type="button" role="tab" id="edTab-${k}" aria-controls="edBody" data-view="${k}">${t}</button>`).join('');
    $('edTabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.show(b.dataset.view); });
    const body = $('edBody');
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.sub) return this.change({ ...store.me, pace: subPace(store.me.goal, +b.dataset.sub) });
      if (b.dataset.nudge) {
        const el = b.parentElement.querySelector('input');
        el.stepUp(+b.dataset.nudge);
        return this.slide(el);
      }
      if (b.dataset.preset) return this.change(wearPreset(store.me, +b.dataset.preset));
      const { key } = b.closest('.opts').dataset;
      this.look(key);
      this.change({ ...store.me, [key]: typeof CHOICES[key]?.[0][0] === 'number' ? +b.dataset.v : b.dataset.v });
    });
    body.addEventListener('input', (e) => {
      const { range: r, text: t } = e.target.dataset;
      if (r) this.slide(e.target);
      if (t === 'name') this.change({ ...store.me, name: cleanName(e.target.value) }, e.target);
      if (t === 'bib') this.look('bib');
      if (t === 'bib') this.change({ ...store.me, bib: cleanBib(e.target.value) || '1' }, e.target);
    });
    body.addEventListener('focusout', () => this.sync());
    body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.type === 'text') e.target.blur(); });
    $('edRandom').onclick = () => this.change(shuffle(store.me));
    $('edRun').onclick = () => { game.studio.run = !game.studio.run; this.sync(); };
    $('edDone').onclick = () => this.close();
  }

  open(view = this.view) {
    this.on = true;
    this.worn = '';
    this.game.hud.show('menu', false);
    this.game.hud.show('editor', true);
    this.show(view);
    $('edDone').focus();
  }

  close() {
    this.on = false;
    this.game.hud.show('editor', false);
    this.game.hud.show('menu', true);
    this.game.setStudio(null);
    this.done();
  }

  show(view) {
    this.view = view;
    this.game.setStudio(view);
    for (const b of $('edTabs').children) b.setAttribute('aria-selected', String(b.dataset.view === view));
    $('edBody').innerHTML = this.rows.map(row).join('');
    $('edBody').setAttribute('aria-labelledby', `edTab-${view}`);
    $('edBody').scrollTop = 0;
    this.sync();
  }

  look(key) {
    const view = LOOK[key];
    if (view && this.game.studio.view !== view) this.game.setStudio(view);
  }

  /** Thanh giờ về đích chỉ là cách nói khác của pace. */
  slide({ dataset: { range: key }, value }) {
    const { me } = this.store;
    this.look(key);
    this.change({ ...me, ...(key === 'sub' ? { pace: subPace(me.goal, +value) } : { [key]: +value }) });
  }

  get rows() { return TABS.find(([k]) => k === this.view)[2]; }

  /** Đổi hồ sơ rồi thay người ngay; typing là ô chữ đang gõ, để yên con trỏ của nó. */
  change(me, typing = null) {
    this.store.me = me;
    this.sync(typing);
    this.job++;
    if (!this.busy) this.dress();
  }

  /** Kéo thanh liên tục thì chỉ dựng lại theo giá trị mới nhất, mỗi khung hình nhiều nhất một lần. */
  async dress() {
    const { game, store } = this;
    this.busy = true;
    try {
      for (let job = -1; job !== this.job;) {
        job = this.job;
        await prepare(store.me);
        if (job !== this.job) continue;
        fit(store.me);
        store.save();
        const looks = JSON.stringify({ ...store.me, pace: 0, goal: '' }); // đổi mỗi mục tiêu thì người vẫn y nguyên, khỏi dựng lại
        if (game.state === 'menu' && looks !== this.worn) game.redress();
        this.worn = looks;
        this.sync(document.activeElement);
        await new Promise((r) => { requestAnimationFrame(r); });
      }
      $('edNote').textContent = 'Kéo để xoay người, lăn chuột để lại gần';
    } catch (e) {
      console.error(e);
      $('edNote').textContent = 'Không tải được món này. Kiểm tra mạng rồi chọn lại.';
    } finally {
      this.busy = false;
    }
  }

  sync(typing = null) {
    const { me } = this.store;
    const body = $('edBody');
    body.querySelectorAll('.opts[data-key]').forEach((g) => g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(me[g.dataset.key])))));
    body.querySelectorAll('[data-range]').forEach((el) => {
      const key = el.dataset.range;
      if (key === 'weight') [el.min, el.max] = massRange(me);
      if (key === 'sub') [el.min, el.max] = RANGES.pace.map((p) => subOf(me.goal, p));
      el.value = key === 'sub' ? subOf(me.goal, me.pace) : me[key];
      el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min));
    });
    body.querySelectorAll('[data-text]').forEach((el) => { if (el !== typing) el.value = me[el.dataset.text]; });
    const notes = [...body.querySelectorAll('.note')];
    const shops = [...body.querySelectorAll('.shop')];
    for (const c of this.rows) {
      if (c.kind === 'range') body.querySelector(`[data-out="${c.key}"]`).textContent = c.show(me);
      if (c.kind === 'color') body.querySelector(`[data-color="${c.key}"]`).hidden = !!c.when && !c.when(me);
      if (c.kind === 'pick') body.querySelector(`[data-pick="${c.key}"]`).hidden = !!c.when && !c.when(me);
      if (c.kind === 'subs') {
        const box = $('edSubs');
        if (box.dataset.goal !== me.goal) box.innerHTML = GOALS[me.goal].subs.map((m) => `<button type="button" data-sub="${m}">${subText(m)}</button>`).join('');
        box.dataset.goal = me.goal;
        for (const b of box.children) b.setAttribute('aria-pressed', String(+b.dataset.sub === subOf(me.goal, me.pace)));
      }
      if (c.kind === 'shop') {
        const a = shops.shift();
        const link = linkOf(c.of(me));
        a.hidden = !link;
        if (link) { a.href = link; a.textContent = `Xem ${PRODUCTS[c.of(me)].name}`; }
      }
      if (c.kind === 'note') notes.shift().textContent = c.text(me);
    }
    $('edRun').textContent = this.game.studio?.run ? 'Đứng lại' : 'Chạy thử';
    $('edBib').textContent = me.bib;
    $('edName').textContent = me.name || 'Bạn';
  }
}
