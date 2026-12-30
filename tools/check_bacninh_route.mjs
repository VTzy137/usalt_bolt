import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HALF_W, MID, Road, unpack } from '../src/road.js';
import { guideAt, locateLandmarks } from '../src/navigation.js';
import { RACES } from '../src/races.js';

const data = JSON.parse(readFileSync(new URL('../public/bacninh.json', import.meta.url)));
const road = new Road(data.route, data.length);

// Đối chiếu các địa danh đã định vị trên cung mô phỏng, theo cửa sổ km và khoảng cách nhìn ngang.
const references = [
  ['Hồ Đôi', 0, 0.2, 120], ['Tượng đài Lý Thái Tổ', 1.8, 2.1, 55],
  ['Trung tâm Văn hóa Kinh Bắc', 27, 27.3, 180], ['Ngã 6', 6.1, 6.4, 75],
  ['Hồ Văn Miếu', 9.2, 9.5, 180], ['Lầu Sao Khuê', 11.6, 11.9, 55],
  ['Điểm quay đầu Nguyễn Văn Cừ', 15.3, 15.7, 25], ['Đền thờ Đức Vua Bà', 31.2, 31.7, 65],
  ['Nhà hát Dân ca Quan họ', 31.9, 32.3, 215], ['Đền Cùng - Giếng Ngọc', 32, 32.35, 55],
];
const { stops, passes } = locateLandmarks(road, data.marks);
for (const [name, from, to, viewDistance] of references) {
  assert.ok(passes.some((p) => p.name === name && p.s >= from * 1000 && p.s <= to * 1000 && p.dist < viewDistance), name);
}
assert.equal(new Set(passes.map((p) => p.name)).size, stops.length);
console.log(`Đợt 1: ${references.length} địa danh chính, ${stops.length} địa danh và ${passes.length} lượt đi ngang.`);

// Cột km thật phải trả về đúng tọa độ trên cung xem đường.
const kilometrePosts = Array.from({ length: Math.floor(road.length / 1000) }, (_, i) => (i + 1) * 1000);
for (const s of kilometrePosts) {
  assert.equal(road.progressAt(s), s);
  assert.deepEqual(road.place(s, MID), road.at(s, MID));
}
for (const [km, close] of RACES.bnwalk.cots) {
  const p = road.progressAt(km * 1000);
  assert.notEqual(p, null);
  const marker = { ...road.at(p + 0.5, MID), p, kind: 'cut', name: 'Chốt cắt giờ', close };
  const a = road.at(p - 30, MID);
  const b = road.at(p + 30, MID);
  assert.ok(guideAt([marker], { ...a, head: a.yaw, progress: p - 30, back: false })?.detail.endsWith(close));
  assert.ok(guideAt([marker], { ...b, head: b.yaw + Math.PI, progress: p + 30, back: true })?.detail.endsWith(close));
}
assert.equal(RACES.bnwalk.followPlan, true);
assert.deepEqual(Object.values(RACES).filter((r) => r.km === 42.195), [RACES.bnwalk]);
console.log(`Đợt 2: ${kilometrePosts.length} cột km, ${RACES.bnwalk.stations.length} trạm và ${RACES.bnwalk.cots.length} chốt.`);

// Kiểm tra mọi mét theo hai mép và tim đường.
const packed = unpack(data.route);
assert.equal(packed.length, Math.ceil(road.length / 3) + 1);
let longestStep = 0;
for (let s = 0; s <= road.length; s++) {
  const a = road.at(s);
  assert.ok([a.x, a.z, a.yaw, road.bend(s)].every(Number.isFinite), `Tọa độ ở mét ${s}`);
  for (const side of [-4.8, 4.8]) assert.ok(Math.abs(Math.hypot(road.at(s, MID + side).x - a.x, road.at(s, MID + side).z - a.z) - 4.8) < 1e-6);
  if (s) longestStep = Math.max(longestStep, Math.hypot(road.x[s] - road.x[s - 1], road.z[s] - road.z[s - 1]));
}
assert.ok(longestStep < 1.5, `Bước lưới dài ${longestStep} m`);
console.log(`Đợt 3: quét từng mét trên ${road.length} m. Bước lưới lớn nhất ${longestStep.toFixed(2)} m.`);

