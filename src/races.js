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
};

// ---------- cung Bắc Ninh Legacy Marathon ----------
const KM = 42.195;

// Dạo phố thì đặt trạm nước đúng chỗ in trên bản đồ của giải; cots: chốt cắt giờ [km, giờ đóng].
const WATER = [1, 3, 4.5, 6, 7.5, 9, 10.3, 12.3, 14.6, 16.8, 18.8, 20.8, 22.3, 23.7, 25.3, 27.5, 28.5, 30, 31.5, 33.5, 35, 36.5, 37.5, 38, 39.5, 41.5];
const COTS = [[18.5, '6:30'], [20.7, '6:55'], [26.7, '7:50'], [34, '8:45'], [37, '9:15']];

// field: số người trong đoàn; gelEvery: bao nhiêu km có một bàn gel; sip: thể lực mỗi cốc nước hồi lại
const city = {
  city: true, cruise: 5, sprint: 6.4, tired: 3.6, split: 5, troubles: 3, gelEvery: 4.5, sip: 14, fuel: 0.58, gel: 15, cots: COTS,
};
RACES.bnwalk = long('Bắc Ninh Legacy 42 km', KM, 1, {
  ...city, solo: true, followPlan: true, sprint: 8, split: 0, troubles: 0, stations: WATER, gelEvery: 99, field: 700,
});

const bacNinhHalf = long('Bắc Ninh Legacy 21 km', 21.0975, 1, {
  ...city, map: 'bacninh', routeId: 'hm', startHour: 4.5, start: '04:30', close: '08:00',
  limit: '3 giờ 30 phút', split: 1, cots: [], stations: [], troubles: 0, field: 650, fuel: 0.89, gelEvery: Infinity,
});
RACES.bnhm = bacNinhHalf;
RACES.bnhmwalk = { ...bacNinhHalf, solo: true, split: 0, field: 260 };

// Cùng một bản đồ, mỗi cự ly nạp tim đường và các trạm của riêng nó.
for (const [id, distance, startHour, start, close, limit, cots, colors] of [
  ['5k', 5, 6.25, '06:15', '07:35', '1 giờ 20 phút', [], ['#086342', '#fbc24a']],
  ['15k', 15, 5, '05:00', '07:30', '2 giờ 30 phút', [[11, '06:50']], ['#07558c', '#ffffff']],
  ['hm', 21.0975, 3, '03:00', '06:50', '3 giờ 30 phút', [[17, '06:00']], ['#a12324', '#fbc24a']],
]) {
  const label = `Tây Hồ ${String(distance).replace('.', ',')} km`;
  const event = long(label, distance, 1, {
    ...city, map: 'hotay', routeId: id, bib: 'TÂY HỒ HALF MARATHON',
    solar: [21.056, 105.822, 102], startHour, start, close, limit, cots, colors,
    stations: [], gelEvery: Infinity, troubles: 0, split: 1, field: distance > 15 ? 600 : 420, fuel: distance < 10 ? 1.3 : 0.92,
  });
  RACES[`hotay-${id}`] = event;
  RACES[`hotay-${id}-walk`] = { ...event, solo: true, split: 0, field: 230 };
}

export const FREE = { ...short(400, 1), label: 'Chạy tự do', distance: Infinity };

/** Số km viết kiểu Việt Nam: 21.0975 -> "21,1". */
export const km = (x, digits = 1) => x.toFixed(digits).replace('.', ',');
