import * as THREE from 'three';
import { CELL, Mesher, flat, pick, rgb, rnd } from './mesher.js';
import { unpack } from './road.js';
import { cover } from './ads.js';
import { canvas } from './kit.js';
import { photo } from './photo.js';

// Nhà hai bên đường. Vị trí, bề rộng, chiều sâu, số tầng, màu mái lấy từ dữ liệu; những tòa nhận ra được trên ảnh thì kiểu nhà
// và màu tường cũng ghi riêng từng tòa. Còn lại (cửa sổ, màu sơn nhà ống) là dựng chung một kiểu trầm cho giống phố, không
// phải đúng từng căn, nên không gắn tên hiệu.

export const [TUBE, VILLA, OFFICE, SHED, GLASS, TERRACE, TEMPLE, FLATS, HOTEL, STRIP, CLASSIC, MANSARD] = Array.from({ length: 12 }, (_, i) => i); // khớp với tools/bacninh_look.py

// Tường nhà ống: phần lớn quét vôi trắng, kem, vàng nhạt, xi măng; thỉnh thoảng mới có xanh, hồng nhạt.
const PAINTS = ['#eee7d8', '#f1efe8', '#e8dcc0', '#dfdbd2', '#ece3cc', '#e4e2dc', '#e6d3ac', '#d8d4ca', '#efe9dc', '#cfd6d2', '#dfc8b4', '#c9c5bc'].map(rgb);
const YELLOWS = ['#f0d795', '#ecd08a', '#f3e2b0', '#efe3c4', '#e9c878'].map(rgb); // nhà cơ quan
const CEMENT = ['#a09c93', '#938f88', '#aaa69c'].map(rgb); // hông nhà để trần
// Hai bảng màu này đánh số từ 1, khớp với tools/bacninh_look.py; 0 là dữ liệu không rõ.
const WALLS = [null, '#efe3c8', '#f2f0ea', '#d6d7d4', '#ecd08a', '#7b8389', '#b98468', '#b9ccd8'].map((c) => c && rgb(c));
const TOPS = [null, '#bd7462', '#cf9069', '#a06f5e', '#8fb3a2', '#7fa3c6', '#e6e7e3', '#a9a8a2', '#74767a'].map((c) => c && rgb(c));
const TILED = 5; // từ đây trở xuống là mái dốc lợp ngói hoặc tôn màu, trên đó là mái bằng
/** Màu mái có xê dịch chút ít để cả dãy không đều tăm tắp. */
const shade = (c, k = 0.1) => { const f = 1 - k + rnd() * k * 1.6; return c.map((v) => v * f); };
/** Mái đỏ cam là ngói, màu khác là tôn. */
const topping = (c) => (c[0] > c[2] * 1.3 ? 'roof' : 'tin');
const topOf = (b, guess) => shade(TOPS[b.top || guess]);
const guessTop = () => pick([1, 1, 1, 1, 2, 3, 4, 5, 7, 7, 7, 6]);