const half = JSON.parse(readFileSync(new URL('../public/bacninh/hm.json', import.meta.url)));
const halfRoad = new Road(half.route, half.length);
const [turn, kind] = half.features[0];
assert.equal(half.distance, RACES.bnhm.distance);
assert.equal(kind, 'turn');
assert.ok(turn > 10000 && turn < 10900);
assert.equal(half.streets.findLast(([s]) => s <= turn)[1], 'Huyền Quang');
assert.ok(Math.abs(halfRoad.yaw[turn + 12] - halfRoad.yaw[turn - 12]) > 2.7);
const junction = { x: -75.97, z: 836.64 };
const nearJunction = ({ x, z }) => Math.hypot(x - junction.x, z - junction.z);
const crossings = data.crosswalks.map(row => unpack(row)).filter(line =>
  line.every(([x, z]) => nearJunction({ x, z }) < 37));
assert.equal(crossings.length, 4, 'Bốn vạch qua đường quanh nút Huyền Quang');
for (const [[x, z], [a, b]] of crossings) {
  const width = Math.hypot(x - a, z - b);
  assert.ok(width > 30 && width < 50, 'Vạch sang đường phủ bề rộng đường ở nút giao');
}
assert.ok(nearJunction(halfRoad.at(turn)) < 15, 'Quay trong lòng nút giao');
assert.ok(data.zebra.every(s => nearJunction(road.at(s)) > 17), 'Dùng vạch qua đường đã đối chiếu tại nút giao');
let openFenceSamples = 0;
for (const [side, mask] of data.fence.entries()) {
  const lane = MID + (side ? -1 : 1) * (HALF_W + 0.35);
  for (let i = 0; i < mask.length; i++) {
    if (nearJunction(road.at(i * 2, lane)) >= 35) continue;
    assert.equal(mask[i], '0', 'Chừa nút giao cho runner quay đầu');
    openFenceSamples++;
  }
}
assert.ok(openFenceSamples > 40, 'Khoảng hở rào phải bao trọn nút giao');
const gate = road.at(0);
const nearGate = ({ x, z }) => Math.hypot(x - gate.x, z - gate.z);
const gateCrossings = data.crosswalks.map(row => unpack(row)).filter(line =>
  line.every(([x, z]) => nearGate({ x, z }) < 36));
assert.equal(gateCrossings.length, 4, 'Bốn vạch qua đường tại nút Hồ Đôi');
for (const [[x, z], [a, b]] of gateCrossings) {
  const width = Math.hypot(x - a, z - b);
  assert.ok(width > 15 && width < 19, 'Vạch tại Hồ Đôi bám bề rộng hai làn');
}
let gateOpeningSamples = 0;
for (const [side, mask] of data.fence.entries()) {
  const lane = MID + (side ? -1 : 1) * (HALF_W + 0.35);
  for (let i = 0; i < mask.length; i++) {
    if (nearGate(road.at(i * 2, lane)) >= 9) continue;
    assert.equal(mask[i], '0', 'Khoảng hở rào tại vạch Hồ Đôi');
    gateOpeningSamples++;
  }
}
assert.ok(gateOpeningSamples >= 12, 'Khoảng mở ở cả hai lượt qua cổng');
const leVanThinh = { x: 1026.2, z: 77.4 };
const nearLeVanThinh = ({ x, z }) => Math.hypot(x - leVanThinh.x, z - leVanThinh.z);
assert.equal(data.crosswalks.map(row => unpack(row)).filter(line =>
  line.every(([x, z]) => nearLeVanThinh({ x, z }) < 20)).length, 4, 'Bốn vạch ở nút Lê Văn Thịnh');
