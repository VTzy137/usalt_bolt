// Các nội dung thi đấu.
//
// Cự ly dài được rút gọn để chơi vừa một lượt: `scale` là số lần rút gọn. Quãng đường và đồng hồ cùng nhân với số này
// khi hiển thị, nên tốc độ và thành tích (phút/km) vẫn đúng như chạy thật. Muốn dài hay ngắn hơn thì chỉ cần đổi `scale`.

const short = (m, pace, rest) => ({
  label: `${m} m`, distance: m, scale: 1, long: false, pace,
  cruise: 7.2, sprint: 10.2, tired: 4.8, boost: 3, stations: [], troubles: 0, ...rest,
});
const long = (label, km, scale, rest) => ({ label, km, distance: (km * 1000) / scale, scale, long: true, boost: 1.7, ...rest });

export const RACES = {
  // cự ly ngắn thì ai cũng chạy nhanh hơn; straight: chạy thẳng từ đoạn nối sau khúc cua, đối thủ giữ nguyên làn
  100: short(100, 1.12, { straight: true }),
  200: short(200, 1.08),
  400: short(400, 1.025),
  800: short(800, 1.015),
  // stations: km đặt trạm tiếp sức; split: bao nhiêu km báo giờ một lần; troubles: số sự cố dọc đường;
  // fuel: năng lượng ban đầu đủ cho bao nhiêu phần quãng đường nếu chạy đều; gel: mỗi gói gel hồi bao nhiêu
  '10k': long('10 km', 10, 5, { cruise: 5.4, sprint: 7, tired: 3.9, stations: [2.5, 5, 7.5], split: 1, troubles: 1, fuel: 0.95, gel: 30 }),
  hm: long('Bán marathon', 21.0975, 8, { cruise: 5.2, sprint: 6.7, tired: 3.8, stations: [5, 10, 15, 20], split: 5, troubles: 2, fuel: 0.8, gel: 28 }),
  fm: long('Marathon', 42.195, 14, { cruise: 5, sprint: 6.4, tired: 3.6, stations: [5, 10, 15, 20, 25, 30, 35, 40], split: 5, troubles: 3, fuel: 0.68, gel: 19 }),
};

// ---------- cung Bắc Ninh Legacy Marathon ----------
// Bản rút gọn chỉ chạy những đoạn đáng xem, đúng tỉ lệ thật, cộng lại dài bằng cự ly rút gọn; giữa hai đoạn thì chuyển cảnh.
// Mỗi đoạn: [từ mét thứ mấy trên cung đường thật, dài bao nhiêu mét, tên]. Số âm là tính ngược từ vạch đích.
const LEGS = [
  [0, 120, 'Xuất phát, đường Lý Thái Tông'],
  [1840, 230, 'Tượng đài Lý Thái Tổ'],
  [6130, 240, 'Ngã 6'],
  [9300, 225, 'Hồ Văn Miếu'],
  [11640, 215, 'Lầu Sao Khuê'],
  [15390, 190, 'Điểm quay đầu Nguyễn Văn Cừ'],
  [18130, 185, 'Đường Lê Thái Tổ'],
  [19990, 235, 'Đường Lý Thái Tổ'],
  [24610, 190, 'Ngã 6, đường Trần Hưng Đạo'],
  [27040, 170, 'Trung tâm Văn hóa Kinh Bắc'],
  [29300, 170, 'Đường Âu Cơ'],
  [31880, 255, 'Giếng Ngọc, đất Quan họ'],
  [37540, 275, 'Đường Kinh Dương Vương'],
  [40130, 155, 'Tượng đài Lý Thái Tổ'],
];
const KM = 42.195;
const BN_SCALE = 14;
const last = (KM * 1000) / BN_SCALE - LEGS.reduce((a, l) => a + l[1], 0);
LEGS.push([-last, last, 'Về đích, đường Lý Thái Tông']);
const every = (step, to) => Array.from({ length: Math.floor(to / step) }, (_, i) => (i + 1) * step);

// Dạo phố thì đặt trạm nước đúng chỗ in trên bản đồ của giải; cots: chốt cắt giờ [km, giờ đóng].
const WATER = [1, 3, 4.5, 6, 7.5, 9, 10.3, 12.3, 14.6, 16.8, 18.8, 20.8, 22.3, 23.7, 25.3, 27.5, 28.5, 30, 31.5, 33.5, 35, 36.5, 37.5, 38, 39.5, 41.5];
const COTS = [[18.5, '6:30'], [20.7, '6:55'], [26.7, '7:50'], [34, '8:45'], [37, '9:15']];

// field: số người trong đoàn; gelEvery: bao nhiêu km có một bàn gel; sip: thể lực mỗi cốc nước hồi lại
const city = {
  city: true, cruise: 5, sprint: 6.4, tired: 3.6, split: 5, troubles: 3, gelEvery: 4.5, sip: 14, fuel: 0.58, gel: 15,
};
Object.assign(RACES, {
  bn: long('Bắc Ninh Legacy 42K rút gọn', KM, BN_SCALE, { ...city, legs: LEGS, stations: every(1.5, 41), field: 400 }),
  bnfull: long('Bắc Ninh Legacy 42K', KM, 1, { ...city, stations: every(1.5, 42), field: 1200 }),
  bnwalk: { ...long('Dạo phố Bắc Ninh', KM, 1, { ...city, sprint: 8, split: 0, troubles: 0, stations: WATER, gelEvery: 99, cots: COTS, field: 700 }), solo: true },
});

export const FREE = { ...short(400, 1), label: 'Chạy tự do', distance: Infinity };

/** Số km viết kiểu Việt Nam: 21.0975 -> "21,1". */
export const km = (x, digits = 1) => x.toFixed(digits).replace('.', ',');