export function facades() {
  const wall = (x, w, h) => {
    x.fillStyle = '#f7f6f2';
    x.fillRect(0, 0, w, h);
    const plaster = x.createLinearGradient(0, 0, 0, h);
    plaster.addColorStop(0, 'rgba(255,255,255,.16)');
    plaster.addColorStop(0.65, 'rgba(255,255,255,0)');
    plaster.addColorStop(1, 'rgba(117,103,86,.16)');
    x.fillStyle = plaster;
    x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(80,60,40,.10)';
    for (let i = 0; i < 6; i++) x.fillRect(rnd() * w, 0, 3 + rnd() * 10, h);
    x.fillStyle = 'rgba(0,0,0,.20)';
    x.fillRect(0, h - 8, w, 8);
    x.fillStyle = 'rgba(255,255,255,.8)';
    x.fillRect(0, h - 14, w, 6);
  };
  const glass = (x, a, b, w, h, tone = ['#5b7686', '#2f4452']) => {
    const g = x.createLinearGradient(a, b, a + w * 0.6, b + h);
    g.addColorStop(0, tone[0]);
    g.addColorStop(1, tone[1]);
    x.fillStyle = g;
    x.fillRect(a, b, w, h);
  };
  const frame = (x, a, b, w, h, cols, color) => {
    x.strokeStyle = color;
    x.lineWidth = 6;
    x.strokeRect(a, b, w, h);
    x.lineWidth = 4;
    for (let i = 1; i < cols; i++) x.strokeRect(a + (w * i) / cols, b, 0.1, h);
  };
  const rail = (x, a, y, w, color) => {
    x.strokeStyle = color;
    x.lineWidth = 3;
    for (let i = a; i <= a + w; i += 11) x.strokeRect(i, y, 0.1, 46);
    x.lineWidth = 6;
    x.strokeRect(a, y, w, 0.1);
    x.strokeRect(a, y + 48, w, 0.1);
  };
  const kinds = [
    { wins: [[52, 46, 152, 200]], draw(x, w, h) { wall(x, w, h); glass(x, 52, 46, 152, 200); frame(x, 52, 46, 152, 200, 4, '#fbfbf8'); rail(x, 20, 190, 216, '#4a4a48'); } },
    { wins: [[34, 62, 74, 118], [148, 62, 74, 118]], draw(x, w, h) {
      wall(x, w, h);
      for (const a of [34, 148]) {
        glass(x, a, 62, 74, 118);
        frame(x, a, 62, 74, 118, 2, '#6b4a34');
        x.fillStyle = 'rgba(0,0,0,.16)';
        x.fillRect(a - 8, 184, 90, 8);
        x.fillStyle = '#ffffff';
        x.fillRect(a - 8, 48, 90, 8);
      }
    } },
    { wins: [[24, 40, 136, 180]], draw(x, w, h) {
      wall(x, w, h);
      glass(x, 24, 40, 136, 180, ['#7fa0ae', '#38505e']);
      frame(x, 24, 40, 136, 180, 3, '#33383a');
      x.fillStyle = '#8a6a4c';
      for (let i = 0; i < 6; i++) x.fillRect(174 + i * 12, 20, 6, 216);
    } },
    { wins: [[0, 40, 256, 170]], draw(x, w, h) { x.fillStyle = '#dfe5e6'; x.fillRect(0, 0, w, h); glass(x, 0, 40, w, 170, ['#7fb0c8', '#2f5a72']); frame(x, 0, 40, w, 170, 4, '#c9d2d4'); } },
    { wins: [[24, 60, 88, 130], [150, 60, 60, 90]], draw(x, w, h) {
      wall(x, w, h);
      x.fillStyle = 'rgba(0,0,0,.28)';
      x.fillRect(14, 40, 108, 200);
      glass(x, 24, 60, 88, 178);
      frame(x, 24, 60, 88, 178, 2, '#f2f2ee');
      rail(x, 14, 186, 108, '#e8e8e4');
      glass(x, 150, 70, 64, 96);
      frame(x, 150, 70, 64, 96, 2, '#f2f2ee');
      x.fillStyle = '#c3c7c6';
      x.fillRect(226, 160, 24, 30);
    } },
    { wins: [[40, 60, 176, 110]], draw(x, w, h) {
      wall(x, w, h);
      glass(x, 40, 60, 176, 110);
      frame(x, 40, 60, 176, 110, 4, '#f8f8f4');
      x.fillStyle = 'rgba(160,80,40,.35)';
      x.fillRect(0, 200, w, 30);
      x.fillStyle = 'rgba(0,0,0,.10)';
      x.fillRect(0, 0, 14, h);
    } },
    { wins: [], draw(x, w, h) {
      x.fillStyle = '#dfe3e4';
      x.fillRect(0, 0, w, h);
      for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.5)' : 'rgba(0,0,0,.14)'; x.fillRect(i * 8, 0, 4, h); }
      glass(x, 90, 30, 76, 34);
    } },
    { wins: [[46, 66, 60, 130], [150, 66, 60, 130]], draw(x, w, h) { // cửa vòm, ban công con tiện
      wall(x, w, h);
      for (const a of [46, 150]) {
        x.fillStyle = '#ffffff';
        x.beginPath(); x.arc(a + 30, 70, 38, Math.PI, 0); x.fill();
        x.fillRect(a - 8, 70, 76, 130);
        x.beginPath(); x.arc(a + 30, 70, 30, Math.PI, 0); x.fillStyle = '#43606e'; x.fill();
        glass(x, a, 70, 60, 126);
        frame(x, a, 70, 60, 126, 2, '#7a5236');
      }
      x.fillStyle = 'rgba(0,0,0,.18)';
      x.fillRect(10, 196, 236, 46);
      x.fillStyle = '#fbfaf5';
      for (let i = 14; i < 240; i += 17) { x.beginPath(); x.ellipse(i + 5, 216, 5, 15, 0, 0, 7); x.fill(); }
      x.fillRect(8, 190, 240, 9);
      x.fillRect(8, 232, 240, 9);
    } },
    { wins: [[52, 60, 54, 130], [150, 60, 54, 130]], draw(x, w, h) { // dãy nhà trắng kiểu cổ điển: trụ nổi, gờ chỉ
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(0,0,0,.10)';
      for (const a of [0, 116, 236]) { x.fillRect(a + 18, 10, 4, h); x.fillRect(a - 2, 10, 3, h); }
      for (const a of [52, 150]) {
        glass(x, a, 60, 54, 130, ['#7f96a2', '#3a4e5a']);
        frame(x, a, 60, 54, 130, 2, '#f4f4ee');
        x.fillStyle = 'rgba(0,0,0,.14)';
        x.fillRect(a - 8, 192, 70, 6);
        x.fillStyle = '#e6e2d6';
        x.fillRect(a - 8, 40, 70, 14);
      }
      x.fillStyle = 'rgba(0,0,0,.16)';
      x.fillRect(0, h - 10, w, 5);
    } },
    { wins: [[60, 60, 136, 136]], draw(x, w, h) { // nhà cũ: cửa chớp gỗ, tường ố
      wall(x, w, h);
      x.fillStyle = 'rgba(70,64,50,.20)';
      for (let i = 0; i < 14; i++) x.fillRect(rnd() * w, 0, 2 + rnd() * 14, 30 + rnd() * 120);
      x.fillStyle = '#3f6a52';
      x.fillRect(60, 60, 136, 136);
      x.fillStyle = 'rgba(0,0,0,.28)';
      for (let y = 66; y < 192; y += 8) x.fillRect(64, y, 128, 3);
      for (const a of [60, 126, 192]) x.fillRect(a, 60, 4, 136);
      rail(x, 24, 188, 208, '#6a6a64');
    } },
    { wins: [[20, 20, 96, 216], [152, 56, 84, 56], [152, 160, 84, 56]], draw(x, w, h) { // nửa vách kính sẫm khung xanh, nửa tường trắng có ban công
      x.fillStyle = '#eceae4';
      x.fillRect(0, 0, w, h);
      glass(x, 0, 0, 132, h, ['#2c4250', '#152430']);
      x.strokeStyle = '#1f2f3a';
      x.lineWidth = 3;
      for (let i = 0; i <= 4; i++) x.strokeRect(i * 33, 0, 0.1, h);
      for (const y of [64, 128, 192]) x.strokeRect(0, y, 132, 0.1);
      x.fillStyle = '#2d6fc0';
      x.fillRect(130, 0, 10, h);
      glass(x, 158, 46, 82, 150, ['#4a6070', '#263843']);
      x.fillStyle = '#f7f6f2';
      x.fillRect(150, 176, 98, 40);
      x.fillStyle = 'rgba(0,0,0,.22)';
      x.fillRect(150, 214, 98, 8);
    } },
    { wins: [[36, 70, 66, 112], [154, 70, 66, 112]], draw(x, w, h) { // khách sạn, văn phòng: ô cửa sổ đều, gờ ngang mảnh
      x.fillStyle = '#fbfaf6';
      x.fillRect(0, 0, w, h);
      for (const a of [36, 154]) {
        glass(x, a, 70, 66, 112, ['#6d8290', '#32444f']);
        frame(x, a, 70, 66, 112, 2, '#d9dbd8');
        x.fillStyle = 'rgba(0,0,0,.14)';
        x.fillRect(a - 6, 184, 78, 6);
      }
      x.fillStyle = 'rgba(0,0,0,.12)';
      x.fillRect(0, h - 12, w, 6);
      x.fillStyle = 'rgba(0,0,0,.05)';
      x.fillRect(118, 0, 20, h);
    } },
  ];
  return kinds.map(({ draw, wins }) => {
    const mat = new THREE.MeshLambertMaterial({
      map: canvas(512, 512, (x) => { // vẽ cửa rồi phủ vân vữa chụp thật lên cả mặt tường
        x.scale(2, 2);
        draw(x, 256, 256);
        x.globalCompositeOperation = 'multiply';
        x.globalAlpha = 0.6;
        x.drawImage(photo.wall.image, 0, 0, 256, 256);
      }, true), vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0,
      emissiveMap: canvas(256, 256, (x, w, h) => {
        x.fillStyle = '#000';
        x.fillRect(0, 0, w, h);
        for (const [a, b, c, d] of wins) {
          const g = x.createLinearGradient(0, b, 0, b + d);
          g.addColorStop(0, '#ffdf9c');
          g.addColorStop(1, '#a8682a');
          x.fillStyle = g;
          x.fillRect(a, b, c, d);
        }
      }, true),
    });
    // mỗi phòng sáng tắt khác nhau
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= step(0.62, fract(sin(dot(floor(vMapUv), vec2(12.99, 78.23))) * 43758.5453));');
    };
    return mat;
  });
}