assert.ok(data.zebra.every(s => nearLeVanThinh(road.at(s)) > 17), 'Bỏ vạch tự sinh ở nút đã đối chiếu');
for (const [side, mask] of data.fence.entries()) {
  const lane = MID + (side ? -1 : 1) * (HALF_W + 0.35);
  for (const s of [270, 41924]) {
    assert.ok(nearLeVanThinh(road.at(s, lane)) < 15, 'Hai lượt chạy đi qua nút Lê Văn Thịnh');
    assert.equal(mask[s / 2], '0', 'Chừa rào ở nút Lê Văn Thịnh');
  }
}
const lyThaiTongBranches = [
  { x: 957.35, z: 171.88, radius: 5.5, name: 'Trương Hán Siêu', out: 387, back: 41807 },
  { x: 887.43, z: 258.23, radius: 6.5, name: 'Cao Lỗ Vương', out: 498, back: 41696 },
];
for (const { x, z, radius, name, out, back } of lyThaiTongBranches) {
  const distance = p => Math.hypot(x - p.x, z - p.z);
  assert.ok(data.zebra.every(s => distance(road.at(s)) > 18), `Bỏ vạch tự sinh ở miệng ${name}`);
  const fenceOffset = HALF_W + 0.35;
  for (const [s, branchSide] of [[out, -1], [back, 1]]) {
    assert.ok(distance(road.at(s, MID + branchSide * fenceOffset)) < 1, `${name} đổi bên khi chạy về`);
    const mask = data.fence[branchSide < 0 ? 1 : 0];
    for (let k = Math.floor((s - 10) / 2) * 2; k <= s + 10; k += 2) {
      if (distance(road.at(k, MID + branchSide * fenceOffset)) < radius) {
        assert.equal(mask[k / 2], '0', `Chừa miệng phố ${name}`);
      }
    }
  }
  assert.equal(data.fence[0][Math.round(out / 2)], '1', `Giữ rào ở phía đối diện ${name}`);
}
const ngaSau = [
  { x: 586.4, z: 457.5, passes: [6211, 24700] },
  { x: 548.35, z: 498.05, passes: [6298, 24630] },
];
for (const { x, z, passes: crossingPasses } of ngaSau) {
  const distance = p => Math.hypot(p.x - x, p.z - z);
  const line = data.crosswalks.map(row => unpack(row)).find(points =>
    distance({ x: (points[0][0] + points[1][0]) / 2, z: (points[0][1] + points[1][1]) / 2 }) < 0.2);
  assert.ok(line, 'Vạch tại đúng miệng Trần Hưng Đạo hoặc Nguyễn Đăng Đạo');
  const width = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]);
  assert.ok(width > 27 && width < 29, 'Vạch phủ ngang mặt đường Ngã 6');
  assert.ok(data.zebra.every(s => distance(road.at(s)) > 26.8), 'Bỏ vạch tự sinh trong góc rẽ');
  for (const s of crossingPasses) {
    const even = Math.round(s / 2) * 2;
    assert.ok(distance(road.at(even)) < 8);
    assert.ok(data.fence.every(mask => mask[even / 2] === '0'), 'Chừa rào qua vạch ở hai chiều');
  }
}
for (const { x, z, s } of [{ x: 666.15, z: 835.60, s: 6656 }, { x: 689.65, z: 917.80, s: 6742 }]) {
  const distance = p => Math.hypot(p.x - x, p.z - z);
  const right = road.at(s, MID + HALF_W + 0.35);
  assert.ok(distance(right) < 4, 'Miệng ngõ ở bên phải khi tới Đại Phúc');
  assert.equal(data.fence[0][s / 2], '0', 'Chừa rào ở miệng ngõ');
  assert.ok(data.zebra.every(at => distance(road.at(at)) > 18), 'Không đặt vạch tự sinh ở miệng ngõ');
}
const college = locateLandmarks(halfRoad, data.marks).passes.filter(p => p.name === 'Trường Cao đẳng Sư phạm Bắc Ninh');
assert.equal(college.length, 2);
for (const [i, pass] of college.entries()) {
  const runner = halfRoad.at(pass.s);
  const guide = guideAt([{ ...pass, p: pass.s, kind: 'place' }],
    { ...runner, progress: pass.s, head: runner.yaw, back: false });
  assert.ok(Math.abs(pass.s - [6743, 14294][i]) < 6 && pass.dist < 65);
  assert.match(guide.detail, i ? /^Bên phải/ : /^Bên trái/);
}
for (const { x, z, radius, visits } of [
  { x: 815.28, z: 1271.51, radius: 22.4, visits: [7116, 23810] },
  { x: 884.01, z: 1487.03, radius: 18.2, visits: [7344, 23584] },
]) {
  const distance = p => Math.hypot(p.x - x, p.z - z);
  const lines = data.crosswalks.map(row => unpack(row)).filter(line =>
    line.every(([a, b]) => distance({ x: a, z: b }) < radius));
  assert.equal(lines.length, 4, 'Bốn lối sang đường ở nút Nguyễn Đăng Đạo');
  assert.ok(data.zebra.every(s => distance(road.at(s)) > 18));
  for (const s of visits) {
    assert.ok(distance(road.at(s)) < 7);
    assert.ok(data.fence.every(mask => mask[s / 2] === '0'), 'Mở rào tại nút ở cả hai lượt');
  }
}
for (const { x, z, s } of [{ x: 931.9, z: 1677.2, s: 7538 }, { x: 942.2, z: 1661.4, s: 23400 }]) {
  const right = road.at(s, MID + HALF_W + 0.35);
  assert.ok(Math.hypot(right.x - x, right.z - z) < 7, 'Mỗi miệng Đại Tráng ở một phía');
  assert.equal(data.fence[0][s / 2], '0', 'Chừa từng miệng Đại Tráng theo chiều chạy');
}
const lakeApproachCrossing = data.crosswalks.map(row => unpack(row)).filter(line =>
  line.every(([x, z]) => Math.hypot(x - 987.2, z - 1819.2) < 12));
