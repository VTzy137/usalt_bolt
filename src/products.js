// Đồ bán thật có trong game. Muốn gắn link bán hàng thì dán địa chỉ https vào `link`:
// để trống thì không hiện gì, có link thì phòng thay đồ hiện nút "Xem ..." ngay dưới món đó.
// Khóa equipment nối sản phẩm trong bảng với món tương ứng trong phòng thay đồ.

// Nguồn link và yêu cầu sản phẩm: https://docs.google.com/spreadsheets/d/11TbCgjlqv8fiNZj0B3jNtn1Z2aUlAvoUlfzyCrkaAuU/edit
// Lấy sản phẩm từ Tong_Hop theo nhóm chạy bộ hoặc kênh Web Chạy bộ.
// Ghi sản phẩm còn thiếu và tiêu chí chọn ở Can_Them_Chay_Bo.
export const SHOP_ITEMS = [
  { link: 'https://s.shopee.vn/4qII0Jebsc', name: 'Goya Plus 2026', equipment: 'goyaplus' },
  { link: 'https://s.shopee.vn/7fcTLNL3iK', name: 'Goya Strides 3', equipment: 'strides3' },
  { link: 'https://s.shopee.vn/4fysNs5ceB', name: 'Huawei Watch Fit 4', equipment: 'fit4' },
  { link: 'https://s.shopee.vn/5Av8yuQ7Y3', name: 'Mũ lưỡi trai chạy bộ PACE BREATH', equipment: 'luoitrai' },
  { link: 'https://s.shopee.vn/115a1J0dFx', name: 'Áo singlet Coolmate AirRush Gradient', equipment: 'balo' },
  { link: 'https://s.shopee.vn/6VQWZWZdTD', name: 'Quần short Coolmate Running Essentials 5 inch', equipment: 'dui' },
  { link: 'https://s.shopee.vn/6VQWZbkXXt', name: 'Ống tay chống nắng ROCKBROS UPF50+', equipment: 'ong' },
  { link: 'https://s.shopee.vn/1gLGEfZR2K', name: 'Đai chạy bộ Zoseo', equipment: 'belt' },
  { link: 'https://s.shopee.vn/70MmaP7oID', name: 'Gel năng lượng AB 45 g', equipment: 'gel' },
  { link: 'https://s.shopee.vn/3BA41TNlkf', name: 'Tất chạy bộ PACE RUNNING T1', equipment: 'socks' },
  { link: 'https://s.shopee.vn/1LiPqAgfxE', name: 'Kính thể thao đổi màu F1', equipment: 'glasses' },
  { link: 'https://s.shopee.vn/2VuNDsDo1K', name: 'Kem chống nắng SKIN1004 SPF50+' },
  { link: 'https://s.shopee.vn/1BOzcYvGKK', name: 'Tai nghe kẹp tai GOOJODOQ' },
  { link: 'https://s.shopee.vn/2VuNCFSH5s', name: 'Huawei Watch Fit 5' },
];

export const PRODUCTS = Object.fromEntries(SHOP_ITEMS.filter((item) => item.equipment).map((item) => [item.equipment, item]));

/** Link của một món, chỉ nhận https. */
export function linkOf(key) {
  const link = PRODUCTS[key]?.link?.trim() ?? '';
  return link.startsWith('https://') ? link : '';
}