// Cửa hàng tầng trệt: cửa kính, cửa cuốn, cửa xếp với dải bảng hiệu một màu. Không ghi chữ vì không biết tên thật.
const BANDS = ['#b8332a', '#2f6f56', '#d9d5cb', '#2c5f9a', '#8a8f90', '#c8892c', '#4a4c50', '#e6e2d6', '#7b2f2a', '#3a7f94', '#bdb8ac', '#8d6a4a', '#a9adab', '#54606a', '#c9c3b4', '#6f7f5a'];
export function shopTexture(lit) {
  return canvas(1024, 1024, (x) => {
    x.fillStyle = '#000';
    x.fillRect(0, 0, 1024, 1024);
    BANDS.forEach((band, i) => {
      x.save();
      x.translate((i % 4) * 256, Math.floor(i / 4) * 256);
      x.beginPath();
      x.rect(0, 0, 256, 256);
      x.clip();
      if (!lit) { x.fillStyle = '#d4d0c6'; x.fillRect(0, 0, 256, 256); }
      const kind = [0, 1, 0, 2, 1, 0, 2, 1][i % 8]; // cửa kính, cửa cuốn, cửa xếp
      if (kind) {
        if (!lit) {
          x.fillStyle = kind === 1 ? '#a7adae' : '#6f7d74';
          x.fillRect(16, 74, 224, 182);
          x.fillStyle = 'rgba(0,0,0,.16)';
          if (kind === 1) { // cửa cuốn: tôn sóng xoay ngang
            x.save();
            x.translate(16, 74);
            x.rotate(Math.PI / 2);
            x.globalCompositeOperation = 'multiply';
            x.drawImage(photo.tin.image, 0, 0, 182, -224);
            x.restore();
          } else for (let a = 16; a < 240; a += 14) x.fillRect(a, 74, 3, 182);
        }
      } else {
        const g = x.createLinearGradient(0, 70, 0, 256);
        g.addColorStop(0, lit ? '#ffe2a8' : '#66716f');
        g.addColorStop(1, lit ? '#6a4a24' : '#2a302e');
        x.fillStyle = g;
        x.fillRect(16, 74, 224, 182);
        for (let k = 0; k < 14; k++) {
          x.fillStyle = `hsla(${rnd() * 360},16%,${lit ? 42 : 46}%,.55)`;
          x.fillRect(22 + rnd() * 196, 118 + rnd() * 106, 10 + rnd() * 22, 8 + rnd() * 24);
        }
        if (!lit) { x.strokeStyle = '#dcdad4'; x.lineWidth = 5; x.strokeRect(16, 74, 76, 182); x.strokeRect(164, 74, 76, 182); }
      }
      if (!lit) { x.fillStyle = band; x.fillRect(4, 14, 248, 50); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(4, 60, 248, 5); }
      x.restore();
    });
  });
}

