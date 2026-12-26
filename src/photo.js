import * as THREE from 'three';

// Ảnh chụp thật (CC0) cho những thứ lặp lại dọc phố: mặt đường, vỉa hè, cỏ, ngói, tường, tán lá, vỏ cây, rào.
// Ghép sẵn bằng tools/build_photo.py. Ảnh lát đã chia cho màu trung bình, nhân với màu ở đỉnh lưới mới ra màu thật.

const LIST = ['road', 'walk', 'pave', 'grass', 'soil', 'tile', 'tin', 'wall', 'beton', 'tree', 'palm', 'fence'];
const WHOLE = new Set(['tree', 'palm']); // tấm ghép nhiều hình, không lát

/** Có sau khi loadPhotos() xong. */
export const photo = {};
let wait = null;

export function loadPhotos() {
  const loader = new THREE.TextureLoader();
  wait ??= Promise.all(LIST.map(async (name) => {
    const t = await loader.loadAsync(`${import.meta.env.BASE_URL}photo/${name}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (!WHOLE.has(name)) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    photo[name] = t;
  })).catch((e) => { wait = null; throw e; }); // rớt mạng thì lần sau thử lại
  return wait;
}

/** Đưa uv 0..1 của một hình vào ô [u0, v0, u1, v1] trên tấm ghép. */
export function fit(g, [u0, v0, u1, v1]) {
  const { uv } = g.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}

/** Ô thứ [cột, hàng tính từ trên] trong tấm lá 4 x 2; bốn ô trên là cụm lá nhỏ, hai ô đầu hàng dưới là lá to, kế đó là lá kín. */
export const leafCell = (i, j) => [i / 4, 1 - (j + 1) / 2, (i + 1) / 4, 1 - j / 2];
export const DENSE = [0.505, 0.01, 0.745, 0.49];
export const BARK = [0.754, 0.01, 0.871, 0.49];
export const LIME = [0.879, 0.01, 0.996, 0.49];
export const FROND = [0, 0, 0.5, 1];
export const STEM = [0.51, 0.01, 0.99, 0.99];
