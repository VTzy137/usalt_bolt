// Bàn phím (dùng e.code nên không bị bộ gõ tiếng Việt ảnh hưởng) + cảm ứng.

const MAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  Space: 'jump',
};

export class Input {
  constructor() {
    this.held = new Set();
    this.active = false; // chỉ chặn phím mặc định khi đang chơi
    this.auto = false;
    this.jump = false;
    this.goPressedAt = -Infinity; // lần nhấn chạy gần nhất, để tính xuất phát hoàn hảo
    this.stick = { x: 0, y: 0, on: false };
    this.touchSprint = false;
    this.onKey = () => {};

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.target.matches?.('input[type=text], input[type=number]')) return; // đang gõ chữ
      const a = MAP[e.code];
      if (this.active && (a || e.code === 'Tab')) e.preventDefault();
      if (e.repeat) return;
      if (a && this.active) this.press(a);
      this.onKey(e.code, e);
    });
    addEventListener('keyup', (e) => {
      const a = MAP[e.code];
      if (a) this.held.delete(a);
    });
    addEventListener('blur', () => this.release());
  }

  press(a) {
    if ((a === 'up' || a === 'sprint') && !this.held.has('up') && !this.held.has('sprint')) {
      this.goPressedAt = performance.now();
    }
    if (a === 'jump') this.jump = true;
    if (a === 'down') this.auto = false;
    this.held.add(a);
  }

  release() {
    this.held.clear();
    this.jump = false;
    this.touchSprint = false;
    Object.assign(this.stick, { x: 0, y: 0, on: false });
  }

  read() {
    const h = this.held;
    const s = this.stick;
    const sprint = h.has('sprint') || this.touchSprint;
    const brake = h.has('down') || s.y > 0.55;
    const steer = Math.max(-1, Math.min(1, (h.has('right') ? 1 : 0) - (h.has('left') ? 1 : 0) + s.x));
    const go = h.has('up') || sprint || s.y < -0.25 || (this.auto && !brake);
    const jump = this.jump;
    this.jump = false;
    return { steer, throttle: go && !brake ? 1 : 0, brake, sprint: sprint && !brake, jump };
  }

  /** Cần điều khiển ảo và các nút cho điện thoại. */
  bindTouch({ stick, knob, sprint, jump }) {
    let id = null;
    let ox = 0;
    let oy = 0;
    const R = 52;
    const move = (e) => {
      if (e.pointerId !== id) return;
      const dx = Math.max(-R, Math.min(R, e.clientX - ox));
      const dy = Math.max(-R, Math.min(R, e.clientY - oy));
      this.stick.x = Math.abs(dx) < 8 ? 0 : dx / R;
      this.stick.y = dy / R;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    stick.addEventListener('pointerdown', (e) => {
      const r = stick.getBoundingClientRect();
      ox = r.left + r.width / 2;
      oy = r.top + r.height / 2;
      id = e.pointerId;
      stick.setPointerCapture(id);
      this.stick.on = true;
      move(e);
    });
    stick.addEventListener('pointermove', move);
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      Object.assign(this.stick, { x: 0, y: 0, on: false });
      knob.style.transform = '';
    };
    stick.addEventListener('pointerup', end);
    stick.addEventListener('pointercancel', end);

    sprint.addEventListener('pointerdown', (e) => {
      sprint.setPointerCapture(e.pointerId);
      if (!this.touchSprint) this.goPressedAt = performance.now();
      this.touchSprint = true;
    });
    for (const t of ['pointerup', 'pointercancel']) sprint.addEventListener(t, () => { this.touchSprint = false; });
    jump.addEventListener('pointerdown', () => { this.jump = true; });
  }
}