const BASE_H = 3.9; // tầng trệt
const FLOOR = 3.4;
const TILE = 2.4; // mét cho một lần lặp của vân mái
const up = (n, k, h) => { const l = Math.hypot(k, h) || 1; return [(n[0] * h) / l, k / l, (n[1] * h) / l]; };

/** Một căn nhà hình chữ nhật: khung tọa độ riêng, trục n nhìn ra đường. */
class House {
  constructor(part, x, z, w, d, deg, lv, wall = 0, top = 0) {
    const a = (deg * Math.PI) / 180;
    const u = [Math.cos(a), Math.sin(a)];
    Object.assign(this, { part, x, z, w, d, lv, wall, top, u, n: [-u[1], u[0]], W: w / 2, D: d / 2, h: BASE_H + (lv - 1) * FLOOR });
  }

  at(p, q, y) { return [this.x + this.u[0] * p + this.n[0] * q, y, this.z + this.u[1] * p + this.n[1] * q]; }
  mid(p, q) { return [this.x + this.u[0] * p + this.n[0] * q, this.z + this.u[1] * p + this.n[1] * q]; }

  /** Bốn mặt tường. sides: 'plain' là tường trơn, không thì dùng cùng mặt tiền. */
  shell(kind, paint, { h = this.h, from = 0, floors = this.lv, sides = null, bay = 5, back = true } = {}) {
    const { u, n, W, D, w, d } = this;
    const m = this.part(`f${kind}`);
    const at = (p, q, y) => this.at(p, q, y);
    const [u0, v0] = [(rnd() * 40) | 0, (rnd() * 40) | 0];
    const bays = (l) => Math.max(1, Math.round(l / bay));
    if (floors > 0) m.quad(at(-W, D, from), at(W, D, from), at(W, D, h), at(-W, D, h), [n[0], 0, n[1]], [u0, v0, u0 + bays(w), v0 + floors], paint);
    if (back) m.quad(at(W, -D, 0), at(-W, -D, 0), at(-W, -D, h), at(W, -D, h), [-n[0], 0, -n[1]], [u0, v0, u0 + bays(w), v0 + Math.max(1, this.lv)], paint);
    const s = sides ? this.part('plain') : m;
    const uv = sides ? [0, 0, d / 3, h / 3] : [u0, v0, u0 + bays(d), v0 + Math.max(1, this.lv)];
    s.quad(at(W, D, 0), at(W, -D, 0), at(W, -D, h), at(W, D, h), [u[0], 0, u[1]], uv, sides ?? paint);
    s.quad(at(-W, -D, 0), at(-W, D, 0), at(-W, D, h), at(-W, -D, h), [-u[0], 0, -u[1]], uv, sides ?? paint);
  }

  /** Mái dốc bốn phía, nóc chạy theo chiều dài. */
  hip(h, rise, over, color) {
    const W = this.W + over;
    const D = this.D + over;
    const k = Math.min(W, D);
    const [a, b] = [W - k, D - k];
    const m = this.part(topping(color));
    const { u, n } = this;
    const lo = (p, q) => this.at(p, q, h - 0.12);
    const hi = (p, q) => this.at(p, q, h + rise);
    const s = Math.hypot(k, rise) / TILE;
    const side = (p, q, r, t, dir, l) => m.quad(p, q, r, t, up(dir, k, rise), [0, 0, l / TILE, s], color);
    side(lo(-W, D), lo(W, D), hi(a, b), hi(-a, b), n, W * 2);
    side(lo(W, -D), lo(-W, -D), hi(-a, -b), hi(a, -b), n.map((v) => -v), W * 2);
    side(lo(W, D), lo(W, -D), hi(a, -b), hi(a, b), u, D * 2);
    side(lo(-W, -D), lo(-W, D), hi(-a, b), hi(-a, -b), u.map((v) => -v), D * 2);
  }