assert.equal(lakeApproachCrossing.length, 1, 'Một lối sang đường trước lối vào Hồ Văn Miếu');
const [lakeWest, lakeEast] = lakeApproachCrossing[0];
assert.ok(Math.hypot(lakeEast[0] - lakeWest[0], lakeEast[1] - lakeWest[1]) > 16);
assert.ok(data.zebra.every(s => {
  const { x, z } = road.at(s);
  return Math.hypot(x - 987.2, z - 1819.2) > 17.8;
}), 'Dùng vị trí vạch nguồn ở lối vào hồ');
for (const [outbound, inbound] of [[7750, 23164], [7872, 23044], [7924, 22992], [7982, 22934], [8024, 22892]]) {
  assert.equal(data.fence[0][outbound / 2], '0', 'Mở rào bên phải ở nhánh ven hồ chiều đi');
  assert.equal(data.fence[1][inbound / 2], '0', 'Mở cùng nhánh bên trái ở chiều về');
  assert.equal(data.fence[0][inbound / 2], '1', 'Giữ rào phía dải cây ngăn cao tốc');
  assert.ok(data.zebra.every(s => Math.hypot(road.x[s] - road.x[outbound], road.z[s] - road.z[outbound]) > 10),
    'Bỏ vạch tự sinh tại miệng nhánh chưa có vạch đối chiếu');
}
assert.ok(data.land.some(row => row[0] === 2 && unpack(row, 1).every(([x, z]) =>
  x > 845 && x < 930 && z > 1835 && z < 1880)), 'Giữ thửa vườn phía tây Mạc Đĩnh Chi');
const yards = [[947, 148], [866, 244], [857, 222]];
for (const [x, z] of yards) {
  assert.ok(data.land.some(row => row[0] === 5 && unpack(row, 1).every(([a, b]) =>
    Math.hypot(x - a, z - b) < 14)), 'Có sân lát trong khu cơ quan Lý Thái Tông');
}
assert.deepEqual(half.stations, [0, 1.3, 3, 4, 5.5, 6.8, 8, 9.8, 11.2, 13.1, 14.3, 15.6, 17.1, 18.1, 19.7, 21.0975]);
assert.deepEqual(half.services, [0, 3000, 5500, 8000, 13100, 15600, 18100, 21097.5].map(s => [s, 'Y tế']));
for (const event of [RACES.bnhm, RACES.bnhmwalk]) {
  assert.equal(event.startHour, 4.5);
  assert.equal(event.start, '04:30');
  assert.equal(event.close, '08:00');
}
assert.ok(!half.streets.some(([, name]) => ['Nguyễn Văn Cừ', 'Lạc Long Quân', 'Vua Bà'].includes(name)));
for (const s of [7823, 8000, 12926, 13203]) {
  assert.equal(half.streets.findLast(([at]) => at <= s)?.[1], 'Ven hồ Văn Miếu');
}
assert.ok(Math.hypot(halfRoad.x[0] - road.x[0], halfRoad.z[0] - road.z[0]) < 0.1);
assert.ok(Math.abs(halfRoad.yaw[0] - road.yaw[0]) < 0.02);
assert.ok(Math.hypot(halfRoad.x[half.length] - road.x[road.length], halfRoad.z[half.length] - road.z[road.length]) < 0.1);
let halfStep = 0;
for (let s = 1; s <= halfRoad.length; s++) {
  halfStep = Math.max(halfStep, Math.hypot(halfRoad.x[s] - halfRoad.x[s - 1], halfRoad.z[s] - halfRoad.z[s - 1]));
}
assert.ok(halfStep < 1.3);
const visits = locateLandmarks(halfRoad, data.marks).passes;
const statuePasses = visits.filter((p) => p.id === 'statue');
assert.equal(statuePasses.length, 4);
const statueWindows = [[1300, 1400], [1900, 2050], [19050, 19150], [19650, 19800]];
for (const [i, pass] of statuePasses.entries()) {
  const [from, to] = statueWindows[i];
  assert.ok(pass.s >= from && pass.s <= to && pass.dist < 32, `Tượng đài · lượt ${i + 1}`);
  const { x, z, yaw } = halfRoad.at(pass.s);
  assert.ok((pass.x - x) * Math.cos(yaw) - (pass.z - z) * Math.sin(yaw) > 0, `Tượng đài bên trái · lượt ${i + 1}`);
}
const lakePasses = visits.filter((p) => p.id === 'lake');
const lakeWindows = [[8250, 8550, -1], [9250, 9550, -1], [11450, 11750, 1], [12500, 12800, 1]];
assert.equal(lakePasses.length, lakeWindows.length);
for (const [i, pass] of lakePasses.entries()) {
  const [from, to, side] = lakeWindows[i];
  assert.ok(pass.s >= from && pass.s <= to, `Hồ Văn Miếu · lượt ${i + 1}`);
  const { x, z, yaw } = halfRoad.at(pass.s);
  assert.ok(side * ((pass.x - x) * Math.cos(yaw) - (pass.z - z) * Math.sin(yaw)) > 0, 'Đúng bên hồ theo chiều chạy');
}
const lakeShore = data.walkways.map(row => unpack(row, 1)).find(line =>
  line[0][0] > 200 && line[0][1] > 2000 && line.at(-1)[0] > 600 && line.length > 10);
