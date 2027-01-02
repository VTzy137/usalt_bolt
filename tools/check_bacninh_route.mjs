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

const junction = { x: -75.97, z: 836.64 };
const nearJunction = ({ x, z }) => Math.hypot(x - junction.x, z - junction.z);
const crossings = data.crosswalks.map(row => unpack(row)).filter(line =>
  line.every(([x, z]) => nearJunction({ x, z }) < 37));
assert.equal(crossings.length, 4, 'Bốn vạch qua đường quanh nút Huyền Quang');
for (const [[x, z], [a, b]] of crossings) {
  const width = Math.hypot(x - a, z - b);
  assert.ok(width > 30 && width < 50, 'Vạch sang đường phủ bề rộng đường ở nút giao');
}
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

function contains(polygon, { x, z }) {
  let inside = false;
  for (const [i, [ax, az]] of polygon.entries()) {
    const [bx, bz] = polygon.at(i - 1);
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

const lyThaiTo = data.carriageways.map(row => unpack(row)).find(poly => contains(poly, { x: 128, z: 707 }));
assert.ok(lyThaiTo, 'Mặt nhựa Lý Thái Tổ trước công viên');
const lyThaiToIslands = data.medians.filter(([kind, x, z]) => kind === 3 && x > 1900 && x < 3800 && z > 5200 && z < 6600)
  .map(row => unpack(row, 1));
assert.equal(lyThaiToIslands.length, 2, 'Hai đoạn dải giữa về phía Ngã 6');
assert.ok(lyThaiToIslands.every(poly => !contains(poly, { x: 335, z: 562 })),
  'Dải giữa chừa chỗ quay đầu trên Lý Thái Tổ');
const lyThaiToVisits = {
  hm: [[[10110, 10960]], [10285, 10800]],
  fm: [[[5150, 6010], [31220, 32075]], [5330, 5840, 31390, 31905]],
};
const friendshipCorner = { x: 432.1, z: 1654.6 };
const nearFriendship = ({ x, z }) => Math.hypot(x - friendshipCorner.x, z - friendshipCorner.z);
const friendshipWidths = data.crosswalks.map(row => unpack(row))
  .filter(line => line.every(([x, z]) => nearFriendship({ x, z }) < 35))
  .map(([[x, z], [a, b]]) => Math.round(Math.hypot(x - a, z - b))).sort((a, b) => a - b);
assert.deepEqual(friendshipWidths, [6, 17, 29, 37], 'Ba vạch qua nhựa và một vạch qua làn gom ở nút Nguyễn Quyền');
assert.ok(data.zebra.every(s => nearFriendship(road.at(s)) > 18), 'Bỏ hai vạch tự sinh trong nút');
for (const [side, mask] of data.fence.entries()) {
  for (const s of [9436, 9444, 9450, 21440, 21454, 21462]) {
    const p = road.at(s, MID + (side ? -1 : 1) * (HALF_W + 0.35));
    assert.ok(nearFriendship(p) < 30 && mask[s / 2] === '0', 'Chừa rào ở cả hai chiều tại nút Nguyễn Quyền');
  }
}
const friendshipPlazas = data.land.filter(([kind, ...ring]) => kind === 5 && ring.length >= 20)
  .map((row) => unpack(row, 1))
  .filter(poly => [{ x: 313, z: 1573 }, { x: 350, z: 1636 }].some(p => contains(poly, p)));
assert.equal(friendshipPlazas.length, 2, 'Hai sân lát tách nhau trong Công viên Hữu nghị');
const binhThanCorner = { x: 347, z: 1447 };
const binhThanRoad = data.carriageways.map(row => unpack(row)).find(poly => contains(poly, binhThanCorner));
assert.ok(binhThanRoad, 'Mặt nhựa nối các hướng qua nút Huyền Quang – Bình Than');
const binhThanWidths = data.crosswalks.map(row => unpack(row))
  .filter(line => line.every(([x, z]) => Math.hypot(x - binhThanCorner.x, z - binhThanCorner.z) < 52))
  .map(([[x, z], [a, b]]) => Math.round(Math.hypot(x - a, z - b))).sort((a, b) => a - b);
assert.deepEqual(binhThanWidths, [13, 19, 19, 27, 27, 36], 'Sáu vạch qua các nhánh và làn gom Bình Than');
function walkTouches(walk, x, z, reach = 0.8) {
  return walk.slice(1).some(([a, b], i) => {
    const [u, v] = walk[i];
    const dx = a - u, dz = b - v;
    const lengthSquared = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - u) * dx + (z - v) * dz) / lengthSquared));
    return Math.hypot(x - u - t * dx, z - v - t * dz) < reach;
  });
}
const binhThanWalks = data.walkways.filter(([, x, z]) =>
  [[3237, 14388], [2733, 14634], [2938, 14802]].some(([a, b]) => x === a && z === b))
  .map(row => unpack(row, 1));
