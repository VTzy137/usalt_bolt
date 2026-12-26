// Đồ bán thật có trong game. Muốn gắn link bán hàng thì dán địa chỉ https vào `link`:
// để trống thì không hiện gì, có link thì phòng thay đồ hiện nút "Xem ..." ngay dưới món đó.
// Khóa trùng với mã trong CHOICES.shoes, CHOICES.watch (src/me.js); riêng `gel` là gel mang ở đai.

export const PRODUCTS = {
  strides3: { name: 'Goya Strides 3', link: '' },
  goyaplus: { name: 'Goya Plus', link: '' },
  fit4: { name: 'Huawei Watch Fit 4', link: '' },
  gel: { name: 'gel năng lượng', link: '' },
};

/** Link của một món, chỉ nhận https. */
export function linkOf(key) {
  const link = PRODUCTS[key]?.link?.trim() ?? '';
  return link.startsWith('https://') ? link : '';
}