assert.ok(lakeShore, 'Lối dạo sát mép nam Hồ Văn Miếu');
const [eastPathX, eastPathZ] = lakeShore.at(-1);
assert.ok(Math.hypot(eastPathX - 654.4, eastPathZ - 1868.7) < 0.3,
  'Lối dạo bờ nam nối lề bờ đông tại nút OSM');
const westLakePath = data.walkways.map(row => unpack(row, 1)).find(line =>
  line[0][0] > 236 && line[0][0] < 240 && line[0][1] > 2030 && line[0][1] < 2033);
assert.ok(westLakePath && Math.hypot(westLakePath.at(-1)[0] - 246.7, westLakePath.at(-1)[1] - 2078.3) < 0.3,
  'Lối qua chòi phía tây nối hè ở góc hồ');
assert.equal(data.fence[0][22430 / 2], '0', 'Chừa miệng nhánh đường gom phía nam');
assert.equal(data.fence[0][8486 / 2], '1', 'Giữ rào phía công viên đối diện nhánh đường gom');
const westParkWalk = data.walkways.map(row => unpack(row, 1)).find(line =>
  Math.hypot(line[0][0] - 10.2, line[0][1] - 1957.7) < 0.3);
assert.ok(westParkWalk && Math.hypot(westParkWalk.at(-1)[0] - 228.6, westParkWalk.at(-1)[1] - 2035.4) < 0.3,
  'Lối dạo phía tây bám hai đầu tim OSM');
for (const [s, side] of [[8710, 1], [12315, -1]]) {
  const { x, z, yaw } = halfRoad.at(s);
  assert.ok(westParkWalk.some(([a, b]) => Math.hypot(a - x, b - z) < 16 &&
    side * (-(a - x) * Math.cos(yaw) + (b - z) * Math.sin(yaw)) > 8), 'Lối dạo nằm về phía hồ ở cả hai chiều');
}
for (const [s, side] of [[8400, -1], [12650, 1]]) {
  const { x, z, yaw } = halfRoad.at(s);
  assert.ok(lakeShore.some(([a, b]) => Math.hypot(a - x, b - z) < 30 &&
    side * ((a - x) * Math.cos(yaw) - (b - z) * Math.sin(yaw)) > 10), 'Lối dạo tách khỏi đường chạy, về phía hồ');
}
const shelters = data.marks.filter(([id, name]) => id === 'lakeShelter' && !name);
assert.equal(shelters.length, 3);
assert.ok(shelters.some(([, , x, z]) => Math.hypot(x + 19.5, z - 1867.7) < 0.2),
  'Chòi mái đỏ ở bờ Nguyễn Trãi');