assert.equal(binhThanWalks.length, 3, "Ba nhánh hè qua đảo, bệnh viện và công viên");
for (const [walk, connections] of [
  [binhThanWalks[0], [[323.7, 1438.8], [320.8, 1450.0], [316.3, 1444.8]]],
  [binhThanWalks[1], [[303.5, 1440.9]]],
  [binhThanWalks[2], [[326.7, 1467.6], [336.3, 1474.5], [399.8, 1644.8]]],
]) {
  for (const [x, z] of connections) {
    assert.ok(walkTouches(walk, x, z), "Hè Bình Than tiếp vào đầu vạch");
  }
}
const nguyenQuyenWestWalk = data.walkways.find(([width, x, z]) => width === 21 && x === 2785 && z === 17070);
assert.ok(nguyenQuyenWestWalk, "Hè tiếp tục dọc Nguyễn Quyền phía tây lối xe");
const parkCornerWalk = binhThanWalks.at(-1);
const [parkEndX, parkEndZ] = parkCornerWalk.at(-1);
const [[westStartX, westStartZ]] = unpack(nguyenQuyenWestWalk, 1);
const parkDriveOpening = Math.hypot(parkEndX - westStartX, parkEndZ - westStartZ);
assert.ok(parkDriveOpening > 9 && parkDriveOpening < 12, "Giữ miệng lối xe giữa hai đầu hè công viên");
for (const metre of [21592, 21594, 21596]) {
  assert.equal(data.fence[0][metre / 2], "0", "Rào mô phỏng chừa lối xe bên hè công viên");
}
assert.ok(walkTouches(parkCornerWalk, 402.6, 1652.3), "Hè công viên chạm đầu vạch phía tây nút Nguyễn Quyền");
const binhThanIsland = data.medians.filter(([kind]) => kind === 3).map(row => unpack(row, 1))
  .find(poly => contains(poly, { x: 321, z: 1444 }));
assert.ok(binhThanIsland, "Đảo cỏ bên trong vòng hè làn gom Bình Than");
const phamNgocThachCrossing = data.crosswalks.map(row => unpack(row)).find(([[x, z], [a, b]]) =>
  Math.hypot((x + a) / 2 - 185.5, (z + b) / 2 - 1252.1) < 0.3);
assert.ok(phamNgocThachCrossing, 'Vạch băng qua Phạm Ngọc Thạch trước khu bệnh viện');
const phamNgocThachWalks = data.walkways.filter(([width, x, z]) => width === 21 &&
  ((x === 1951 && z === 12445) || (x === 2064 && z === 12762))).map(row => unpack(row, 1));
