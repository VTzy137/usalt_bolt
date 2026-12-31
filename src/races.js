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
// field: số người trong đoàn; gelEvery: bao nhiêu km có một bàn gel; sip: thể lực mỗi cốc nước hồi lại
const city = {
  city: true, cruise: 5, sprint: 6.4, tired: 3.6, split: 1, troubles: 0,
  gelEvery: Infinity, sip: 14, fuel: 0.89, gel: 15, cots: [],
};

const bacNinh = (id, km, startHour, start, close, limit, stations, medical, rest = {}) =>
  long(`Bắc Ninh Legacy ${id === 'fm' ? 42 : Math.floor(km)} km`, km, 1, {
    ...city, map: 'bacninh', routeId: id, startHour, start, close, limit,
    stations, services: medical.map((km) => [km * 1000, 'Y tế']), ...rest,
  });

RACES.bn5walk = bacNinh('5k', 5, 8, '08:00', '09:30', '1 giờ 30 phút',
  [0, 1.3, 3.7, 5], [0, 5], { solo: true, split: 0, field: 170 });
RACES.bn10walk = bacNinh('10k', 10, 6.5, '06:30', '08:30', '2 giờ',
  [0, 1.3, 3, 4, 6, 7, 8.7, 10], [0, 3, 7, 10], { solo: true, split: 0, field: 210 });
RACES.bnhm = bacNinh('hm', 21.0975, 4.5, '04:30', '08:00', '3 giờ 30 phút',
  [0, 1.3, 3, 4, 5.5, 6.8, 8, 9.8, 11.2, 13.1, 14.3, 15.6, 17.1, 18.1, 19.7, 21.0975],
  [0, 3, 5.5, 8, 13.1, 15.6, 18.1, 21.0975], { field: 650 });
RACES.bnhmwalk = { ...RACES.bnhm, solo: true, split: 0, field: 260 };
RACES.bnwalk = bacNinh('fm', 42.195, 3, '03:00', '09:30', '6 giờ 30 phút',
  [0, 0.7, 2, 3.5, 5, 6, 7.5, 9, 10.5, 11.7, 13.3, 14.5, 16.1, 18, 19.3, 21.5, 22.9, 24.8, 27.2, 28.5, 29.9, 31.4, 32.8, 34.2, 35.7, 37, 38.5, 39.6, 41.1, 42.195],
  [0, 0.7, 3.5, 7.5, 10.5, 13.3, 16.1, 19.3, 21.5, 24.8, 27.2, 29.9, 34.2, 37, 39.6, 42.195], {
    solo: true, followPlan: true, sprint: 8, split: 0, field: 700, fuel: 0.58,
    cots: [[24.9, '06:45'], [25.9, '07:00'], [36.4, '08:35']],
  });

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
