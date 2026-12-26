// Chỗ gắn quảng cáo trong phố. Ảnh để ở public/quang-cao/, khai trong danh-sach.json:
//   "rao": bạt trên hàng rào ở khu xuất phát, đích và sau mỗi cột km; ảnh ngang tỉ lệ 5:1 (1640 x 328)
//   "nha": biển trên mặt nhà ven đường; ảnh ngang tỉ lệ 4:1 (1024 x 256)
// Mỗi món là tên file ảnh, hoặc { "anh": "a.png", "ten": "Quán A", "link": "https://..." } để bấm được.
// Có nhiều món thì lần lượt mỗi chỗ một món. Để trống thì rào chỉ có tên giải, nhà không có biển.

const HOME = `${import.meta.env.BASE_URL}quang-cao/`;

const tidy = (list) => (Array.isArray(list) ? list : []).map((q) => (typeof q === 'string' ? { anh: q } : q)).filter((q) => typeof q?.anh === 'string' && q.anh)
  .map(({ anh, ten, link }) => ({ anh, ten: typeof ten === 'string' ? ten.trim() : '', link: /^https:\/\/[\w.-]+\.\w+([/?#]\S*)?$/.test(link) ? link : '' }));

/** { rao, nha }, mỗi món là { anh, ten, link }. Thiếu file hay viết sai thì coi như chưa có quảng cáo. */
export async function adList() {
  let list = {};
  try {
    const res = await fetch(`${HOME}danh-sach.json`);
    if (res.ok) list = await res.json();
  } catch (e) {
    console.warn('Không đọc được danh sách quảng cáo', e);
  }
  return { rao: tidy(list?.rao), nha: tidy(list?.nha) };
}

async function picture(ad) {
  const img = new Image();
  img.src = HOME + encodeURIComponent(ad.anh);
  try {
    await img.decode();
    return { ...ad, img };
  } catch {
    console.warn(`Không đọc được ảnh quảng cáo ${ad.anh}`);
    return null;
  }
}

/** Danh sách kèm ảnh đã tải; món nào hỏng ảnh thì bỏ qua, phố vẫn dựng bình thường. */
export async function loadAds() {
  const all = async (list) => (await Promise.all(list.map(picture))).filter(Boolean);
  const { rao, nha } = await adList();
  const [a, b] = await Promise.all([all(rao), all(nha)]);
  return { rao: a, nha: b };
}

/** Vẽ ảnh phủ kín ô, thừa thì cắt đều hai bên. */
export function cover(x, img, a, b, w, h) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const [sw, sh] = [w / k, h / k];
  x.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, a, b, w, h);
}
