import { OUTER } from './track.js';
import { km } from './races.js';

// Những việc người chơi làm trong lúc chạy ngoài việc di chuyển:
//   F  thở theo nhịp        E  lấy nước, hoa quả, gel ở trạm        H  vẫy khán giả
//   G  ăn gel mang theo
//   J K L  xử lý sự cố      Space sát vạch đích: đánh ngực về đích
// Bỏ qua cũng không sao, trừ sự cố; làm tốt thì khỏe hơn và nhanh hơn.

const BEAT = 1.15; // giây giữa hai nhịp thở
const BEATS = 5;
const PERFECT = 0.1; // lệch nhịp tối đa (giây)
const GOOD = 0.22;
const REACH_D = OUTER - 1.75; // phải chạy ở làn ngoài cùng mới với tới bàn
const LOOK = 6; // mét trước bàn thì hiện thanh canh giờ
const WAVE_REST = 10;
const DIP = 0.5; // giây giữ tư thế đánh ngực

const TROUBLES = [
  ['Chuột rút!', 'Bấm đúng thứ tự để giãn cơ'],
  ['Tuột dây giày!', 'Bấm đúng thứ tự để buộc lại'],
  ['Xóc hông!', 'Bấm đúng thứ tự để lấy lại hơi'],
];
const TABLES = {
  water: { verb: 'Lấy nước', got: 'Nước mát', miss: 'Với hụt cốc nước!' },
  fruit: { verb: 'Lấy hoa quả', got: ['Nửa quả chuối', 'Miếng cam', 'Miếng dưa hấu'], miss: 'Với hụt khay hoa quả!' },
  gel: { verb: 'Lấy gel', got: 'Gel năng lượng', miss: 'Với hụt gói gel!' },
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Interact {
  constructor(game) {
    this.game = game;
    this.reset(null);
  }

  reset(event) {
    this.event = event;
    this.breath = null; // { t, i, marks } khi đang có lượt thở
    this.breathIn = event?.solo ? Infinity : event?.long ? 8 : event?.distance <= 100 ? Infinity : 5; // 100 m quá ngắn, không kịp một lượt thở
    this.flow = 0;
    this.trouble = null; // { title, hint, keys, i, left, total }
    this.limp = 0;
    this.waveRest = 0;
    this.gesture = null;
    this.table = null;
    this.energy = 100;
    this.wall = false;
    this.gels = event?.long && !event.solo ? this.game.store.me.gels : 0;
    this.troubles = [];
    if (!event) return;
    const { distance, stations, scale } = event;
    const near = (p) => stations.some((k) => Math.abs((k * 1000) / scale - p) < (event.city ? 30 : 45));
    for (let i = 0; i < event.troubles; i++) {
      let p = ((i + 0.55 + Math.random() * 0.35) / event.troubles) * distance * 0.93;
      while (near(p)) p -= 5;
      this.troubles.push(p);
    }
  }

  // ---------- ảnh hưởng lên người chạy ----------

  get paceFactor() {
    return (this.flow > 0 ? 1.03 : 1) * (this.wall ? 0.82 : 1) * (this.trouble ? 0.85 : 1) * (this.limp > 0 ? 0.68 : 1);
  }
  get drainFactor() { return this.flow > 0 ? 0.5 : 1; }
  get regenFactor() { return this.wall ? 0.4 : 1; }
  /** Đánh ngực đưa thân người vươn tới trước bao nhiêu mét. */
  get lunge() {
    const g = this.gesture;
    return g?.kind === 'dip' ? 0.45 * clamp(g.t / 0.14, 0, 1) : 0;
  }

  // ---------- mỗi bước ----------

  step(dt, racing) {
    const { player: me, course, hud, sound } = this.game;
    this.flow = Math.max(0, this.flow - dt);
    this.limp = Math.max(0, this.limp - dt);
    this.waveRest = Math.max(0, this.waveRest - dt);
    this.moveGesture(dt);
    if (!racing) return;
    const left = this.event.distance - me.progress;

    if (this.event.long && !this.event.solo) {
      this.energy = Math.max(0, this.energy - ((100 * me.speed * dt) / (this.event.fuel * this.event.distance)) * (me.sprint ? 1.35 : 1));
      if (!this.energy && !this.wall) {
        this.wall = true;
        sound.hit();
        hud.toast(`Đụng tường! Hết năng lượng, ${this.gels ? 'ăn gel mang theo đi' : 'ăn gel ở trạm tới'}`, 'bad', 3);
      }
    }

    // bàn ở trạm: chạy qua mà không lấy thì thôi
    const reach = this.event.city ? 32 : 50;
    this.table = null;
    for (const t of course.tables) if (!t.used && this.away(t) > -1.6 && this.away(t) < (this.table ? this.away(this.table) : reach)) this.table = t;

    if (this.trouble) {
      if ((this.trouble.left -= dt) <= 0) this.endTrouble(false);
    } else if (this.troubles.length && me.progress > this.troubles[0] && !me.airborne) {
      this.troubles.shift();
      const [title, hint] = TROUBLES[(Math.random() * TROUBLES.length) | 0];
      const total = 5;
      this.trouble = { title, hint, i: 0, left: total, total, bad: 0, keys: Array.from({ length: 5 }, () => 'JKL'[(Math.random() * 3) | 0]) };
      this.breath = null;
      sound.beep(false);
    }

    if (this.breath) {
      const b = this.breath;
      b.t += dt;
      if (b.t > b.i * BEAT + BEAT + GOOD) this.mark(0);
    } else if (!this.trouble && !(this.table && this.away(this.table) < 30) && left > (this.event.long ? 90 : 60)) {
      if ((this.breathIn -= dt) <= 0) this.breath = { t: 0, i: 0, marks: [] };
    }
  }

  /** Còn bao nhiêu mét nữa tới bàn, theo hướng đang chạy. */
  away(t) {
    const { player: me } = this.game;
    return (t.p - me.progress) * (me.back ? -1 : 1);
  }

  // ---------- thao tác ----------

  act(what) {
    const { game } = this;
    const racing = game.state === 'race' && !game.player.finished;
    if (what === 'wave') return this.wave();
    if (!racing) return;
    if (what === 'breath') this.tapBreath();
    else if (what === 'grab') this.grab();
    else if (what === 'gel') this.eat();
    else if ('JKL'.includes(what)) this.tapTrouble(what);
  }

  tapBreath() {
    const b = this.breath;
    if (!b) return;
    const off = Math.abs(b.t - (b.i + 1) * BEAT);
    if (off > BEAT / 2) return; // còn sớm quá, coi như chưa bấm
    this.game.sound.breath();
    this.mark(off < PERFECT ? 2 : off < GOOD ? 1 : 0);
  }

  /** Chấm một nhịp: 2 chuẩn, 1 được, 0 lỡ. */
  mark(score) {
    const b = this.breath;
    const { player: me, sound, hud } = this.game;
    b.marks.push(score);
    b.i++;
    if (score) {
      me.stamina = Math.min(100, me.stamina + score * 3);
      sound.tone(score > 1 ? 880 : 660, 0.12, { type: 'triangle', vol: 0.09 });
    }
    if (b.i < BEATS) return;
    const total = b.marks.reduce((a, x) => a + x, 0);
    if (total >= BEATS * 2 - 3 && !b.marks.includes(0)) {
      this.flow = 9;
      me.stamina = Math.min(100, me.stamina + 10);
      sound.boost();
      hud.toast('Vào guồng! Chạy nhẹ tênh', 'good', 1.6);
    }
    this.breath = null;
    this.breathIn = this.event.long ? 15 : 8;
  }

  grab() {
    const t = this.table;
    const { player: me, sound, hud } = this.game;
    if (!t || this.away(t) > LOOK) return;
    if (me.d < REACH_D) {
      const advice = this.event.city ? 'chạy sát lề có bàn' : 'ra làn ngoài cùng';
      return hud.toast(`Xa bàn quá, ${advice}`, 'bad', 1);
    }
    const off = Math.abs(t.p - me.progress);
    const info = TABLES[t.kind];
    t.used = true;
    this.table = null;
    if (off > 1.5) {
      this.pose('grab', 0.45);
      sound.hit();
      hud.toast(info.miss, 'bad', 1.2);
      return;
    }
    const clean = off < 0.65;
    const sip = this.event.sip ?? 50;
    if (t.kind === 'water') me.stamina = Math.min(100, me.stamina + sip * (clean ? 1 : 0.65));
    else if (t.kind === 'fruit') { // ít đường hơn gel nhưng có thêm nước
      me.stamina = Math.min(100, me.stamina + sip * 0.4);
      this.energy = Math.min(100, this.energy + this.event.gel * (clean ? 0.4 : 0.25));
      if (this.energy > 8) this.wall = false;
    } else {
      this.energy = Math.min(100, this.energy + this.event.gel * (clean ? 1 : 0.7));
      this.wall = false;
    }
    if (t.kind === 'water') me.tired = false;
    this.pose('grab', 0.4, t.kind);
    sound.drink();
    const got = Array.isArray(info.got) ? info.got[(Math.random() * info.got.length) | 0] : info.got;
    hud.toast(`${got}${clean ? ', bắt chuẩn!' : ''}`, 'good', 1.2);
  }

  /** Ăn một gói gel trong đai. */
  eat() {
    const { player: me, sound, hud } = this.game;
    if (!this.gels || this.trouble || this.gesture) return;
    if (this.energy > 90) return hud.toast('Năng lượng còn đầy, để dành gel', '', 1.2);
    this.gels--;
    this.energy = Math.min(100, this.energy + this.event.gel);
    this.wall = false;
    me.runner.gear.gels(this.gels);
    this.pose('drink', 1.3, 'gel');
    sound.drink();
    hud.toast(this.gels ? `Ăn gel, còn ${this.gels} gói` : 'Ăn gói gel cuối cùng', 'good', 1.3);
  }

  tapTrouble(key) {
    const q = this.trouble;
    if (!q) return;
    const { sound } = this.game;
    if (q.keys[q.i] !== key) {
      q.left -= 0.6;
      q.bad++;
      sound.tone(170, 0.14, { type: 'square', vol: 0.07 });
      return;
    }
    q.i++;
    sound.tone(520 + q.i * 90, 0.1, { type: 'triangle', vol: 0.12 });
    if (q.i === q.keys.length) this.endTrouble(true);
  }

  endTrouble(ok) {
    const { player: me, sound, hud } = this.game;
    this.trouble = null;
    this.breathIn = Math.max(this.breathIn, 6);
    if (ok) {
      me.stamina = Math.min(100, me.stamina + 20);
      me.coins += 5;
      sound.coin();
      hud.toast('Xử lý gọn! +5 xu', 'good', 1.4);
    } else {
      this.limp = 4;
      me.stamina = Math.max(0, me.stamina - 15);
      sound.hit();
      hud.toast('Phải chạy chậm lại một lúc', 'bad', 1.6);
    }
  }

  wave() {
    const { game } = this;
    if (!['race', 'finish', 'free'].includes(game.state) || this.waveRest > 0 || this.gesture) return;
    const me = game.player;
    const close = game.state === 'free' || me.d > OUTER - 4.2; // ba làn ngoài, sát khán đài
    this.waveRest = WAVE_REST;
    this.pose('wave', 1.7);
    me.stamina = Math.min(100, me.stamina + (close ? 14 : 7));
    game.excite = 1;
    game.sound.cheer();
    game.hud.toast(this.event?.city ? 'Bà con hò reo cổ vũ!' : close ? 'Khán đài nổ tung!' : 'Khán giả reo hò!', 'good', 1.1);
  }

  dip() {
    if (this.gesture?.kind === 'dip') return;
    this.pose('dip', DIP);
    this.game.sound.jump();
  }

  // ---------- động tác ----------

  pose(kind, dur, item = null) {
    this.gesture = { kind, t: 0, dur, item };
  }

  moveGesture(dt) {
    const g = this.gesture;
    if (!g || (g.t += dt) < g.dur) return;
    this.gesture = null;
    if (g.kind === 'grab' && g.item) this.pose('drink', 1.3, g.item);
    // vươn sớm quá thì mất đà trước khi tới vạch
    if (g.kind === 'dip' && !this.game.player.finished) this.game.player.speed *= 0.8;
  }

  // ---------- phần cho giao diện ----------

  view() {
    const { player: me, state } = this.game;
    const racing = state === 'race' && !me.finished;
    const left = racing ? this.event.distance - me.progress : Infinity;
    let prompt = null;
    if (racing && this.trouble) prompt = null; // đang có sự cố thì chỉ hiện một việc
    else if (left < 14 && !this.event.solo && !me.back) prompt = { key: 'Space', act: 'jump', text: 'Sát vạch thì đánh ngực!', at: null };
    else if (racing && this.table) {
      const away = this.away(this.table);
      const reach = me.d >= REACH_D;
      if (away > LOOK || !reach) {
        const station = this.table.code ?? `Trạm ${km(this.table.km, this.table.km % 1 ? 1 : 0)} km`;
        const side = me.back ? 'trái' : 'phải';
        const approach = this.event.city ? `chạy sát lề ${side}` : 'ra làn ngoài cùng';
        const stay = this.event.city ? 'giữ sát lề' : 'giữ làn này';
        prompt = { key: null, text: `${station}: ${reach ? stay : approach}`, at: null };
      } else {
        prompt = { key: 'E', act: 'grab', text: TABLES[this.table.kind].verb, at: clamp(0.5 - away / LOOK / 2, 0, 1) };
      }
    }
    if (racing && !prompt && !this.trouble && this.gels && this.event.long && this.energy < 22) prompt = { key: 'G', act: 'gel', text: 'Sắp cạn năng lượng, ăn gel đi', at: null };
    const b = racing ? this.breath : null;
    return {
      prompt,
      breath: b && { near: ((b.i + 1) * BEAT - b.t) / BEAT, marks: b.marks, total: BEATS },
      trouble: racing ? this.trouble : null,
      energy: this.event?.long && !this.event.solo ? this.energy : null,
      gels: this.event?.long && !this.event.solo ? this.gels : null,
      wall: this.wall,
      flow: this.flow > 0,
      limp: this.limp > 0,
      wave: this.waveRest <= 0,
    };
  }
}