  /** Mái hai dốc; deep: nóc chạy vuông góc với đường, đầu hồi quay ra phố. */
  gable(h, rise, over, color, wall, deep = true) {
    const { u, n } = this;
    const [L, S] = deep ? [this.D, this.W] : [this.W, this.D];
    const [a, b] = deep ? [n, u] : [u, n];
    const at = (l, s, y) => (deep ? this.at(s, l, y) : this.at(l, s, y));
    const m = this.part(topping(color));
    const t = Math.hypot(S, rise) / TILE;
    for (const k of [1, -1]) m.quad(at(-L - over, k * (S + over), h - 0.1), at(L + over, k * (S + over), h - 0.1), at(L + over, 0, h + rise), at(-L - over, 0, h + rise), up(b.map((v) => v * k), S, rise), [0, 0, (L * 2) / TILE, t], color);
    for (const k of [1, -1]) this.part('plain').tri(at(k * L, -S, h), at(k * L, S, h), at(k * L, 0, h + rise), [a[0] * k, 0, a[1] * k], wall);
  }

  flat(h, wall, lip = 0.8, color = [0.55, 0.53, 0.5]) {
    const { u, n, W, D } = this;
    const m = this.part('plain');
    const at = (p, q, y) => this.at(p, q, y);
    m.quad(at(-W, D, h), at(W, D, h), at(W, -D, h), at(-W, -D, h), [0, 1, 0], [0, 0, 1, 1], color);
    if (!lip) return;
    const t = h + lip;
    m.quad(at(-W, D, h), at(W, D, h), at(W, D, t), at(-W, D, t), [n[0], 0, n[1]], [0, 0, 1, 0.3], wall);
    m.quad(at(W, -D, h), at(-W, -D, h), at(-W, -D, t), at(W, -D, t), [-n[0], 0, -n[1]], [0, 0, 1, 0.3], wall);
    m.quad(at(W, D, h), at(W, -D, h), at(W, -D, t), at(W, D, t), [u[0], 0, u[1]], [0, 0, 1, 0.3], wall);
    m.quad(at(-W, -D, h), at(-W, D, h), at(-W, D, t), at(-W, -D, t), [-u[0], 0, -u[1]], [0, 0, 1, 0.3], wall);
  }

  box(p, q, w, h, d, color, y = 0, part = 'plain') { this.part(part).box(this.mid(p, q), this.u, this.n, w, h, d, color, y); }
}

