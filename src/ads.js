// Chỗ gắn quảng cáo trong phố. Ảnh để ở public/quang-cao/, ghi tên file vào danh-sach.json:
//   "rao": bạt trên hàng rào ở khu xuất phát, đích và sau mỗi cột km; ảnh ngang tỉ lệ 5:1 (1640 x 328)
//   "nha": biển trên mặt nhà ven đường; ảnh ngang tỉ lệ 4:1 (1024 x 256)
// Có nhiều ảnh thì lần lượt mỗi chỗ một ảnh. Để trống thì rào chỉ có tên giải, nhà không có biển.

const HOME = `${import.meta.env.BASE_URL}quang-cao/`;

async function picture(name) {
  const img = new Image();
  img.src = HOME + encodeURIComponent(name);
  try {
    await img.decode();
    return img;
  } catch {
    console.warn(`Không đọc được ảnh quảng cáo ${name}`);
    return null;
  }
}

/** { rao: [ảnh], nha: [ảnh] }. Thiếu file hay hỏng ảnh thì coi như chưa có quảng cáo, phố vẫn dựng bình thường. */
export async function loadAds() {
  let list = {};
  try {
    const res = await fetch(`${HOME}danh-sach.json`);
    if (res.ok) list = await res.json();
  } catch (e) {
    console.warn('Không đọc được danh sách quảng cáo', e);
  }
  const all = async (names) => (await Promise.all((Array.isArray(names) ? names : []).map(picture))).filter(Boolean);
  const [rao, nha] = await Promise.all([all(list?.rao), all(list?.nha)]);
  return { rao, nha };
}

/** Vẽ ảnh phủ kín ô, thừa thì cắt đều hai bên. */
export function cover(x, img, a, b, w, h) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const [sw, sh] = [w / k, h / k];
  x.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, a, b, w, h);
}
