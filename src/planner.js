import { GOALS, RANGES, subOf, subPace, subText } from './me.js';
import { STYLES, makePlan, marathonPace, skyText } from './plan.js';
import { LIMITS, RACE_DAY_TEXT, RAINS, SOURCES, degrees, fetchForecast, rainWord } from './weather.js';
import { START_HOUR, clockText } from './times.js';
import { strip } from './timeline.js';
import { fmtTime } from './hud.js';
import { km } from './races.js';

// Bảng kế hoạch chạy: chọn mục tiêu, thời tiết, kiểu phân sức; bên dưới là pace từng chặng, gel, nước, chốt giờ, điều cần nhớ.

const $ = (id) => document.getElementById(id);
const KM = GOALS.fm.km;
const short = (k) => km(k, k % 1 ? 1 : 0);
const pace = (s) => fmtTime(Math.round(s), true);
const slide = (key, label, [a, b, step]) => {
  const nudge = (by, sign, what) => `<button type="button" data-nudge="${by}" aria-label="${what} ${label.toLowerCase()}">${sign}</button>`;
  return `<div class="slide"><span><label for="p-${key}">${label}</label><output data-out="${key}"></output></span><div>${nudge(-1, '−', 'Giảm')}<input type="range" id="p-${key}" data-range="${key}" min="${a}" max="${b}" step="${step}" />${nudge(1, '+', 'Tăng')}</div></div>`;
};
const opts = (key, list, n) => `<div class="opts n${n}" data-key="${key}">${list.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>`;

const BODY = `
  <section>
    <h3>Mục tiêu</h3>
    ${slide('sub', 'Về đích dưới', [0, 1, 1])}
    <p class="note" id="plGoal"></p>
  </section>
  <section>
    <h3>Thời tiết sáng ${RACE_DAY_TEXT}</h3>
    ${opts('src', [['dubao', 'Theo dự báo'], ['tay', 'Tự chỉnh']], 2)}
    <p class="note" id="plCast" role="status"></p>
    <div id="plHand">${slide('temp', `Nhiệt độ lúc ${clockText(START_HOUR)}`, LIMITS.temp)}${slide('hum', 'Độ ẩm', LIMITS.hum)}<fieldset><legend>Mưa</legend>${opts('rain', RAINS, 4)}</fieldset>
      <p class="note">Mấy ngày đầu tháng 1 các năm 2006 tới 2026, lúc 3 giờ sáng ở Bắc Ninh thường 9 tới 19°C. Khoảng một phần ba số sáng có mưa, gần như toàn mưa nhỏ.</p></div>
    <ol id="plHours"></ol>
  </section>
  <section>
    <h3>Chiến thuật</h3>
    <div class="opts n3" data-key="style">${Object.entries(STYLES).map(([k, s]) => `<button type="button" data-v="${k}">${s.name}<small></small></button>`).join('')}</div>
    <p class="note" id="plSay"></p>
    <fieldset id="plAims"><legend>Trời làm chậm thì</legend>${opts('aim', [['giu', ''], ['troi', '']], 2)}</fieldset>
    <p class="note" id="plHard"></p>
  </section>
  <section>
    <h3>Pace và giờ tới</h3>
    <div id="plChart"><b></b><b></b><div></div><p><span>0</span><span>km 10</span><span>20</span><span>30</span><span>40</span></p></div>
    <table><thead><tr><th>Km</th><th>Pace</th><th>Tới lúc</th><th>Đã chạy</th><th>Trời</th></tr></thead><tbody id="plRows"></tbody></table>
  </section>
  <section>
    <h3>Ăn, uống</h3>
    <p class="note" id="plGels"></p>
    <button type="button" id="plTake"></button>
    <p class="note" id="plDrinks"></p>
  </section>
  <section>
    <h3>Chốt cắt giờ</h3>
    <ul id="plCuts"></ul>
  </section>
  <section>
    <h3>Cần nhớ</h3>
    <ul id="plTips"></ul>
  </section>
  <details>
    <summary>Tính từ đâu ra</summary>
    <p>Đây là ước tính để tham khảo, không thay được lời khuyên của bác sĩ hay huấn luyện viên.</p>
    <p>Nóng ẩm làm chậm: <a href="https://maximumperformancerunning.blogspot.com/2013/07/temperature-dew-point.html" target="_blank" rel="noopener">bảng nhiệt độ cộng điểm sương của Mark Hadley</a>. Nghiên cứu sáu giải lớn cũng thấy <a href="https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0037407" target="_blank" rel="noopener">nhiệt độ hợp nhất nằm trong khoảng 4 tới 10°C</a>. Mưa thì không trừ giờ: mới có nghiên cứu thấy <a href="https://pubmed.ncbi.nlm.nih.gov/31694361/" target="_blank" rel="noopener">mưa ở 5°C làm chạy tốn sức hơn</a>, chưa có con số nào cho trời mát.</p>
    <p>Gel và nước theo mức hay được khuyên: 30 tới 60 g đường bột và <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11911277/" target="_blank" rel="noopener">400 tới 800 ml nước mỗi giờ</a>. Đổi mục tiêu 10K, HM sang 42 km bằng công thức Riegel.</p>
    <p>Dự báo: ${Object.values(SOURCES).map(([name, url]) => `<a href="${url}" target="_blank" rel="noopener">${name}</a>`).join(' hoặc ')}, số liệu khí hậu: Open-Meteo, đều theo giấy phép <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>. Số liệu theo giờ có nội suy.</p>
    <p>Cung đường coi như phẳng: đo trên mô hình độ cao <a href="https://registry.opendata.aws/copernicus-dem/" target="_blank" rel="noopener">Copernicus DEM 30 m</a>, mặt đường chỉ cao 3,5 tới 9,5 m, lên xuống làm lệch chừng một giây cả giải. Kế hoạch chưa tính gió.</p>
  </details>`;