const BUILD = {
  /** Nhà ống: tầng trệt là cửa hàng, hông để trần xi măng, mái tôn hoặc sân thượng tùy màu mái nhìn thấy từ trên cao. */
  [TUBE](b, shop, flags) {
    const { W, D, w, d, h, lv, n } = b;
    const paint = WALLS[b.wall] ?? pick(PAINTS);
    const plain = b.part('plain');
    const bare = rnd() < 0.62 ? pick(CEMENT) : paint.map((v) => v * 0.82);
    const top = b.top || guessTop();
    if (shop) {
      const s = b.part('shop');
      const count = Math.max(1, Math.round(w / 6));
      for (let j = 0; j < count; j++) {
        const t = (rnd() * BANDS.length) | 0;
        const a0 = (t % 4) / 4;
        const b1 = 1 - Math.floor(t / 4) / 4;
        const [l, r] = [-W + (w * j) / count, -W + (w * (j + 1)) / count];
        s.quad(b.at(l, D, 0), b.at(r, D, 0), b.at(r, D, BASE_H), b.at(l, D, BASE_H), [n[0], 0, n[1]], [a0 + 0.004, b1 - 0.246, a0 + 0.246, b1 - 0.004]);
      }
      if (rnd() < 0.3) { // mái hiên tôn, bạt
        const c = pick([[0.62, 0.22, 0.17], [0.16, 0.34, 0.5], [0.2, 0.42, 0.32], [0.6, 0.6, 0.58]]);
        plain.quad(b.at(-W, D + 1.5, 2.65), b.at(W, D + 1.5, 2.65), b.at(W, D, 3.1), b.at(-W, D, 3.1), [n[0] * 0.3, 0.95, n[1] * 0.3], [0, 0, 1, 1], c);
      }
      if (rnd() < 0.3) flags.doors.push([...b.at(0, D, 0), Math.atan2(n[0], n[1])]);
      if (rnd() < 0.04) flags.push([...b.at(W * 0.75, D + 0.1, 3.3), Math.atan2(n[0], n[1])]);
    }
    const kind = lv <= 2 && rnd() < 0.55 ? 9 : pick([0, 1, 1, 2, 7]);
    b.shell(kind, paint, { from: shop ? BASE_H : 0, floors: lv - (shop ? 1 : 0), sides: bare });
    if (shop) for (let k = 0; k < lv - 1 && k < 4; k++) if (rnd() < 0.5) b.box(0, D + 0.45, w * 0.94, 0.95, 0.9, paint, BASE_H + k * FLOOR - 0.12);
    const color = topOf(b, top);
    if (top > TILED) {
      b.flat(h, paint, 0.8, color);
      if (d > 8 && lv > 1) b.box(0, -D + 2.4, Math.min(w * 0.8, 3.4), 2.7, 3.6, bare, h);
      if (rnd() < 0.5) b.box(W * 0.4, D * 0.3, 1.1, 1.3, 1.1, [0.8, 0.83, 0.85], h + 0.6); // bồn nước
    } else b.gable(h, Math.min(1.9, w * 0.24), 0.35, color, paint);
  },

  [VILLA](b) {
    const paint = WALLS[b.wall] ?? pick([rgb('#f2ead8'), rgb('#efe0c0'), rgb('#f4f1ea')]);
    b.shell(pick([1, 7]), paint, { bay: 4.6 });
    if (b.top > TILED) b.flat(b.h, paint, 0.9, topOf(b, 7)); else b.hip(b.h, Math.min(b.W, b.D) * 0.62, 0.6, topOf(b, 2));
    b.box(0, b.D + 0.7, Math.min(b.w * 0.6, 4), 0.25, 1.4, paint, BASE_H);
  },

  /** Trụ sở, trường học: tường vàng, mái ngói đỏ, sảnh nhô ra giữa. */
  [OFFICE](b, shop, flags) {
    const paint = WALLS[b.wall] ?? pick(YELLOWS);
    b.shell(5, paint);
    if (b.top <= TILED) b.hip(b.h, Math.min(b.W, b.D) * 0.5, 0.8, topOf(b, 1)); else b.flat(b.h, paint, 1, topOf(b, 7));
    if (b.w < 10) return;
    b.box(0, b.D + 1.5, 6, 0.4, 3.2, paint, BASE_H - 0.3);
    for (const s of [-1, 1]) b.box(s * 2.6, b.D + 2.8, 0.5, BASE_H - 0.3, 0.5, [0.95, 0.93, 0.88]);
    if (rnd() < 0.3) flags.push([...b.at(0, b.D + 0.2, b.h - 1.5), Math.atan2(b.n[0], b.n[1])]);
  },

  [SHED](b) {
    b.h = Math.max(4.6, Math.min(9, b.lv * 3.6));
    const wall = WALLS[b.wall] ?? pick(['#cfd8dc', '#c3ccd0', '#e3e0d6', '#dfe3e0'].map(rgb));
    b.shell(6, wall, { floors: 1, bay: 6 });
    b.gable(b.h, Math.min(b.W, b.D) * 0.2, 0.3, topOf(b, pick([1, 6, 6, 4, 5])), wall, b.D > b.W);
  },

  /** Phòng trưng bày, trung tâm thương mại, cao ốc kính: mặt kính, dải bảng hiệu trên đầu. */
  [GLASS](b) {
    b.h = Math.max(6, b.h);
    const tint = WALLS[b.wall] ?? [1, 1, 1];
    b.shell(3, tint, { floors: Math.max(1, b.lv) });
    if (b.top && b.top <= TILED && b.lv > 4) b.hip(b.h, 3, 0.3, topOf(b, 1)); else b.flat(b.h, [0.86, 0.88, 0.89], 1, topOf(b, 6));
    b.box(0, b.D + 0.12, b.w * 0.96, 1.3, 0.24, b.wall === 5 ? [0.09, 0.1, 0.11] : [0.8, 0.82, 0.83], b.h - 1.2);
  },

  [TERRACE](b) {
    const white = rgb('#f4f1e8');
    b.shell(8, white, { bay: 5.2 });
    b.box(0, 0, b.w + 0.7, 0.5, b.d + 0.7, white, b.h);
    b.hip(b.h + 0.5, 1.8, -0.4, rgb('#7d8286'));
  },

  /** Đình, đền, nhà mái ngói kiểu cổ. */
  [TEMPLE](b) {
    const k = Math.min(b.W, b.D);
    b.h = 3.4;
    b.box(0, 0, b.w + 1.4, 0.5, b.d + 1.4, [0.72, 0.69, 0.63]);
    b.shell(9, rgb('#e6cf9c'), { floors: 1, sides: rgb('#dcc48e') });
    const tile = pick(['#8f4a34', '#7f4331', '#9a5038'].map(rgb));
    for (let i = -2; i <= 2; i++) b.box((i * b.w) / 5, b.D + 0.5, 0.32, b.h, 0.32, rgb('#6b2a1c'));
    b.hip(b.h, Math.max(2, k * 0.66), 1.3, tile);
  },

  /** Chung cư cao tầng: thân nhiều ban công, tầng trệt cửa hàng, khối kỹ thuật trên nóc. */
  [FLATS](b) {
    const paint = WALLS[b.wall] ?? pick([1, 1, 2, 3].map((i) => WALLS[i]));
    b.shell(4, paint);
    b.flat(b.h, paint, 1.4, topOf(b, 7));
    b.box(0, 0, b.w * 0.45, 4, b.d * 0.45, paint, b.h);
    b.box(0, 0, b.w + 1.2, 0.7, b.d + 1.2, paint, BASE_H);
  },

  /** Khách sạn, nhà văn phòng bảy tầng trở lên: ô cửa sổ đều nhau. */
  [HOTEL](b) {
    const paint = WALLS[b.wall] ?? pick([1, 2, 2, 3].map((i) => WALLS[i]));
    b.shell(11, paint, { bay: 6 });
    if (b.top && b.top <= 3) b.hip(b.h, Math.min(b.W, b.D) * 0.32, 0.5, topOf(b, 1)); else b.flat(b.h, paint, 1.2, topOf(b, 7));
    b.box(0, 0, b.w * 0.3, 3, b.d * 0.4, paint, b.h);
    b.box(0, b.D + 0.9, Math.min(12, b.w * 0.6), 0.5, 1.8, paint.map((v) => v * 0.8), BASE_H - 0.2);
  },

  /** Dãy dài nửa kính sẫm nửa tường trắng, khung xanh. */
  [STRIP](b) {
    b.shell(10, [1, 1, 1], { bay: 13 });
    b.flat(b.h, WALLS[2], 1.2, topOf(b, 6));
    b.box(0, b.D + 1, b.w, 0.5, 2, [0.2, 0.24, 0.28], BASE_H);
  },

  /** Nhà trắng kiểu tân cổ điển: trụ nổi, gờ mái chìa, tường hoa trên nóc. */
  [CLASSIC](b) {
    const white = WALLS[2];
    b.shell(8, white, { bay: 5.4 });
    b.box(0, 0, b.w + 1.6, 0.8, b.d + 1.6, white, b.h);
    b.flat(b.h + 0.8, white, 1.3, topOf(b, 6));
    b.box(0, 0, b.w + 1, 0.5, b.d + 1, white, BASE_H + FLOOR * 0.9);
    for (const q of [-1, 1]) b.box(0, q * (b.D - 0.4), Math.min(11, b.w * 0.4), 3.4, 0.8, white, b.h + 0.8); // trán nhà
  },

  /** Khách sạn có tầng áp mái vát xiên lợp ngói màu. */
  [MANSARD](b) {
    const paint = WALLS[b.wall] ?? WALLS[2];
    const color = TOPS[b.top || 8];
    const h = b.h - FLOOR;
    b.shell(11, paint, { h, floors: b.lv - 1, bay: 6 });
    b.box(0, 0, b.w + 1.2, 0.5, b.d + 1.2, paint, h);
    const t = new House(b.part, b.x, b.z, b.w, b.d, 0, 1);
    Object.assign(t, { u: b.u, n: b.n });
    const [W, D, k, e] = [b.W, b.D, 1.3, FLOOR];
    const m = b.part(topping(color));
    const side = (p, q, r, s, n, l) => m.quad(b.at(...p, h + 0.5), b.at(...q, h + 0.5), b.at(...r, h + 0.5 + e), b.at(...s, h + 0.5 + e), up(n, e, k), [0, 0, l / TILE, 1.5], color);
    side([-W, D], [W, D], [W - k, D - k], [-W + k, D - k], b.n, b.w);
    side([W, -D], [-W, -D], [-W + k, -D + k], [W - k, -D + k], b.n.map((v) => -v), b.w);
    side([W, D], [W, -D], [W - k, -D + k], [W - k, D - k], b.u, b.d);
    side([-W, -D], [-W, D], [-W + k, D - k], [-W + k, -D + k], b.u.map((v) => -v), b.d);
    b.part('plain').quad(b.at(-W + k, D - k, h + 0.5 + e), b.at(W - k, D - k, h + 0.5 + e), b.at(W - k, -D + k, h + 0.5 + e), b.at(-W + k, -D + k, h + 0.5 + e), [0, 1, 0], [0, 0, 1, 1], color);
    for (let i = 0; i < Math.floor(b.w / 6); i++) b.box(-W + 3 + i * 6, D - 0.5, 1.6, 2, 1.4, paint, h + 0.7); // cửa sổ mái
  },
};