for (let i = 0; i < data.houses.length; i += 10) {
  assert.ok(Math.hypot(data.houses[i] / 10 + 19.5, data.houses[i + 1] / 10 - 1867.7) > 9,
    'Mặt bằng nhà cũ không che mô hình chòi');
}
const lakeRails = data.walls.filter(([kind]) => kind === 7);
assert.equal(lakeRails.length, 1, 'Lan can mép sân tròn Hồ Văn Miếu');
const arc = unpack(lakeRails[0], 1);
const arcLength = arc.slice(1).reduce((length, [x, z], i) =>
  length + Math.hypot(x - arc[i][0], z - arc[i][1]), 0);
assert.ok(arcLength > 64 && arcLength < 67, 'Lan can chỉ chạy ở cung tròn đã đối chiếu');
assert.ok(arc.every(([x, z]) => x > 450 && x < 498 && z > 1770 && z < 1805), 'Lan can ở mép nước cạnh Nguyễn Quyền');
const northWalk = data.walkways.map(row => unpack(row, 1)).find(line =>
  line[0][0] < 110 && line.at(-1)[0] > 420 && line.every(([, z]) => z > 1700 && z < 1820));
assert.ok(northWalk, 'Lối dạo đi qua bãi cỏ phía Nguyễn Quyền tới sân tròn');
const westNorthLink = data.walkways.map(row => unpack(row, 1)).find(line =>
  line.length > 9 && Math.hypot(line[0][0] - 10.2, line[0][1] - 1957.7) < 0.2 &&
  Math.hypot(line.at(-1)[0] - 107.2, line.at(-1)[1] - 1816.2) < 0.2);
assert.ok(westNorthLink, 'Lối dạo nối liền bờ tây tới Nguyễn Quyền');
assert.deepEqual(westNorthLink[0], westParkWalk[0]);
assert.deepEqual(westNorthLink.at(-1), northWalk[0]);
const lakeSpur = data.walkways.map(row => unpack(row, 1)).find(line =>
  Math.hypot(line[0][0] - 169.9, line[0][1] - 1771.8) < 0.2);
assert.ok(lakeSpur, 'Lối dạo bắt đầu từ hè Nguyễn Quyền');
assert.ok(Math.hypot(lakeSpur.at(-1)[0] - 198.2, lakeSpur.at(-1)[1] - 1845.4) < 0.2,
  'Lối dạo kết thúc sát mép hồ');
const junctionX = 184.5;
const junctionZ = 1804;
const [[startX, startZ], [endX, endZ]] = lakeSpur;
const dx = endX - startX;
const dz = endZ - startZ;
assert.ok(northWalk.some(([x, z]) => Math.hypot(x - junctionX, z - junctionZ) < 0.2));
assert.ok(Math.abs(dx * (junctionZ - startZ) - dz * (junctionX - startX)) / Math.hypot(dx, dz) < 0.8,
  'Lối dạo cắt đúng chỗ nối với trục dọc bờ bắc');
for (const [outbound, inbound, parkSide] of [
  [9124, 21764, false], [9164, 21724, true], [9202, 21686, false],
  [9294, 21594, false], [9316, 21572, false],
]) {
  const outerMask = data.fence[parkSide ? 0 : 1];
  const returnMask = data.fence[parkSide ? 1 : 0];
  assert.equal(outerMask[outbound / 2], '0', 'Chừa miệng lối ở lượt đi Nguyễn Quyền');
  assert.equal(returnMask[inbound / 2], '0', 'Chừa miệng lối ở lượt về Nguyễn Quyền');
  assert.equal(data.fence[0][(parkSide ? inbound : outbound) / 2], '1', 'Rào phía đối diện vẫn theo mép đường');
}
assert.ok(data.land.some(([kind, ...ring]) => kind === 5 && unpack(ring).length > 5 &&
  unpack(ring).every(([x, z]) => Math.hypot(x + 19.5, z - 1867.7) < 12)),
  'Sân lát tách khỏi đường chạy tại chòi Nguyễn Trãi');
console.log(`Bắc Ninh 21 km: quay đầu Huyền Quang ở km ${(turn / 1000).toFixed(2)}, ${half.stations.length} mốc tiếp sức, bốn lượt qua Tượng đài và Hồ Văn Miếu.`);