export class Planner {
  /** changed: gọi khi mục tiêu, thời tiết hay chiến thuật vừa đổi. */
  constructor(game, store, { changed, done }) {
    Object.assign(this, { game, store, changed, done, on: false, loading: false, error: '' });
    const body = $('plBody');
    body.innerHTML = BODY;
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.nudge) {
        const el = b.parentElement.querySelector('input');
        el.stepUp(+b.dataset.nudge);
        return this.slide(el);
      }
      if (b.id === 'plTake') return this.take();
      if (b.id === 'plLoad') return this.load();
      const { key } = b.closest('.opts').dataset;
      if (key === 'src' && b.dataset.v === 'dubao' && !store.prep.cast) return this.load();
      this.set({ [key]: b.dataset.v });
    });
    body.addEventListener('input', (e) => { if (e.target.dataset.range) this.slide(e.target); });
    $('plDone').onclick = () => this.close();
    $('plGo').onclick = () => {
      const inside = game.state !== 'menu';
      this.close();
      if (inside) return;
      store.mode = 'bnwalk';
      store.save();
      game.start();
    };
  }

  open() {
    this.on = true;
    this.menu = this.game.state === 'menu';
    if (this.menu) this.game.hud.show('menu', false);
    $('plGo').hidden = !this.menu;
    this.game.input.release();
    this.game.input.active = false;
    this.game.hud.show('planner', true);
    $('plBody').scrollTop = 0;
    this.sync();
    $('plDone').focus();
  }

  close() {
    if (!this.on) return;
    this.on = false;
    this.game.hud.show('planner', false);
    if (this.menu) this.game.hud.show('menu', true);
    else this.game.input.active = true;
    document.activeElement?.blur();
    this.done(this.menu);
  }

  set(prep) {
    Object.assign(this.store.prep, prep);
    this.apply();
  }

  apply() {
    this.store.save();
    this.game.replan();
    this.changed();
    if (this.on) this.sync();
  }

  slide({ dataset: { range: key }, value }) {
    if (key !== 'sub') return this.set({ [key]: +value });
    this.store.me = { ...this.store.me, goal: 'fm', pace: subPace('fm', +value) };
    this.apply();
  }

  /** Mang đủ gel theo kế hoạch. */
  take() {
    this.store.me = { ...this.store.me, gels: Math.min(RANGES.gels[1], this.plan.gels.length) };
    this.game.redress();
    this.apply();
  }

  /** Chỉ hỏi dự báo khi người dùng bấm. */
  async load() {
    if (this.loading) return;
    this.loading = true;
    this.error = '';
    this.sync();
    try {
      this.store.prep.cast = await fetchForecast();
      this.store.prep.src = 'dubao';
    } catch (e) {
      console.warn(e);
      this.error = e.far ? `Dự báo chỉ có trước khoảng 9 ngày, chưa tới ngày ${RACE_DAY_TEXT}. Tạm tự chỉnh, ít hôm nữa bấm lại.` : `Chưa lấy được dự báo cho ngày ${RACE_DAY_TEXT}. Kiểm tra mạng rồi bấm lại, hoặc tự chỉnh.`;
    } finally {
      this.loading = false;
      this.apply();
    }
  }

  sync() {
    const { me, prep } = this.store;
    const plan = (this.plan = makePlan(me, prep));
    const body = $('plBody');
    const now = { ...prep, style: plan.style };
    body.querySelectorAll('.opts[data-key]').forEach((g) => g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === now[g.dataset.key]))));
    const sub = me.goal === 'fm' ? subOf('fm', me.pace) : Math.ceil(plan.plain / 60);
    const show = { sub: [sub, subText(sub)], temp: [prep.temp, degrees(prep.temp)], hum: [prep.hum, `${prep.hum}%`] };
    body.querySelectorAll('[data-range]').forEach((el) => {
      const key = el.dataset.range;
      if (key === 'sub') [el.min, el.max] = RANGES.pace.map((p) => subOf('fm', p));
      [el.value] = show[key];
      el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min));
      body.querySelector(`[data-out="${key}"]`).textContent = show[key][1];
    });

    $('plHead').textContent = `Về đích ${clockText(plan.finish)} sáng, sau ${fmtTime(plan.total, true)}`;
    $('plGoal').textContent = me.goal === 'fm' ? `Pace trung bình ${pace(plan.mean)}/km. Xuất phát ${clockText(START_HOUR)}.`
      : `Đổi từ mục tiêu ${GOALS[me.goal].name} sub ${subText(subOf(me.goal, me.pace))}: chạy 42 km giữ được khoảng ${pace(marathonPace(me))}/km. Kéo thanh này để đặt thẳng mục tiêu 42 km.`;

    $('plHand').hidden = prep.src !== 'tay';
    const cast = $('plCast');
    cast.hidden = prep.src === 'tay' && !this.loading && !this.error;
    const at = prep.cast && new Date(prep.cast.at);
    const wind = prep.src === 'dubao' ? Math.round(plan.sky(START_HOUR).wind) : 0;
    cast.innerHTML = '<span></span> <button type="button" id="plLoad">Cập nhật</button>';
    cast.firstChild.textContent = this.loading ? 'Đang lấy dự báo…' : this.error || (at ? `Lấy lúc ${clockText(at.getHours() + at.getMinutes() / 60)} ngày ${at.getDate()}/${at.getMonth() + 1} từ ${SOURCES[prep.cast.from][0]}. Gió ${wind} km/h. Còn xa ngày chạy thì dự báo dễ đổi, gần tới nơi nên cập nhật lại.` : '');
    $('plLoad').disabled = this.loading;
    $('plHours').innerHTML = Array.from({ length: Math.min(7, Math.ceil(plan.finish - START_HOUR) + 1) }, (_, i) => {
      const h = START_HOUR + i;
      const s = plan.sky(h);
      return `<li><span>${clockText(h)}</span><b>${Math.round(s.temp)}°</b><em>${rainWord(s.rain).replace('không mưa', s.cloud > 0.6 ? 'nhiều mây' : 'ít mây')}</em></li>`;
    }).join('');

    body.querySelectorAll('[data-key="style"] button').forEach((b) => { b.lastElementChild.textContent = b.dataset.v === plan.best ? 'nên chọn' : ''; });
    $('plSay').textContent = `${plan.style === plan.best ? `${plan.why} ` : ''}${STYLES[plan.style].say}`;
    const extra = plan.easy - plan.plain;
    $('plAims').hidden = extra < 20;
    const [keep, ease] = $('plAims').querySelectorAll('button');
    keep.textContent = `Giữ ${fmtTime(plan.plain, true)}`;
    ease.textContent = `Nới thành ${fmtTime(plan.easy, true)}`;
    $('plHard').textContent = extra < 20 ? 'Trời này hợp chạy, gần như không làm chậm.' : `Trời này khiến cùng một sức chạy chậm đi khoảng ${plan.hard.toFixed(1).replace('.', ',')}%, tức ${fmtTime(extra, true)} cho cả cự ly. ${prep.aim === 'giu' ? 'Giữ mục tiêu nghĩa là phải gắng hơn ngày mát.' : 'Đã nới giờ về đích cho vừa sức.'}`;

    const chart = $('plChart');
    const paces = Array.from({ length: 42 }, (_, i) => plan.paceAt(i * 1000 + 500));
    chart.children[0].textContent = `${pace(Math.min(...paces))} nhanh nhất`;
    chart.children[1].textContent = `${pace(Math.max(...paces))} chậm nhất`;
    chart.children[2].innerHTML = strip(plan, KM * 1000, 84, 'plSky') + plan.gels.map((k) => `<i style="--f:${(k / KM).toFixed(4)}"></i>`).join('');
    $('plRows').innerHTML = plan.splits.map((s) => `<tr><td>${short(s.a)}–${short(s.b)}</td><td>${pace(s.pace)}</td><td>${clockText(s.hour)}</td><td>${fmtTime(s.time, true)}</td><td>${skyText(s.sky).replace(', không mưa', '')}</td></tr>`).join('');

    const list = (l) => l.map(short).join(' · ');
    $('plGels').textContent = `Gel (chấm cam trên hình): ${plan.gels.map((k) => `km ${short(k)} lúc ${clockText(plan.hourAt(k * 1000))}`).join('; ')}. Ăn ngay trước trạm nước để có nước uống kèm.`;
    $('plTake').hidden = me.gels >= plan.gels.length;
    $('plTake').textContent = `Đang mang ${me.gels} gói, lấy đủ ${plan.gels.length}`;
    $('plDrinks').textContent = `Nước: khoảng ${plan.fluid} ml mỗi giờ, mỗi lần một cốc nhỏ 150 ml ở các trạm km ${list(plan.drinks)}. Chuối, cam ở trạm bù thêm đường; khát hơn thì uống thêm.`;
    $('plCuts').innerHTML = plan.cuts.map((c) => `<li class="${c.spare < 15 ? 'tight' : ''}">Km ${short(c.km)} đóng ${c.close}: tới lúc ${clockText(c.hour)}, ${c.spare >= 0 ? `dư ${c.spare} phút${c.spare < 15 ? ', sát quá' : ''}` : `trễ ${-c.spare} phút, không kịp`}</li>`).join('');
    $('plTips').innerHTML = '';
    for (const t of plan.tips) $('plTips').append(Object.assign(document.createElement('li'), { textContent: t }));
  }
}