export function buildHouses(tiles, data, mats) {
  const cells = new Map();
  const cell = (x, z) => {
    const i = Math.floor(x / CELL);
    const j = Math.floor(z / CELL);
    const k = `${i},${j}`;
    if (!cells.has(k)) cells.set(k, { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, parts: {} });
    const c = cells.get(k);
    return (name) => (c.parts[name] ??= new Mesher(c.x, c.z));
  };
  const flags = [];
  flags.doors = []; // cửa hàng có xe máy dựng trước cửa
  const H = data.houses;
  for (let i = 0; i < H.length; i += 10) {
    const [x, z, w, d] = [H[i] / 10, H[i + 1] / 10, H[i + 2] / 10, H[i + 3] / 10];
    BUILD[H[i + 7]](new House(cell(x, z), x, z, w, d, H[i + 4], H[i + 5], H[i + 8], H[i + 9]), H[i + 6] === 1, flags);
  }

  // nhà có hình phức tạp: dựng tường theo từng cạnh, viền mái dốc quanh mép
  for (const blk of data.blocks) {
    const [lv, style, wall, top] = blk;
    const p = unpack(blk, 4).map(([x, z]) => new THREE.Vector2(x, z));
    if (p.length > 3 && p[0].distanceTo(p.at(-1)) < 0.2) p.pop();
    if (p.length < 3) continue;
    if (THREE.ShapeUtils.area(p) < 0) p.reverse();
    const part = cell(p[0].x, p[0].y);
    const shed = style === SHED && lv < 4;
    const home = style === TUBE;
    const kind = shed ? 6 : { [GLASS]: 3, [FLATS]: 4, [HOTEL]: 11, [STRIP]: 10, [CLASSIC]: 8, [MANSARD]: 11, [TERRACE]: 8 }[style] ?? (home ? [0, 1, 2, 7][Math.abs(Math.round(p[0].x + p[0].y)) % 4] : 5);
    const paint = WALLS[wall] ?? (shed ? pick([rgb('#cfd8dc'), rgb('#e3e0d6')]) : kind === 3 ? [1, 1, 1] : kind === 5 ? pick(YELLOWS) : pick([WALLS[1], WALLS[2]]));
    const h = shed ? Math.max(6, lv * 3.6) : BASE_H + (lv - 1) * FLOOR;
    const front = part(`f${kind}`);
    const slope = style === MANSARD || (kind === 5 || shed || home ? top <= TILED : kind === 8 && style === TERRACE);
    const roof = shade(TOPS[top || (slope ? 1 : 7)]);
    const N = p.length;
    const dir = p.map((q, i) => p[(i + 1) % N].clone().sub(q).normalize());
    // đẩy từng đỉnh vào trong hoặc ra ngoài theo phân giác của góc
    const shift = (k) => p.map((q, i) => {
      const [a, b] = [dir[(i + N - 1) % N], dir[i]];
      const m = new THREE.Vector2(-(a.y + b.y), a.x + b.x);
      const l = m.length();
      if (l < 0.2) return q.clone();
      return q.clone().addScaledVector(m, (k * Math.min(2.2, 2 / l)) / l);
    });
    p.forEach((q, i) => {
      const r = p[(i + 1) % N];
      const l = q.distanceTo(r);
      if (l < 0.3) return;
      const bays = Math.max(1, Math.round(l / (home ? 3.8 : 5)));
      front.quad([r.x, 0, r.y], [q.x, 0, q.y], [q.x, h, q.y], [r.x, h, r.y], [dir[i].y, 0, -dir[i].x], [0, 0, bays, shed ? 1 : lv], paint);
    });
    const [lo, hi] = [shift(-0.6), shift(2.6)];
    if (slope) p.forEach((q, i) => {
      const j = (i + 1) % N;
      const l = q.distanceTo(p[j]);
      if (l > 0.3) part(topping(roof)).quad([lo[j].x, h - 0.1, lo[j].y], [lo[i].x, h - 0.1, lo[i].y], [hi[i].x, h + 1.7, hi[i].y], [hi[j].x, h + 1.7, hi[j].y], up([dir[i].y, -dir[i].x], 3.2, 1.8), [0, 0, l / TILE, 1.5], roof);
    });
    const m = part('plain');
    const k = m.n;
    const cap = slope ? hi : p;
    for (const q of cap) { flat(m, q.x, q.y, 3, roof); m.pos[m.pos.length - 2] = slope ? h + 1.7 : h; }
    for (const [a, c, e] of THREE.ShapeUtils.triangulateShape(cap, [])) m.idx.push(k + a, k + e, k + c);
  }

  for (const c of cells.values()) {
    const g = new THREE.Group();
    for (const [name, m] of Object.entries(c.parts)) {
      const mesh = new THREE.Mesh(m.geometry(), mats[name]);
      mesh.position.set(c.x, 0, c.z);
      mesh.castShadow = mesh.receiveShadow = true;
      g.add(mesh);
    }
    tiles.push({ x: c.x, z: c.z, r: CELL * 0.75, g });
  }
  return flags;
}