assert.equal(phamNgocThachWalks.length, 2, 'Hai hè dẫn tới hai đầu vạch Phạm Ngọc Thạch');
for (const [i, [x, z]] of phamNgocThachCrossing.entries()) {
  const walk = phamNgocThachWalks[i];
  const meets = walk.slice(1).some(([a, b], j) => {
    const [u, v] = walk[j];
    const dx = a - u, dz = b - v;
    const t = Math.min(1, Math.max(0, ((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - u - t * dx, z - v - t * dz) < 0.6;
  });
  assert.ok(meets, 'Vạch nối tiếp hè đi bộ ở mỗi đầu');
}
for (const s of [9924, 20990]) {
  assert.equal(data.fence[1][s / 2], '0', 'Chừa đường vào Phạm Ngọc Thạch');
  assert.equal(data.fence[0][s / 2], '1', 'Giữ rào ở phía không có nhánh');
}
for (const s of [9656, 9670, 9682, 9702, 21206, 21228, 21240, 21260]) {
  assert.ok(data.fence.every(mask => mask[s / 2] === '0'), 'Chừa rào qua ngã tư Bình Than ở hai hướng');
}

const nearNguyenTrai = ({ x, z }) => Math.hypot(x + 67.925, z - 1847.7625);
const nguyenTraiCrossings = data.crosswalks.map(row => unpack(row))
  .filter(path => path.every(([x, z]) => nearNguyenTrai({ x, z }) < 27));
assert.equal(nguyenTraiCrossings.length, 4, "Bốn vạch theo OSM ở nút Nguyễn Trãi");
const nguyenTraiWalks = data.walkways.filter(([width, x, z]) =>
  width === 22 && ((x === 1922 && z === 17405) || (x === 1699 && z === 17718)))
  .map(row => unpack(row, 1));
assert.equal(nguyenTraiWalks.length, 2, "Hai hè từ Nguyễn Quyền vào nút Nguyễn Trãi");
for (const [x, z] of nguyenTraiCrossings[0]) {
  assert.ok(nguyenTraiWalks.some(path => walkTouches(path, x, z)),
    "Hai đầu vạch phía đông chạm vào hè");
}
assert.ok(data.zebra.every(s => nearNguyenTrai(road.at(s)) > 18), "Bỏ vạch tự sinh trong nút Nguyễn Trãi");
for (const [side, mask] of data.fence.entries()) {
  const offset = MID + (side ? -1 : 1) * (HALF_W + 0.35);
  for (const [from, to] of [[8910, 8950], [21935, 21990]]) {
    for (let s = Math.ceil(from / 2) * 2; s <= to; s += 2) {
      if (nearNguyenTrai(road.at(s, offset)) < 25) assert.equal(mask[s / 2], "0", "Rào chừa nút Nguyễn Trãi");
    }
  }
}

const westLakeMouth = { x: -16.9, z: 1990.5 };
const westLakeRoad = data.carriageways.map(row => unpack(row))
  .find(poly => contains(poly, westLakeMouth));
assert.ok(westLakeRoad, 'Nhựa nối Nguyễn Trãi với đường ven hồ');
for (const point of [{ x: 1.9, z: 1979.6 }, { x: 36, z: 2016.7 }, { x: 120, z: 2009 }]) {
  assert.ok(!contains(westLakeRoad, point), 'Giữ cỏ phía hồ và dải trống phía đường gom');
}
const westLakeWalk = data.walkways.map(row => unpack(row, 1)).find(walk =>
  walkTouches(walk, -48.5, 1865) && walkTouches(walk, 149.9, 1990.6));
assert.ok(westLakeWalk && nguyenTraiWalks.some(walk => walkTouches(walk, ...westLakeWalk[0])),
  'Hè phía hồ nối với đầu hè Nguyễn Trãi đã rà');
assert.ok(walkTouches(westLakeWalk, ...westLakePath.at(-1)),
  'Hè góc tây nam nối đúng đầu nhánh từ chòi');
const curveWalks = data.walkways.map(row => unpack(row, 1));
const innerCurveWalk = curveWalks.find(walk => Math.hypot(walk[0][0] - 228.6, walk[0][1] - 2035.4) < 0.2);
const lawnWalk = curveWalks.find(walk => Math.hypot(walk[0][0] - 243.1, walk[0][1] - 2041.6) < 0.2);
assert.ok(innerCurveWalk && lawnWalk && [lawnWalk[0], lawnWalk.at(-1)]
  .every(([x, z]) => walkTouches(innerCurveWalk, x, z)), 'Hai đầu lối vòng nối đúng trục dạo sát hồ');
const waterNearCurve = data.water.map(row => unpack(row)).filter(poly =>
  poly.some(([x, z]) => x >= 80 && x <= 420 && z >= 1950 && z <= 2170));
const curveWater = waterNearCurve.find(poly => contains(poly, { x: 237, z: 2018 }));
assert.ok(curveWater, 'Mép nước phía trong cua tây nam');
assert.ok(waterNearCurve.some(poly => contains(poly, { x: 100, z: 2110 })),
  'Giữ mặt nước ao phía bên kia đường gom');
const lakeShelterLoop = curveWalks.find(walk => walk[0][0] === 535.5 && walk[0][1] === 1941.4);
const southFrontWalks = curveWalks.filter(walk =>
  (walk[0][0] === 680.4 && walk[0][1] === 1913.1) || (walk[0][0] === 722 && walk[0][1] === 1906.4));
assert.ok(lakeShelterLoop && southFrontWalks.length === 2, 'Lối vòng qua chòi và hai nhịp hè phía dãy nhà');
assert.ok(curveWalks.some(walk => walk !== lakeShelterLoop && walkTouches(walk, ...lakeShelterLoop[0])) &&
  walkTouches(innerCurveWalk, ...lakeShelterLoop.at(-1)), 'Hai đầu lối vòng nối vào trục dạo');
assert.deepEqual(westLakeWalk.at(-1), [654.4, 1868.7], 'Hè ven hồ nối đúng đầu dạo ở góc Trần Nhật Duật');
for (const path of [westLakeWalk, innerCurveWalk, lawnWalk, lakeShelterLoop, ...southFrontWalks]) {
  for (const [i, [x, z]] of path.slice(1).entries()) {
    const [a, b] = path[i];
    const steps = Math.ceil(Math.hypot(x - a, z - b));
    for (let j = 0; j <= steps; j++) {
      assert.ok(!contains(curveWater, { x: a + (x - a) * j / steps, z: b + (z - b) * j / steps }),
        'Hè và lối dạo qua góc tây nam trên nền khô');
    }
  }
}
const southLakePaving = data.land.filter(([kind]) => kind === 5).map(row => unpack(row, 1));
for (const [x, z] of [[384.5, 2031.6], [546, 1966]]) {
  const pavement = southLakePaving.find(poly => contains(poly, { x, z }));
  assert.ok(pavement && [westLakeWalk, innerCurveWalk].every(path => path.slice(1).some(([a, b], i) => {
    const [u, v] = path[i];
    const steps = Math.ceil(Math.hypot(a - u, b - v));
    return Array.from({ length: steps + 1 }, (_, j) =>
      ({ x: u + (a - u) * j / steps, z: v + (b - v) * j / steps }))
      .some(point => contains(pavement, point));
  })), 'Hè và lối dạo đều nối vào nền lát ở bờ nam');
}
for (const [first, last] of [[8160, 8166], [8334, 8340]]) {
  assert.equal(data.fence[0].slice(first / 2 - 1, last / 2 + 2), '100001',
    'Hai khe rào phía hồ ở trước sân lát, ngoài khe rào tiếp tục bám lề');
}
const southLakeStreet = data.roads.find(row => {
  const path = unpack(row, 2);
  return walkTouches(path, 400, 2029.8) && walkTouches(path, 530, 1980.4);
});
assert.ok(southLakeStreet, 'Tim phố ven hồ chạy liền qua bờ nam');
const southLakeCenter = unpack(southLakeStreet, 2);
const southLakeHalfWidth = southLakeStreet[0] / 20;
const southLakeJunction = data.carriageways.map(row => unpack(row))
  .find(poly => contains(poly, { x: 716, z: 1912 }) && contains(poly, { x: 719, z: 1906 }));
assert.ok(southLakeJunction, 'Nhựa qua miệng nhánh phía dãy nhà ở bờ nam');
assert.ok(data.zebra.every(s => Math.hypot(road.x[s] - westLakeMouth.x, road.z[s] - westLakeMouth.z) > 18),
  'Bỏ hai vạch tự sinh ở miệng đường ven hồ');
for (const s of [8776, 8780, 8784, 22122, 22128, 22134]) {
  const fromNguyenTrai = s > 20000;
  assert.equal(data.fence[fromNguyenTrai ? 0 : 1][s / 2], '0', 'Chừa rào phía miệng rẽ theo từng hướng');
}

const huyenQuangBranches = [
  { name: 'Bồ Sơn', marks: [10070, 20842], x: 103.7, z: 1129.4, width: 17 },
  { name: 'lối vào số 112', marks: [10110, 20802] },
  { name: 'Văn Miếu', marks: [10232, 20680], x: 48.7, z: 978.65, width: 18 },
  { name: 'Nguyễn Thế Lập', marks: [10274, 20640], x: -8.5, z: 967.4, width: 11 },
  { name: 'lối vào đối diện công viên', marks: [10318, 20594] },
];
for (const { name, marks, x, z, width } of huyenQuangBranches) {
  for (const s of marks) {
    assert.equal(data.fence[1][s / 2], '0', `Hở rào tại ${name} ở cả hai lượt đường`);
    assert.ok(data.zebra.every(k => Math.abs(k - s) > 17), `Bỏ vạch ngang Huyền Quang tự sinh gần ${name}`);
  }
  if (width === undefined) continue;
  const crossing = data.crosswalks.map(row => unpack(row)).find(([[ax, az], [bx, bz]]) =>
    Math.hypot((ax + bx) / 2 - x, (az + bz) / 2 - z) < 0.4);
  assert.ok(crossing, `Vạch giao với lối đi bộ ở phố ${name}`);
  const [[ax, az], [bx, bz]] = crossing;
  assert.equal(Math.round(Math.hypot(bx - ax, bz - az)), width);
}
for (const s of [10232, 20680]) {
  assert.equal(data.fence[0][s / 2], '0', 'Chừa cả phía đối diện ở nút Văn Miếu');
}

// The city assets above have stable world coordinates. These checks cover the new live courses.
const courses = [
  [RACES.bn5walk, 5210, [[696.8, 179.7]], '08:00', '09:30', 4, 2],
  [RACES.bn10walk, 10383, [[1431, 335]], '06:30', '08:30', 8, 4],
  [RACES.bnhm, 21486, [[338.2, 560.9]], '04:30', '08:00', 16, 8],
  [RACES.bnwalk, 42308, [[333.5, 562.9], [-1615.2, -3409.3], [334.8, 562.8]], '03:00', '09:30', 30, 16],
];
for (const [event, measured, turns, start, close, stations, medical] of courses) {
  const track = JSON.parse(readFileSync(new URL(`../public/bacninh/${event.routeId}.json`, import.meta.url)));
  assert.equal(track.distance, event.distance);
  assert.equal(track.measured, measured);
  assert.equal(track.route.length / 2, Math.ceil(track.length / 3) + 1);
  const course = new Road(track.route, track.length);
  assert.equal(event.start, start);
  assert.equal(event.close, close);
  assert.equal(event.stations.length, stations);
  assert.equal(event.services.length, medical);
  assert.equal(event.stations[0], 0);
  assert.equal(event.stations.at(-1), event.distance / 1000);
  for (const [s] of event.services) assert.ok(event.stations.includes(s / 1000));
  assert.equal(track.streets[0][1], 'Lý Thái Tông');
  assert.equal(track.features.length, turns.length);
  for (const [i, [s, label]] of track.features.entries()) {
    const [x, z] = turns[i];
    const p = course.at(s);
    assert.equal(label, 'turn');
    assert.ok(Math.hypot(p.x - x, p.z - z) < 10, `${event.label} quay đầu ở km ${s / 1000}`);
    const heading = course.yaw[s + 23] - course.yaw[s - 23];
    assert.ok(Math.cos(heading) < -0.8, `${event.label} đổi hướng ở km ${s / 1000}`);
    const guides = [
      { p: s, ...p, kind: 'place', name: 'Địa danh gần điểm quay' },
      { p: s, ...p, kind: 'turn', name: 'Quay đầu' },
    ];
    assert.equal(guideAt(guides, { ...p, head: p.yaw, progress: s, back: false })?.kind, 'turn');
  }
  const visit = lyThaiToVisits[event.routeId];
  if (visit) {
    const [windows, stops] = visit;
    for (const [start, end] of windows) {
      for (let s = start; s <= end; s++) {
        const p = course.at(s);
        assert.ok(contains(lyThaiTo, p) && !lyThaiToIslands.some(poly => contains(poly, p)),
          `${event.label} · tim GPX trên nhựa Lý Thái Tổ tại mét ${s}`);
      }
    }
    const { passes: landmarks } = locateLandmarks(course, data.marks);
    for (const [id, sign] of [['bac-ho', 1], ['van-mieu-memorial', -1]]) {
      const passes = landmarks.filter(p => p.id === id);
      assert.equal(passes.length, stops.length);
      for (const [i, p] of passes.entries()) {
        const { x, z, yaw } = course.at(stops[i]);
        const side = -(p.x - x) * Math.cos(yaw) + (p.z - z) * Math.sin(yaw);
        assert.ok(Math.abs(p.s - stops[i]) < 12 && side * sign * (-1) ** i > 100,
          `${event.label} · ${p.name} ở đúng phía trên lượt ${i + 1}`);
      }
    }
  }
  if (event.routeId === 'fm') {
    for (let s = 4000; s <= 4300; s++) {
      const p = course.at(s);
      assert.ok(friendshipPlazas.every(poly => !contains(poly, p)), 'Tim chạy ngoài hai sân lát');
    }
    const { passes: landmarks } = locateLandmarks(course, data.marks);
    const park = landmarks.find(p => p.name === 'Công viên Hữu nghị Quốc tế');
    assert.ok(park && Math.abs(park.s - 4085) < 8);
    const { x, z, yaw } = course.at(park.s);
    assert.ok(-(park.x - x) * Math.cos(yaw) + (park.z - z) * Math.sin(yaw) < -60, 'Công viên ở bên trái trước nút rẽ');
    for (let s = 4340; s <= 4405; s++) {
      assert.ok(contains(binhThanRoad, course.at(s)), 'Tim GPX bám phần nhựa trong ngã tư Bình Than');
    }
    const hospital = landmarks.find(p => p.name === 'Bệnh viện Sản – Nhi Bắc Ninh số 2');
    assert.ok(hospital && Math.abs(hospital.s - 4455) < 8);
    const approach = course.at(hospital.s);
    const side = -(hospital.x - approach.x) * Math.cos(approach.yaw) + (hospital.z - approach.z) * Math.sin(approach.yaw);
    assert.ok(side < -70, 'Bệnh viện nằm bên trái sau nút Bình Than');
  }
  if (event.routeId === "fm" || event.routeId === "hm") {
    const full = event.routeId === "fm";
    const [curveFrom, curveTo] = full ? [7850, 8080] : [12770, 13000];
    for (let s = curveFrom; s <= curveTo; s++) {
      for (const d of [-HALF_W, 0, HALF_W]) {
        const pt = course.at(s, MID + d);
        assert.ok(waterNearCurve.every(poly => !contains(poly, pt)),
          `${event.label} · không có nước nổi cắt làn tại cua tây nam, mét ${s}`);
      }
    }
    const [southFrom, southTo] = full ? [8080, 8560] : [13000, 13480];
    for (let s = southFrom; s <= southTo; s++) {
      const point = course.at(s);
      assert.ok([-HALF_W, HALF_W].every(d => {
        const edge = course.at(s, MID + d);
        return waterNearCurve.every(poly => !contains(poly, edge));
      }), `${event.label} · hai mép điều khiển trên nền khô dọc bờ nam, mét ${s}`);
      assert.ok(walkTouches(southLakeCenter, point.x, point.z, southLakeHalfWidth) ||
        contains(southLakeJunction, point),
        `${event.label} · tim GPX trên lòng đường mô phỏng ở mét ${s}`);
    }
    const reviewedPasses = full
      ? [[2720, 2760], [8430, 8560], [28690, 28820], [34500, 34630]]
      : [[7610, 7740], [13340, 13470]];
    for (const [from, to] of reviewedPasses) {
      for (let s = from; s <= to; s += 10) {
        assert.equal(track.streets.findLast(([at]) => at <= s)?.[1], 'Ven hồ Văn Miếu',
          `${event.label} · tuyến tiếp tục trên phố ven hồ tại mét ${s}`);
      }
    }
    const [westLakeFrom, westLakeTo] = full ? [7688, 7850] : [12607, 12770];
    let waterOnLeft = false;
    const westLakeWater = data.water.map(row => unpack(row)).find(poly => contains(poly, { x: 12, z: 1925 }));
    assert.ok(westLakeWater, 'Mép Hồ Văn Miếu ở đầu đường cong');
    for (let s = westLakeFrom; s <= westLakeTo; s++) {
      assert.ok(contains(westLakeRoad, course.at(s)) && contains(westLakeRoad, course.at(s, MID + 2)),
        `${event.label} · tim GPX và 2 m phía phải trên nhựa ven hồ tại mét ${s}`);
      assert.ok([-HALF_W, HALF_W].every(side => !contains(westLakeWater, course.at(s, MID + side))),
        `${event.label} · hai mép làn điều khiển trên nền khô tại mét ${s}`);
      waterOnLeft ||= contains(westLakeWater, course.at(s, MID - 45));
    }
    assert.ok(waterOnLeft && !contains(westLakeWater, course.at(westLakeTo - 24, MID + 45)),
      'Hồ nằm phía trái và đường gom phía phải theo hướng chạy');
    assert.ok(Math.sin(course.at(westLakeFrom + 36).yaw - course.at(westLakeFrom - 20).yaw) > 0.8,
      'Hai cung rẽ trái vào đường ven hồ từ Nguyễn Trãi');
    const [from, to, hospitalAt, parkAt] = full ? [6782, 6819, 6750, 6890] : [11717, 11752, 11695, 11820];
    for (let s = from; s <= to; s++) {
      for (const offset of [-4.8, 0, 4.8]) {
        const p = course.at(s, MID + offset);
        assert.ok(contains(binhThanRoad, p), `Mặt nhựa Bình Than trên ${event.label} tại ${s} m`);
        assert.ok(!contains(binhThanIsland, p), "Đảo làn gom ngoài mép chạy");
      }
    }
    for (const [s, mark] of [[hospitalAt, { x: 250.3, z: 1415.8 }], [parkAt, { x: 349.4, z: 1628.5 }]]) {
      const { x, z, yaw } = course.at(s);
      assert.ok(-(mark.x - x) * Math.cos(yaw) + (mark.z - z) * Math.sin(yaw) > 45,
        "Bệnh viện và công viên ở bên phải trên lượt về");
    }
    const [beforeNguyenTrai, afterNguyenTrai] = full ? [7510, 7570] : [12436, 12497];
    assert.ok(Math.sin(course.at(afterNguyenTrai).yaw - course.at(beforeNguyenTrai).yaw) > 0.9,
      "Cung 21 km và 42 km cùng rẽ trái từ Nguyễn Quyền vào Nguyễn Trãi");
    const [beforeNguyenQuyen, afterNguyenQuyen, alongPark] = full ? [7000, 7055, 7140] : [11942, 11990, 12074];
    const turn = course.at(afterNguyenQuyen).yaw - course.at(beforeNguyenQuyen).yaw;
    assert.ok(Math.sin(turn) < -0.85, "Rẽ phải từ Huyền Quang vào Nguyễn Quyền");
    const besidePark = course.at(alongPark);
    for (const [x, z, direction] of [[349.4, 1628.5, 1], [365, 1852, -1]]) {
      const across = -(x - besidePark.x) * Math.cos(besidePark.yaw) + (z - besidePark.z) * Math.sin(besidePark.yaw);
      assert.ok(across * direction > 40, "Công viên ở bên phải, hồ ở bên trái sau góc rẽ");
    }
    const [towardPark, towardHospital] = full ? [5000, 6180] : [9978, 11112];
    const parkSidewalk = { x: 2, z: 921.6 };
    for (const [s, side] of [[towardPark, 1], [towardHospital, -1]]) {
      const p = course.at(s);
      const lateral = -(parkSidewalk.x - p.x) * Math.cos(p.yaw) + (parkSidewalk.z - p.z) * Math.sin(p.yaw);
      assert.ok(Math.hypot(p.x - parkSidewalk.x, p.z - parkSidewalk.z) < 35 && lateral * side > 8,
        'Hè công viên ở bên phải khi đi tới Lý Thái Tổ, bên trái ở lượt về');
    }
    const [beforeTurn, afterTurn] = full ? [5075, 5130] : [10025, 10105];
    assert.ok(Math.cos(course.at(afterTurn).yaw - course.at(beforeTurn).yaw) < 0.3, 'Góc rẽ từ Huyền Quang sang Lý Thái Tổ');
  }
  for (let s = 0; s < course.n; s++) {
    assert.ok(Number.isFinite(course.yaw[s]), `${event.label} tại ${s} m`);
    if (s) assert.ok(Math.hypot(course.x[s] - course.x[s - 1], course.z[s] - course.z[s - 1]) < 1.3);
  }
  const a = course.at(0);
  const b = course.at(course.length);
  assert.ok(Math.hypot(a.x - 1221, a.z + 167) < 9 && Math.hypot(a.x - b.x, a.z - b.z) < 6);
}
assert.deepEqual(RACES.bnwalk.cots, [[24.9, '06:45'], [25.9, '07:00'], [36.4, '08:35']]);
console.log('Bắc Ninh 2027: kiểm tra tim GPX, điểm quay đầu, các trạm, giờ giải và từng mét của cả bốn cự ly.');