/** kind: 'tile' là ngói ống, 'tin' là tôn sóng. */
export function roofMaterial(kind) {
  const map = photo[kind].clone();
  map.repeat.setScalar(kind === 'tile' ? 0.5 : 1);
  return new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map });
}

/** Biển quảng cáo trên mặt nhà ven đường, trả về các vật liệu để đêm bật sáng. Chưa có ảnh nào thì nhà để trơn, không đề tên quán. */
export function buildBoards(tiles, data, ads) {
  const mats = ads.map(({ img }) => {
    const map = canvas(1024, 256, (x, w, h) => cover(x, img, 0, 0, w, h));
    return new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0 });
  });
  if (mats.length) data.boards.forEach(([x, z, deg, wide, lv], i) => {
    const a = (deg * Math.PI) / 180;
    const [u, n] = [[Math.cos(a), Math.sin(a)], [-Math.sin(a), Math.cos(a)]];
    const w = Math.min(Math.max(3, wide / 10 - 0.6), 9);
    const h = w / 4;
    const y = lv > 2 ? BASE_H + FLOOR - h / 2 : lv > 1 ? BASE_H + 0.05 : 2.9;
    const m = new Mesher(x / 10, z / 10);
    const at = (p, t) => [x / 10 + u[0] * p, t, z / 10 + u[1] * p];
    m.quad(at(-w / 2, y), at(w / 2, y), at(w / 2, y + h), at(-w / 2, y + h), [n[0], 0, n[1]]);
    const mesh = new THREE.Mesh(m.geometry(), mats[i % mats.length]);
    mesh.position.set(m.ox, 0, m.oz);
    mesh.userData.ad = ads[i % mats.length];
    tiles.push({ x: m.ox, z: m.oz, r: 8, g: mesh, far: 240 });
  });
  return mats;
}
