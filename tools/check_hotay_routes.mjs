import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Interact } from '../src/interact.js';
import { guideAt, locateLandmarks, turnGuideAt } from '../src/navigation.js';
import { RACES } from '../src/races.js';
import { HALF_W, MID, Road, unpack } from '../src/road.js';
import { OUTER } from '../src/track.js';
import { ISLE, THANH_NIEN_DIVIDER } from '../src/median.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../public/hotay/${file}.json`, import.meta.url)));
const map = read('map');
const frontage = read('frontages');
assert.ok(frontage.land.some(([kind]) => kind === 11), 'Cần nền đô thị ở khu có nhà');
assert.ok(frontage.land.some(([kind]) => kind === 1 || kind === 2 || kind === 10), 'Cần giữ các khoảng vườn và đất trống');
for (const [rows, offset] of [
  [frontage.land, 1], [frontage.blocks, 4], [frontage.walls, 1],
  [frontage.carriageways, 0], [frontage.medians, 1], [frontage.crosswalks, 0], [frontage.shoreRepairs, 1], [frontage.walkways, 1],
]) {
  for (const row of rows) {
    assert.ok((row.length - offset) % 2 === 0);
    assert.ok(unpack(row, offset).every((p) => p.every(Number.isFinite)));
  }
}
const shoreEdges = new Set(map.shorePaving.flatMap((row) => {
  const points = unpack(row, 1);
  return [points.slice(0, 2).join(), points.slice(-2).join()];
}));
const quangAnShore = frontage.shoreRepairs.filter(row => row[1] > 0 && row[2] > -10000);
assert.equal(quangAnShore.length, 2);
for (const row of quangAnShore) {
  const points = unpack(row, 1);
  assert.ok(shoreEdges.has(points.slice(0, 2).join()) && shoreEdges.has(points.slice(-2).join()), 'Hè mới phải nối đúng hai mép hè cũ');
  for (let i = 0; i < points.length; i += 2) {
    const [x, z] = points[i];
    const [a, b] = points[i + 1];
    const width = Math.hypot(x - a, z - b);
    assert.ok(width > 1.1 && width < 2, 'Hè ven hồ Quảng An rộng khoảng 1–2 m');
  }
}
const cp5Shore = frontage.shoreRepairs.filter(([, x, z]) => x < -2250 && z > -9050 && z < -9030);
assert.equal(cp5Shore.length, 1, 'Một đoạn lề nối sau khúc cua CP5');
const cp5ShorePoints = unpack(cp5Shore[0], 1);
assert.ok(shoreEdges.has(cp5ShorePoints.slice(0, 2).join()) && shoreEdges.has(cp5ShorePoints.slice(-2).join()),
  'Lề CP5 nối vào hai mép lát cũ');
const thuySuWalk = unpack(frontage.walkways[0], 1);
assert.ok(Math.abs(thuySuWalk.at(-1)[0] + 219.4) < 0.2 && Math.abs(thuySuWalk.at(-1)[1] + 904.6) < 0.2,
  'Lối dạo Thủy Sứ nối vào Quảng Bá qua đường dạo OSM');
const thuySuRail = map.walls.filter(([kind]) => kind === 5).flatMap(row => {
  const points = unpack(row, 1);
  return points.slice(1).map((b, i) => [points[i], b]);
});
const thuySuOpening = Math.min(...thuySuRail.map(segment => distToLine(-220.4, -911.4, segment)));
assert.ok(thuySuOpening > 1 && thuySuOpening < 1.5, 'Chừa lối dạo nối phố ở kè Thủy Sứ');
for (const [x, z] of frontage.removedBlocks) {
  assert.equal([...map.blocks, ...frontage.blocks].filter((row) => row[4] === x && row[5] === z).length, 1);
}
for (const [x, z] of [[-1669, -995], [-1542, -1031], [-1554, -1119]]) {
  assert.ok(frontage.removedBlocks.some(([a, b]) => a === x && b === z),
    'Bỏ ba khối cũ phía Đầm Trị ở góc Phố Quảng Khánh');
}
assert.ok(map.blocks.some(row => row[4] === -1899 && row[5] === -1075) &&
  !frontage.removedBlocks.some(([x, z]) => x === -1899 && z === -1075),
  'Giữ mái cạnh góc phía đối diện ranh Đầm Trị');
const quangBaFronts = frontage.blocks.filter(row => row[4] > -320 && row[4] < -190
  && row[5] > -17400 && row[5] < -17000).map(row => unpack(row, 4));
assert.equal(quangBaFronts.length, 3, 'Giữ ba nhà sau khi chỉnh cạnh phía phố Quảng Bá');
const toNgocVanFronts = frontage.blocks.filter(row => row[4] > 2200 && row[4] < 2600
  && row[5] > -14400 && row[5] < -13800).map(row => unpack(row, 4));
assert.equal(toNgocVanFronts.length, 3, 'Giữ ba nhà sau khi chỉnh cạnh phía Tô Ngọc Vân');
const hoardings = frontage.walls.filter(([kind]) => kind === 6).map((row) => unpack(row, 1));
assert.equal(hoardings.length, 2);
assert.ok(Math.hypot(...hoardings[1][0].map((v, i) => v - hoardings[0].at(-1)[i])) > 8, 'Chừa lối vào công trường');
const senShore = frontage.shoreRepairs.filter(row => row[2] < -19000).map(row => unpack(row, 1));
assert.equal(senShore.length, 1, 'Một đoạn hè từ Nhật Chiêu đến trước ngõ 52 Tô Ngọc Vân');
const senAsphalt = frontage.carriageways.filter(([x, z]) => x > -5500 && z < -19000).map(row => unpack(row));
assert.equal(senAsphalt.length, 2, 'Mặt nhựa liền ở cổng và sát hè phía hồ');
const [senBank] = senShore;
for (let i = 0; i < senBank.length; i += 2) {
  const [x, z] = senBank[i];
  const [a, b] = senBank[i + 1];
  const width = Math.hypot(x - a, z - b);
  assert.ok(width > 1.15 && width < 1.45, 'Hè rộng khoảng 1,3 m');
  assert.deepEqual(senAsphalt[1][i / 2], [a, b], 'Mặt nhựa phải chạm mép hè');
}
const nhatChieuShore = frontage.shoreRepairs.filter(row => row[2] >= -19000 && row[2] < -17000);
assert.equal(nhatChieuShore.length, 2);
for (const row of nhatChieuShore) {
  const points = unpack(row, 1);
  assert.ok(shoreEdges.has(points.slice(0, 2).join()) && shoreEdges.has(points.slice(-2).join()),
    'Hè trước Công viên nước phải nối hai đầu hè cũ');
  for (let i = 0; i < points.length - 2; i += 2) {
    const [[x, z], , [a, b], [c, d]] = points.slice(i, i + 4);
    assert.ok((b - z) * (c - a) - (a - x) * (d - b) > 0, 'Mặt hè phải hướng lên trên');
  }
}
const parkSign = map.signs.filter(([x, z, , name]) =>
  name === 'Phố Nhật Chiêu' && Math.hypot(x / 10 + 527.4, z / 10 + 1779.8) < 20);
assert.equal(parkSign.length, 1);
const carriageways = frontage.carriageways.filter(row => row[1] > 0).map(row => unpack(row));
assert.ok(carriageways.length > 1, 'Mặt nhựa nối hai lượt đường Thanh Niên');
for (let i = 0; i < carriageways.length; i++) {
  const panel = carriageways[i];
  const n = panel.length / 2;
  for (let j = 0; j < n; j++) {
    const [x, z] = panel[j];
    const [a, b] = panel[panel.length - j - 1];
    assert.ok(Math.hypot(x - a, z - b) > 4.8 && Math.hypot(x - a, z - b) < 12.2, 'Hai tim đường không được cắt nhau');
  }
  if (i > 0) {
    const before = carriageways[i - 1];
    assert.deepEqual(before[before.length / 2 - 1], panel[0]);
    assert.deepEqual(before[before.length / 2], panel.at(-1));
  }
}
const dividers = frontage.medians.filter(([type]) => type === THANH_NIEN_DIVIDER).map((row) => unpack(row, 1));
assert.ok(dividers.length > 2, 'Chừa các lối qua dải phân cách');
const thanhNienCrossings = frontage.crosswalks.filter(([x]) => x > 0);
assert.equal(thanhNienCrossings.length, 2);
for (const row of thanhNienCrossings) {
  const cross = unpack(row);
  const [a, b] = [cross[0], cross.at(-1)];
  const nearest = Math.min(...dividers.flat().map(([x, z]) => distToLine(x, z, [a, b])));
  assert.ok(nearest > 2.8 && nearest < 5.2, 'Lan can phải kết thúc sát bên vạch qua đường');
}
const references = [
  ['Phủ Tây Hồ', 4.02, 10.16, 160],
  ['Chùa Kim Liên', 6.46, 12.59, 100],
  ['Chùa Trấn Quốc', 7.99, 14.11, 70],
  ['Đền Quán Thánh', 8.42, 14.54, 90],
  ['Trường Chu Văn An', 8.84, 14.97, 100],
  ['Chùa Võng Thị', 11.58, 17.69, 95],
  ['Chùa Thiên Niên', 12.86, 18.97, 45],
  ['Chùa Tảo Sách', 13.59, 19.69, 70],
  ['Rồng Sứ Tây Hồ', 13.635, 19.739, 28],
  ['Công viên nước Hồ Tây', 14.26, 20.36, 160],
];
assert.equal(new Set(map.marks.filter(([id]) => id).map(([id]) => id)).size, references.length);
assert.ok(map.roads.length > 6000 && map.water.length > 60 && map.blocks.length > 8000);
for (const [x, z] of [[-10926, -13917], [-10213, -13527]]) {
  assert.ok(!map.blocks.some(row => row[4] === x && row[5] === z),
    'Bỏ khối nhà phủ sân và mặt bằng trùng tháp chuông Chùa Tảo Sách');
}
assert.equal(frontage.land.filter(([kind, x, z]) =>
  kind === 5 && x >= -11010 && x <= -10590 && z >= -13740 && z <= -13680).length, 2,
  'Hai sân lát về hai phía Tam Bảo');

const cellSize = 50;
const cell = (x) => Math.floor(x / cellSize);
const key = (x, z) => `${x},${z}`;
const segments = new Map();
for (const packed of map.roads) {
  const line = unpack(packed, 2);
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    for (let x = cell(Math.min(a[0], b[0])); x <= cell(Math.max(a[0], b[0])); x++) {
      for (let z = cell(Math.min(a[1], b[1])); z <= cell(Math.max(a[1], b[1])); z++) {
        const at = key(x, z);
        if (!segments.has(at)) segments.set(at, []);
        segments.get(at).push([a, b]);
      }
    }
  }
}
function distToLine(x, z, [a, b]) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
function distToRoad(x, z) {
  let min = Infinity;
  for (let a = cell(x) - 1; a <= cell(x) + 1; a++) {
    for (let b = cell(z) - 1; b <= cell(z) + 1; b++) {
      for (const segment of segments.get(key(a, b)) ?? []) min = Math.min(min, distToLine(x, z, segment));
    }
  }
  return min;
}

const waterPolygons = map.water.map(row => unpack(row));
function contains(poly, x, z) {
  let inside = false;
  for (const [i, [a, b]] of poly.entries()) {
    const [c, d] = poly[(i + 1) % poly.length];
    if ((b > z) !== (d > z) && x < (c - a) * (z - b) / (d - b) + a) inside = !inside;
  }
  return inside;
}

function inWater(x, z) {
  return waterPolygons.some(poly => contains(poly, x, z));
}
const quangBaWalks = frontage.walkways.filter(([, x, z]) =>
  [[234, -10387], [806, -11148], [-979, -11098]].some(([a, b]) => x === a && z === b))
  .map(row => unpack(row, 1));
assert.equal(quangBaWalks.length, 3, "Hai nhánh dạo công viên và lối ra kè Quảng Bá");
const quangBaPierWalk = quangBaWalks.find(path => path[0][0] < 0);
const quangBaRails = map.walls.filter(([kind]) => kind === 5).flatMap(row => {
  const points = unpack(row, 1);
  return points.slice(1).map((b, i) => [points[i], b]);
});
const quangBaRailGap = Math.min(...quangBaRails.map(segment => distToLine(-94.6, -1102.9, segment)));
assert.ok(quangBaRailGap > 1 && quangBaRailGap < 1.5, "Hở khoảng 2,4 m trên lan can tại đường ra kè");
for (const path of quangBaWalks) {
  for (const [i, [x, z]] of path.slice(1).entries()) {
    const [a, b] = path[i];
    const steps = Math.ceil(Math.hypot(x - a, z - b));
    for (let j = 0; j <= steps; j++) {
      assert.ok(!inWater(a + (x - a) * j / steps, b + (z - b) * j / steps), "Lối dạo Quảng Bá nằm trên nền khô");
    }
  }
}
const quangBaRoute = read("5k");
const quangBaRoad = new Road(quangBaRoute.route, quangBaRoute.length, quangBaRoute.widths);
const quangBaFinalBanks = {
  '5k': { from: 4300, to: 4500, taper: [4334, 4358], pinch: 4345 },
  '15k': { from: 485, to: 689, taper: [631, 654], pinch: 642 },
};
const quangBaBankPath = frontage.land.find(([kind, x, z]) => kind === 4 && x === -2433 && z === -11155);
assert.ok(quangBaBankPath, 'Lối đất từ phố xuống bờ tại km 2,945');
const bankOutline = unpack(quangBaBankPath, 1);
const bankEntrance = quangBaRoad.at(2945);
assert.ok(contains(bankOutline, bankEntrance.x, bankEntrance.z + 0.4),
  'Đầu lối đất nối vào Phố Quảng Bá');
assert.ok(bankOutline.every(([x, z]) => !inWater(x, z)) && contains(bankOutline, -242, -1097),
  'Lối đất nằm phía hồ và dừng trên nền khô');
const quangBaKm3Trees = [];
for (let i = 0; i < frontage.trees.length; i += 3) {
  const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
  if (x >= -279.2 && x <= -159.4 && z >= -1149.6 && z <= -1096.1) quangBaKm3Trees.push([x, z]);
}
assert.equal(quangBaKm3Trees.length, 13, 'Cụm tán quanh khúc cong Quảng Bá');
for (const [x, z] of quangBaKm3Trees) {
  assert.ok(!inWater(x, z) && distToRoad(x, z) > 4.5 && !contains(bankOutline, x, z),
    'Cây nằm trên bờ và chừa lối đất');
}
for (let s = 2840; s <= 3156; s++) {
  for (const d of [-HALF_W - 0.15, HALF_W + 0.15]) {
    const { x, z } = quangBaRoad.at(s, MID + d);
    assert.ok(!inWater(x, z), `Tây Hồ 5 km · hai mép điều khiển trên nền khô tại mét ${s}`);
  }
}
const cp12ApproachWalk = frontage.walkways.find(([w, x, z]) => w === 15 && x === -3128 && z === -12160);
assert.ok(cp12ApproachWalk, 'Lề lát phía dãy nhà trước lối về Đầm Đông');
const curbWalk = unpack(cp12ApproachWalk, 1);
const cp12BankTrees = [];
for (let i = 0; i < frontage.trees.length; i += 3) {
  const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
  if (x >= -323 && x <= -188.1 && z < -1170 && z >= -1283.5) cp12BankTrees.push([x, z]);
}
assert.equal(cp12BankTrees.length, 14, 'Các cụm tán từ góc kè tới đoạn tới CP12');
assert.ok(cp12BankTrees.every(([x, z]) => !inWater(x, z) && distToRoad(x, z) > 4),
  'Cây ở trên nền khô và cách tim phố');
assert.ok(curbWalk.every(([x, z]) => !inWater(x, z) && distToRoad(x, z) > 4),
  'Lề lát nằm ngoài mặt đường chạy');
const junctionBeforeCp12 = quangBaRoad.at(3154);
const branchBeforeCp12 = { x: -276.0, z: -1255.9 };
const branchSide = -(branchBeforeCp12.x - junctionBeforeCp12.x) * Math.cos(junctionBeforeCp12.yaw)
  + (branchBeforeCp12.z - junctionBeforeCp12.z) * Math.sin(junctionBeforeCp12.yaw);
assert.ok(branchSide < -7 && distToRoad(branchBeforeCp12.x, branchBeforeCp12.z) < 1.6,
  'Lối lát mở bên trái theo chiều tới CP12');
for (let s = 3060; s <= 3270; s++) {
  for (const d of [-HALF_W - 0.15, 0, HALF_W + 0.15]) {
    const { x, z } = quangBaRoad.at(s, MID + d);
    assert.ok(!inWater(x, z), `Tây Hồ 5 km · từ góc kè tới CP12 trên nền khô, mét ${s}`);
  }
}
assert.ok(Math.sin(quangBaRoad.at(3640).yaw - quangBaRoad.at(3590).yaw) < -0.9,
  'Lượt về rẽ phải vào nhánh lát đá giữa Hồ Tây và Đầm Đông');
assert.ok(Math.abs(quangBaRoad.lateral(3678) * HALF_W - 1.1) < 0.01 &&
  Math.abs(quangBaRoad.lateral(3702) * HALF_W - 1.8) < 0.01,
  'Làn điều khiển thu qua bờ hẹp và mở lại sau cua');
for (let s = 3500; s <= 4150; s++) {
  for (const d of [-HALF_W - 0.15, 0, HALF_W + 0.15]) {
    const { x, z } = quangBaRoad.at(s, MID + d);
    assert.ok(!inWater(x, z), `Tây Hồ 5 km · tim và hai mép trên nền khô dọc Đầm Đông ở mét ${s}`);
  }
}
const damDongCorner = quangBaRoad.at(3750);
assert.ok(Math.sin(quangBaRoad.at(3790).yaw - damDongCorner.yaw) < -0.65,
  'Lối lát rẽ phải ở đầu bắc Đầm Đông');
const damDongRoofs = frontage.blocks.filter(row =>
  (row[4] === -3188 && row[5] === -13713) || (row[4] === -3038 && row[5] === -13790));
assert.deepEqual(damDongRoofs.map(([levels, , , roof]) => [levels, roof]), [[1, 3], [1, 6]]);
for (const row of damDongRoofs) {
  assert.ok(unpack(row, 4).every(([x, z]) => {
    const side = -(x - damDongCorner.x) * Math.cos(damDongCorner.yaw)
      + (z - damDongCorner.z) * Math.sin(damDongCorner.yaw);
    return side > 4 && !inWater(x, z) && distToRoad(x, z) > 2.5;
  }), 'Hai mái thấp nằm bên phải ở phía Đầm Đông và chừa lòng phố');
}
for (const [x, z] of [[-3114, -13812], [-3118, -13786]]) {
  assert.ok(frontage.removedBlocks.some(([a, b]) => a === x && b === z), 'Thay mặt bằng lệch vị trí ở góc');
}
const damDongOpening = frontage.land.find(([kind, x, z]) => kind === 5 && x === -2388 && z === -14475);
assert.ok(damDongOpening, 'Có khoảnh nền sáng mở vào phía Đầm Đông');
const damDongApron = unpack(damDongOpening, 1);
assert.ok(damDongApron.every(([x, z]) => !inWater(x, z)) && contains(damDongApron, -220, -1451),
  'Khoảnh mở nằm trên nền khô ở phía trong và gần đường');
assert.ok(![...map.blocks, ...frontage.blocks].some(row =>
  unpack(row, 4).some(([x, z]) => contains(damDongApron, x, z))), 'Giữ khoảnh mở thoáng');
const [quangBaStone, quangBaAsphalt] = [[30, 1, -2715, -12484], [60, 2, -582, -14328]].map(
  prefix => map.roads.find(row => prefix.every((value, i) => value === row[i])));
assert.ok(quangBaStone && quangBaAsphalt);
assert.deepEqual(unpack(quangBaStone, 2).at(-1), unpack(quangBaAsphalt, 2)[0],
  'Mặt lát đá nối trực tiếp vào nhựa ở đầu đông Đầm Đông');
const km4Field = frontage.land.find(([kind, x, z]) => kind === 4 && x === -613 && z === -14175);
assert.ok(km4Field, 'Giữ khoảnh đất sáng phía trong ở góc đổi mặt đường');
const km4FieldBoundary = unpack(km4Field, 1);
assert.ok(km4FieldBoundary.every(([x, z]) => !inWater(x, z) && distToRoad(x, z) > 9),
  'Khoảnh đất mở nằm sau lề đường, ở phía Đầm Đông');
const km4Roadside = Array.from({ length: 71 }, (_, i) => quangBaRoad.at(3940 + 3 * i));
const km4Plants = [];
for (let i = 0; i < frontage.trees.length; i += 3) {
  const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
  if (x >= -161 && x <= -19 && z >= -1492 && z <= -1425) km4Plants.push([x, z]);
}
assert.equal(km4Plants.length, 14, 'Dải bụi thấp và hai cây nhỏ ở mũi Đầm Đông');
for (const [x, z] of km4Plants) {
  const nearest = km4Roadside.reduce((a, b) =>
    Math.hypot(x - b.x, z - b.z) < Math.hypot(x - a.x, z - a.z) ? b : a);
  const side = -(x - nearest.x) * Math.cos(nearest.yaw) + (z - nearest.z) * Math.sin(nearest.yaw);
  assert.ok(side > 4 && !inWater(x, z) && !contains(km4FieldBoundary, x, z),
    'Cụm tán nằm bên phải trên nền khô và chừa khoảnh đất mở');
}
const atPier = quangBaRoad.at(2791);
const [pierX, pierZ] = quangBaPierWalk.at(-1);
const pierSide = -(pierX - atPier.x) * Math.cos(atPier.yaw) + (pierZ - atPier.z) * Math.sin(atPier.yaw);
assert.ok(pierSide < -5, "Lối xuống nằm bên trái theo chiều chạy");
const southQuangKhanhVerge = frontage.land.find(([kind, x, z]) => kind === 10 && x === -3369 && z === -2901);
assert.ok(southQuangKhanhVerge, "Có dải cỏ giữa Quảng Khánh và đất công trình");
const vergeBoundary = unpack(southQuangKhanhVerge, 1);
assert.ok(contains(vergeBoundary, -310, -251) && !contains(vergeBoundary, -278, -168),
  "Giữ khoảng đất mở đầu phía nam");
assert.ok(vergeBoundary.every(([x, z]) => !inWater(x, z)), "Dải cỏ nằm ngoài mặt Hồ Tây");
const grassBankPath = frontage.walkways.find(([width, x, z]) => width === 12 && x === -1910 && z === -7613);
assert.ok(grassBankPath, 'Lối xuống bờ cỏ Quảng Khánh bắt đầu từ Phố Quảng Bá');
const [, [bankStartX, bankStartZ], [bankEndX, bankEndZ]] = unpack(grassBankPath, 1);
for (let i = 0; i <= 10; i++) {
  const x = bankStartX + (bankEndX - bankStartX) * i / 10;
  const z = bankStartZ + (bankEndZ - bankStartZ) * i / 10;
  assert.ok(!inWater(x, z), 'Lối đi nằm trên bờ cỏ');
  if (i >= 1 && i <= 7) {
    assert.ok(inWater(x - 7, z) && inWater(x + 7, z), 'Hồ Tây và ao ở hai bên lối đi');
  }
}
for (const row of [...map.walls, ...map.shorePaving].filter(([kind]) => kind === 5)) {
  assert.ok(unpack(row, 1).every(([x, z]) => x <= -200 || x >= -178 || z <= -752 || z >= -648),
    'Dải cỏ không bị lấp bởi hè và lan can tự sinh');
}
const quangKhanhShoreLink = frontage.walkways.find(([width, x, z]) => width === 16 && x === -1058 && z === -6841);
const quangKhanhSteps = frontage.walkways.find(([width, x, z]) => width === 13 && x === -1755 && z === -6451);
assert.ok(quangKhanhShoreLink && quangKhanhSteps, 'Hè sát kè nối lối xuống bờ cỏ đối diện số 11');
const linkedShore = unpack(quangKhanhShoreLink, 1);
const stepPath = unpack(quangKhanhSteps, 1);
assert.ok(linkedShore.some(([x, z]) => x === stepPath[0][0] && z === stepPath[0][1]));
assert.ok(Math.hypot(stepPath[1][0] - bankEndX, stepPath[1][1] - bankEndZ) < 0.2, 'Cuối lối xuống nối vào đường dạo trên cỏ');
const localRailSegments = [...map.walls, ...frontage.walls].filter(([kind]) => kind === 4 || kind === 5)
  .map(row => unpack(row, 1)).flatMap(line => line.slice(1).map((end, i) => [line[i], end]))
  .filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
for (const [path, width] of [[linkedShore, 1.6], [stepPath, 1.3]]) {
  for (const [i, [x, z]] of path.slice(1).entries()) {
    const [a, b] = path[i];
    for (let j = 0; j <= 5; j++) {
      const px = a + (x - a) * j / 5;
      const pz = b + (z - b) * j / 5;
      assert.ok(!inWater(px, pz) && localRailSegments.every(line => distToLine(px, pz, line) > width / 2),
        'Hè và lối xuống nằm trên nền khô, ngoài lan can');
    }
  }
}
const checkedPark = frontage.land.filter(([kind, x, z]) =>
  kind === 5 && x >= -902 && x <= -879 && z >= -7174 && z <= -7050).map(row => unpack(row, 1));
assert.equal(checkedPark.length, 2, 'Hai sân tròn đúng trên nền công viên');
for (const [x, z] of [[-899, -7142], [-902, -6937], [-860, -6970]]) {
  assert.ok(frontage.removedBlocks.some(([a, b]) => a === x && b === z), 'Dọn khối nhà cũ chồng lên sân công viên');
}
const cp5Paving = map.shorePaving.filter(([, x, z]) => x < -900 && x > -1000 && z < -9700 && z > -9900)
  .flatMap(row => {
    const points = unpack(row, 1);
    const strips = [];
    for (let i = 0; i + 3 < points.length; i += 2) {
      const [a, b, c, d] = points.slice(i, i + 4);
      strips.push([a, b, d, c]);
    }
    return strips;
  });

const [, , dragonX, dragonZ, dragonYaw] = map.marks.find(([id]) => id === 'hotay-dragons');
for (const centre of [-14.8, 14.8]) {
  for (const end of [-8.4, 8.4]) {
    const along = centre + end;
    const x = dragonX + Math.cos(dragonYaw) * along;
    const z = dragonZ - Math.sin(dragonYaw) * along;
    assert.ok(inWater(x, z), 'Hai đầu của mỗi bệ Rồng Sứ nằm trên mặt Hồ Tây');
  }
}

const cp12Verge = frontage.land.filter(([kind, x, z]) =>
  kind === 5 && x > -1510 && x < -1480 && z > -13170 && z < -13130);
assert.equal(cp12Verge.length, 1, 'Một dải lát phía khách sạn gần CP12');
const cp12Paving = unpack(cp12Verge[0], 1);
const cp11Verge = frontage.land.filter(([kind, x, z]) =>
  kind === 5 && x > 260 && x < 275 && z > -9280 && z < -9240);
assert.equal(cp11Verge.length, 1, 'Một dải lát ở lề phía đông gần CP11');
const cp11Paving = unpack(cp11Verge[0], 1);
const cp2Asphalt = frontage.carriageways.filter(([x, z]) => x < -12100 && z > -10900 && z < -10800);
const cp2Medians = frontage.medians.filter(([kind, x, z]) => kind === ISLE && x < -12000 && z > -11050 && z < -11000);
assert.equal(cp2Asphalt.length, 1, 'Mặt nhựa nối hai lượt Lạc Long Quân');
assert.equal(cp2Medians.length, 1, 'Dải cây Lạc Long Quân có đầu sau lối sang đường');
const cp2Road = unpack(cp2Asphalt[0]);
const cp2Median = unpack(cp2Medians[0], 1);
const roundaboutPanel = frontage.carriageways.find(([x, z]) => x === -11084 && z === -14290);
assert.ok(roundaboutPanel, 'Có mặt nhựa nối các nhánh ở vòng xuyến Nguyễn Hoàng Tôn');
const roundaboutSurface = unpack(roundaboutPanel);
const roundaboutIslands = frontage.medians.filter(([kind, x, z]) =>
  kind === ISLE && x >= -11240 && x <= -10700 && z >= -15250 && z <= -13300).map(row => unpack(row, 1));
assert.equal(roundaboutIslands.length, 4, 'Giữ đảo giữa và ba khoảnh phân cách');
const lacLongQuanNorth = frontage.carriageways.find(([x, z]) => x === -10754 && z === -15439);
assert.ok(lacLongQuanNorth, 'Nối nhựa hai lượt phía bắc vòng xuyến');
const northAsphalt = unpack(lacLongQuanNorth);
const northMedian = roundaboutIslands.find(poly => contains(poly, -1039, -1642.5));
assert.ok(northMedian && contains(northMedian, -1070, -1533) && contains(northMedian, -1000.9, -1777.5),
  'Dải giữa nối liền qua Ngõ 677');
const laneAtAlley = { x: -1016, z: -1763 };
assert.ok(frontage.land.some(([kind, ...coords]) => kind === 5 &&
  contains(unpack(coords), laneAtAlley.x, laneAtAlley.z)), 'Nền lát ở miệng Ngõ 677');
assert.ok(!contains(northMedian, laneAtAlley.x, laneAtAlley.z));
assert.ok(roundaboutIslands.some(poly => contains(poly, -1088.9, -1476.1)), 'Đảo chính nằm giữa vòng xuyến');
const lacLongQuanCrossings = frontage.crosswalks.filter(([x, z]) => x < 0 && z > -16000).map(row => unpack(row));
assert.equal(lacLongQuanCrossings.length, 2);
for (const [a, b] of lacLongQuanCrossings) {
  for (const t of [0.2, 0.5, 0.8]) {
    const x = a[0] + t * (b[0] - a[0]);
    const z = a[1] + t * (b[1] - a[1]);
    assert.ok(contains(roundaboutSurface, x, z) && !roundaboutIslands.some(poly => contains(poly, x, z)),
      'Vạch qua đường nằm trên nhựa và chừa ngoài đảo');
  }
}
const alleyRoof = frontage.blocks.find(([levels, , , roof, x, z]) => levels === 1 && roof === 6 && x === 230 && z === -16670);
assert.ok(alleyRoof, 'Dãy mái thấp phía tây nam Ngõ 52 Tô Ngọc Vân');
const alleyRoofPoints = unpack(alleyRoof, 4);
const finalQuangBaApron = frontage.land.find(([kind, x, z]) => kind === 5 && x === -76 && z === -17035);
assert.ok(finalQuangBaApron, 'Khoảnh nền sáng trước đoạn Quảng Bá về đích');
const finalQuangBaPaving = unpack(finalQuangBaApron, 1);
assert.ok(finalQuangBaPaving.every(([x, z]) => !inWater(x, z) && distToRoad(x, z) > 4),
  'Khoảnh nền sáng ở phía dãy nhà và ngoài lòng phố');
const finalQuangBaTrees = [];
for (let i = 0; i < frontage.trees.length; i += 3) {
  const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
  if (x >= 3.8 && x <= 16.8 && z >= -1702 && z <= -1687.5) finalQuangBaTrees.push([x, z]);
}
assert.equal(finalQuangBaTrees.length, 4, 'Bốn cây theo cụm tán bên khoảnh nền sáng');
assert.ok(finalQuangBaTrees.every(([x, z]) => !inWater(x, z) && distToRoad(x, z) > 5 &&
  !contains(finalQuangBaPaving, x, z)), 'Cây chừa phố và khoảng trống trước dãy nhà');
const quangAnTrees = [];
for (let i = 0; i < frontage.trees.length; i += 3) {
  const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
  if (x >= -76 && x <= 82 && z >= -99 && z <= 16) quangAnTrees.push([x, z]);
}
assert.equal(quangAnTrees.length, 12, 'Cụm tán quanh góc phố Quảng An và Ngõ 88');
assert.ok(quangAnTrees.every(([x, z]) => distToRoad(x, z) > 4.5 && !inWater(x, z)),
  'Gốc cây chừa lòng phố và lối xe');
const quangAnVergeStarts = [[-786, 128], [-51, -310], [223, -521], [429, -706]];
const quangAnVerge = frontage.land.filter(([kind, x, z]) => kind === 10 &&
  quangAnVergeStarts.some(([a, b]) => a === x && b === z)).map(row => unpack(row, 1));
assert.equal(quangAnVerge.length, 4, 'Bốn khoảnh xanh phía dãy nhà');
assert.ok(quangAnVerge.flat().every(([x, z]) => !inWater(x, z) && distToRoad(x, z) > 2),
  'Khoảnh xanh chừa ngã rẽ và miệng Ngõ 88');

for (const [id, turnCount, codes] of [
  ['5k', 2, ['CP11', 'CP12', 'CP4']],
  ['15k', 1, ['CP4', 'CP5', 'CP6', 'CP7', 'CP8', 'CP9', 'CP10', 'CP1']],
  ['hm', 0, ['CP1', 'CP2', 'CP3', 'CP4', 'CP5', 'CP6', 'CP7', 'CP8', 'CP9', 'CP10', 'CP1']],
]) {
  const data = read(id);
  const event = RACES[`hotay-${id}`];
  const road = new Road(data.route, data.length, data.widths);
  const finalBank = quangBaFinalBanks[id];
  if (finalBank) {
    const { from, to, taper: [start, end], pinch } = finalBank;
    assert.ok(Math.abs(road.lateral(pinch) * HALF_W - 1.4) < 0.01 &&
      road.lateral(start - 3) > road.lateral(pinch) && road.lateral(end + 3) > road.lateral(pinch),
      'Làn điều khiển thu hẹp và mở lại sát đoạn bờ sau CP4');
    for (let s = from; s <= to; s++) {
      for (const offset of [-HALF_W - 0.15, 0, HALF_W + 0.15]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok(!inWater(x, z), `${id} · tim và hai mép khô trên dải bờ gần CP4 ở mét ${s}`);
      }
    }
  }
  if (id === "15k" || id === "hm") {
    const [start, end] = id === "15k" ? [3620, 3820] : [9765, 9962];
    for (let s = start; s <= end; s++) {
      for (const offset of [-HALF_W, 0, HALF_W + 0.15]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok(!inWater(x, z), `${id} · tim và hai mép khô trên bờ Quảng Khánh tại mét ${s}`);
      }
    }
    assert.ok(road.lateral(start - 12) > road.lateral(start + 55), "Làn thu dần trên phần bờ hẹp");
    assert.ok(road.lateral(end + 12) > road.lateral(end - 55), "Làn mở dần về khúc cong phía nam");
    const [from, corner, alley, pinch, to] = id === '15k'
      ? [4060, 4096, 4177, 4292, 4310] : [10200, 10237, 10318, 10433, 10451];
    const turn = road.yaw[corner + 16] - road.yaw[corner - 16];
    const streetAt = s => data.streets.findLast(([at]) => at <= s)?.[1];
    assert.match(turnGuideAt([{ s: corner, turn }], corner - 25, 1, streetAt).text, /Rẽ trái vào Phố Quảng An/);
    const branch = road.at(alley);
    const side = -(-15 - branch.x) * Math.cos(branch.yaw) + (-33 - branch.z) * Math.sin(branch.yaw);
    assert.ok(side < -8 && distToRoad(-15, -33) < 1.5, 'Ngõ 88 mở bên trái từ Phố Quảng An');
    assert.ok(Math.abs(road.lateral(pinch) * HALF_W - 3.5) < 0.01 &&
      road.lateral(pinch - 16) > road.lateral(pinch) && road.lateral(pinch + 16) > road.lateral(pinch),
      'Làn điều khiển thu rồi mở dần ở mép kè Quảng An');
    for (let s = from; s <= to; s++) {
      for (const offset of [-HALF_W - 0.15, 0, HALF_W + 0.15]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok(!inWater(x, z), `${id} · tim và hai mép khô qua góc Quảng An tại mét ${s}`);
      }
    }
  }

  const cp5 = data.features.find(([, label]) => label === 'CP5');
  if (cp5) {
    for (const s of [cp5[0], cp5[0] + 8]) {
      const { x, z } = road.at(s, OUTER + 0.55);
      assert.ok(!inWater(x, z) && cp5Paving.some(poly => contains(poly, x, z)), `${id} · bàn CP5 nằm trên hè phía hồ`);
    }
  }
  const quangBaApproach = { '5k': [3276, 3336], '15k': [1482, 1539] }[id];
  if (quangBaApproach) {
    const [start, end] = quangBaApproach;
    for (let s = start; s <= end; s++) {
      const { x, z } = road.at(s);
      assert.ok(distToRoad(x, z) < 0.8, `${id} · tim Phố Quảng Bá ở mét ${s}`);
    }
  }
  const [cp4] = data.features.find(([, label]) => label === 'CP4');
  // Bàn nước và bàn hoa quả ở mép ngoài, cách nhau 8 m như Course.addStation.
  for (const s of [cp4, cp4 + 8]) {
    const { x, z } = road.at(s, OUTER + 0.55);
    assert.ok(!inWater(x, z), `${id} · bàn CP4 phải ở trên bờ`);
  }
  const player = { progress: cp4 - 18, d: MID, back: false };
  const interact = new Interact({ player, state: 'race', store: { me: { gels: 0 } } });
  interact.reset(event);
  interact.table = { p: cp4, code: 'CP4', kind: 'water', km: cp4 / 1000 };
  assert.equal(interact.view().prompt.text, 'CP4: chạy sát lề phải');
  Object.assign(player, { progress: cp4 + 4, back: true });
  assert.equal(interact.view().prompt.text, 'CP4: chạy sát lề trái');
  Object.assign(player, { progress: cp4, d: OUTER, back: false });
  assert.equal(interact.view().prompt.text, 'Lấy nước');
  const frontages = {
    '5k': [[875, 975, toNgocVanFronts], [4465, 4540, quangBaFronts]],
    '15k': [[460, 530, quangBaFronts]],
  };
  for (const [start, end, blocks] of frontages[id] ?? []) {
    const faces = blocks.flatMap(poly => poly.map((point, i) => [point, poly[(i + 1) % poly.length]]));
    for (let s = start; s <= end; s++) {
      const { x, z } = road.at(s);
      const clearance = Math.min(...faces.map(face => distToLine(x, z, face)));
      assert.ok(clearance > road.lateral(s) * HALF_W + 0.5, `${id} · mặt đứng lấn đường ở mét ${s}`);
    }
  }
  if (id === '5k') {
    const clearedBlocks = new Set(frontage.removedBlocks.map(pair => pair.join(',')));
    for (const point of ['-247,-9949', '-846,-9717', '-1320,-9440', '-1578,-9276', '466,-10488']) {
      assert.ok(clearedBlocks.has(point), 'Bỏ footprint lấn đường ở lượt quay và lượt về qua Đường Tây Hồ');
    }
    const blocksNearTurn = [...map.blocks.filter(row => !clearedBlocks.has(row.slice(4, 6).join(','))), ...frontage.blocks]
      .filter(([, , , , x, z]) => x > -2350 && x < 1050 && z > -11000 && z < -8750);
    const quangBaFace = blocksNearTurn.filter(([, , , , x, z]) => x === 499 && z === -10305);
    assert.equal(quangBaFace.length, 1, 'Giữ một mặt bằng cho nhà phía đông lối Đường Tây Hồ');
    const turnBlocks = blocksNearTurn.map(row => unpack(row, 4));
    const turnPaving = frontage.land.filter(([kind, x, z]) => kind === 5 &&
      ((x === -1147 && z === -9557) || (x === -1505 && z === -9357))).map(row => unpack(row, 1));
    assert.equal(turnPaving.length, 2, 'Hai khoảnh lát ở phía khu nhà ven Phố Quảng Bá');
    const turnEdges = [...turnBlocks, ...turnPaving].flatMap(poly =>
      poly.map((point, i) => [point, poly.at(i - 1)]));
    for (let s = 1890; s <= 2420; s++) {
      const { x, z } = road.at(s);
      const distance = Math.min(...turnEdges.map(edge => distToLine(x, z, edge)));
      assert.ok(distance > road.lateral(s) * HALF_W + 0.2 && !inWater(x, z),
        `Cửa vào, cột km 2 và lượt quay Quảng Bá thông ở mét ${s}`);
    }
    const park = frontage.land.find(([kind, x, z]) => kind === 10 && x === 485 && z === -11536);
    const roof = frontage.blocks.find(([, , , type, x, z]) => type === 1 && x === 1224 && z === -10893);
    assert.ok(park && roof && clearedBlocks.has('1220,-10910'), 'Nền công viên và dãy mái ngói ở khúc Quảng Bá');
    const parkBounds = unpack(park, 1);
    const [parkX, parkZ] = [91, -1115];
    const parkTrees = [];
    for (let i = 0; i < frontage.trees.length; i += 3) {
      const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
      if (contains(parkBounds, x, z)) parkTrees.push([x, z]);
    }
    assert.equal(parkTrees.length, 20, 'Cụm cây nằm trong ranh công viên');
    assert.ok(parkTrees.every(([x, z]) => Math.hypot(x - parkX, z - parkZ) > 11),
      'Giữ khoảng trống ở giữa lối dạo tròn');
    const roofOutline = unpack(roof, 4);
    const edges = roofOutline.map((p, i) => [p, roofOutline.at(i - 1)]);
    for (let s = 2420; s <= 2620; s++) {
      const { x, z } = road.at(s);
      assert.ok(!contains(parkBounds, x, z) && distToRoad(x, z) < 2.2,
        `Tim chạy trên Phố Quảng Bá ngoài công viên tại mét ${s}`);
      assert.ok(Math.min(...edges.map(edge => distToLine(x, z, edge))) > road.lateral(s) * HALF_W + 0.5,
        `Dãy mái ngói chừa đủ mặt nhựa tại mét ${s}`);
    }
    const approach = road.at(2482);
    const sideOf = (x, z) => -(x - approach.x) * Math.cos(approach.yaw) + (z - approach.z) * Math.sin(approach.yaw);
    assert.ok(sideOf(parkX, parkZ) < 0 && sideOf(...roofOutline[0]) > 0, 'Công viên bên trái, dãy mái ngói bên phải');
    const roofEdges = alleyRoofPoints.map((p, i) => [p, alleyRoofPoints[(i + 1) % alleyRoofPoints.length]]);
    for (let s = 580; s <= 640; s++) {
      const { x, z, yaw } = road.at(s);
      const side = -(alleyRoofPoints[0][0] - x) * Math.cos(yaw) + (alleyRoofPoints[0][1] - z) * Math.sin(yaw);
      assert.ok(side > 0 && Math.min(...roofEdges.map(edge => distToLine(x, z, edge))) > road.lateral(s) * HALF_W + 0.5,
        'Dãy mái ở bên phải, chừa lòng ngõ');
    }
    for (const [code, paving] of [['CP11', cp11Paving], ['CP12', cp12Paving]]) {
      const [station] = data.features.find(([, label]) => label === code);
      for (const s of [station, station + 8]) {
        const { x, z } = road.at(s, OUTER + 0.55);
        assert.ok(contains(paving, x, z), `Hai bàn ${code} ở cùng dải lát`);
      }
    }
    const km = road.progressAt(1000);
    const post = { ...road.at(km, MID - HALF_W - 0.85), p: km, kind: 'km', name: 'Cột km 1' };
    const runner = road.at(978);
    const guide = guideAt([post], { ...runner, progress: 978, head: runner.yaw, back: false });
    assert.equal(guide?.name, 'Cột km 1');
    assert.match(guide.detail, /Phía trước/);
  }
  if (id === 'hm') {
    for (let s = 3620; s <= 4010; s++) {
      for (const offset of [-3.5, 0, 3.5]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok(contains(northAsphalt, x, z) && !contains(northMedian, x, z),
          `Làn chạy ở ngoài dải giữa Lạc Long Quân tại mét ${s}`);
      }
    }
    const junctionAsphalt = frontage.carriageways.find(([x, z]) => x === -9686 && z === -19221);
    const junctionIslands = frontage.medians.filter(([kind, x, z]) => kind === ISLE &&
      ((x === -9901 && z === -18212) || (x === -9371 && z === -19877))).map(row => unpack(row, 1));
    assert.ok(junctionAsphalt && junctionIslands.length === 2, 'Nối nhựa và hai đoạn dải giữa qua Ngõ 683');
    const joinedAsphalt = [northAsphalt, unpack(junctionAsphalt)];
    for (let s = 3860; s <= 4100; s++) {
      const edge = 0.95 * road.lateral(s) * HALF_W;
      for (const offset of [-edge, 0, edge]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok(joinedAsphalt.some(poly => contains(poly, x, z)) && !junctionIslands.some(poly => contains(poly, x, z)),
          `Làn chạy nằm trên nhựa và ngoài dải giữa tại mét ${s}`);
      }
    }
    for (const [x, z] of [[-996, -1800], [-939.5, -1980]]) {
      assert.ok(joinedAsphalt.some(poly => contains(poly, x, z)) && !junctionIslands.some(poly => contains(poly, x, z)),
        'Chừa khe đổi lượt mô phỏng và nút Ngõ 683 – Ngõ 508');
    }
    let shrubs = 0;
    for (let i = 0; i < frontage.trees.length; i += 3) {
      const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
      if (z >= -2039.3 && frontage.trees[i + 2] === 5 && junctionIslands.some(poly => contains(poly, x, z))) shrubs++;
    }
    assert.equal(shrubs, 8, 'Tám cụm bụi nằm trong hai dải giữa mới');
    const bendAsphalt = frontage.carriageways.find(([x, z]) => x === -9248 && z === -20334);
    assert.ok(bendAsphalt, "Mặt nhựa nối qua khúc cong phía bắc Ngõ 683");
    const roadSurfaces = [unpack(junctionAsphalt), unpack(bendAsphalt)];
    for (let s = 4100; s <= 4320; s++) {
      for (const offset of [-HALF_W, 0, HALF_W]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok(roadSurfaces.some(poly => contains(poly, x, z)) && !junctionIslands.some(poly => contains(poly, x, z)),
          `Hai mép làn nằm trên nhựa và ngoài dải giữa ở mét ${s}`);
      }
    }
    const bendMedian = junctionIslands[1];
    const medianShrubs = Array.from({ length: frontage.trees.length / 3 }, (_, i) => frontage.trees.slice(i * 3, i * 3 + 3))
      .filter(([x, z, kind]) => kind === 5 && z >= -22253 && z < -20393 && contains(bendMedian, x / 10, z / 10));
    assert.equal(medianShrubs.length, 13, "Mười ba cụm bụi nằm trên phần dải giữa nối dài");
    const bendWalks = frontage.walkways.filter(([, x, z]) =>
      [[-9083, -20245], [-8441, -21345], [-8103, -21875]].some(([a, b]) => a === x && b === z))
      .map(row => unpack(row, 1));
    assert.equal(bendWalks.length, 3, "Ba đoạn hè phía dãy nhà Lạc Long Quân");
    for (const [x, z] of [[-850.0, -2126.2], [-816.0, -2181.2]]) {
      const spacing = Math.min(...bendWalks.flatMap(path => path.slice(1).map((b, i) => distToLine(x, z, [path[i], b]))));
      assert.ok(spacing > 5, "Chừa hè tại miệng Ngõ 566 và nhánh phía đông");
    }
    const nextAsphalt = frontage.carriageways.find(([x, z]) => x === -8094 && z === -22255);
    const nextMedian = frontage.medians.find(([kind, x, z]) => kind === ISLE && x === -7479 && z === -23072);
    assert.ok(nextAsphalt && nextMedian, 'Mặt nhựa và dải giữa phía bắc nút Ngõ 612');
    const throughRoad = unpack(nextAsphalt);
    const mediansAt612 = [bendMedian, unpack(nextMedian, 1)];
    for (let s = 4320; s <= 4540; s++) {
      for (const offset of [-HALF_W, 0, HALF_W]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok([throughRoad, ...roadSurfaces].some(poly => contains(poly, x, z)) &&
          !mediansAt612.some(poly => contains(poly, x, z)),
          `Tim cùng hai mép làn trên nhựa qua Ngõ 612 ở mét ${s}`);
      }
    }
    const crossingsAt612 = frontage.crosswalks.filter(([x, z]) => x < 0 && z < -22500);
    assert.equal(crossingsAt612.length, 2, 'Hai nửa vạch phía nam nút Ngõ 612 – Ngõ 685');
    for (const row of crossingsAt612) {
      const [[a, b], [x, z]] = unpack(row);
      assert.ok(Math.hypot(x - a, z - b) >= 9 && contains(throughRoad, a, b) && contains(throughRoad, x, z),
        'Bề rộng hai vạch trên nhựa');
    }
    const mouth = { x: -754, z: -2293.4 };
    assert.ok(contains(throughRoad, mouth.x, mouth.z) && !mediansAt612.some(poly => contains(poly, mouth.x, mouth.z)),
      'Chừa khoảng mở giữa hai đầu dải cây');
    const walksAt612 = frontage.walkways.filter(([, x, z]) => z < -22100 && z >= -23300 && x < 0);
    assert.equal(walksAt612.length, 3, 'Ba đoạn hè chừa hai miệng Ngõ 612 và Ngõ 620');
    const walkEdges = walksAt612.map(row => unpack(row, 1))
      .flatMap(path => path.slice(1).map((b, i) => [path[i], b]));
    for (const [x, z] of [[-741, -2290], [-722.8, -2323]]) {
      assert.ok(walkEdges.every(edge => distToLine(x, z, edge) > 4), 'Lối xe thông ở hai miệng ngõ');
    }
    const northRoad = frontage.carriageways.find(([x, z]) => x === -6870 && z === -24248);
    const northIslands = frontage.medians.filter(([kind, x, z]) =>
      kind === ISLE && ((x === -6791 && z === -24198) || (x === -5718 && z === -25770)))
      .map(row => unpack(row, 1));
    assert.ok(northRoad && northIslands.length === 2, 'Nhựa và hai đoạn dải giữa qua Ngõ 693');
    const northSurface = unpack(northRoad);
    assert.deepEqual([northSurface[0], northSurface.at(-1)], [throughRoad[11], throughRoad[12]],
      'Mặt nhựa nối đúng hai mép đoạn Ngõ 612');
    for (let s = 4540; s <= 4780; s++) {
      for (const offset of [-HALF_W, 0, HALF_W]) {
        const { x, z } = road.at(s, MID + offset);
        assert.ok([throughRoad, northSurface].some(poly => contains(poly, x, z)) &&
          !northIslands.some(poly => contains(poly, x, z)),
          `Tim và hai mép qua Ngõ 693 nằm trên nhựa ở mét ${s}`);
      }
    }
    for (let t = 0; t <= 10; t++) {
      const x = -577.0 + 7.9 * t / 10, z = -2577.3 + 5.4 * t / 10;
      assert.ok(contains(northSurface, x, z) && !northIslands.some(poly => contains(poly, x, z)),
        'Lối sang đường OSM thông qua đầu dải giữa');
    }
    const northWalks = frontage.walkways.filter(([, x, z]) => x < 0 && z < -24100 && z >= -25800)
      .map(row => unpack(row, 1));
    assert.equal(northWalks.length, 6, 'Sáu đoạn hè phía mặt tiền');
    assert.deepEqual(northWalks[0][0], unpack(walksAt612.at(-1), 1).at(-1), 'Hè nối vào đầu đoạn đã rà');
    const northWalkEdges = northWalks.flatMap(path => path.slice(1).map((b, i) => [path[i], b]));
    for (const [x, z] of [[-657.5, -2426.5], [-643.8, -2448.5], [-618.3, -2488], [-583.2, -2534.5], [-558.5, -2570]]) {
      assert.ok(northWalkEdges.every(edge => distToLine(x, z, edge) > 2.8), 'Chừa miệng ngõ phía đông');
    }
    let northShrubs = 0;
    for (let i = 0; i < frontage.trees.length; i += 3) {
      const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
      if (frontage.trees[i + 2] === 5 && northIslands.some(poly => contains(poly, x, z))) northShrubs++;
    }
    assert.equal(northShrubs, 16, 'Mười sáu bụi nằm trong hai dải giữa mới');
    for (let s = 3153; s <= 3162; s++) {
      const { x, z } = road.at(s);
      assert.ok(contains(cp2Road, x, z) && !contains(cp2Median, x, z), 'Tim đổi lượt qua khe dải phân cách');
    }
    const [cp2] = data.features.find(([, label]) => label === 'CP2');
    for (const s of [cp2, cp2 + 8]) {
      const { x, z } = road.at(s, OUTER + 0.55);
      assert.ok(contains(cp2Road, x, z) && !contains(cp2Median, x, z), 'Bàn CP2 nằm trên lề nhựa trước bó vỉa');
    }
    const [[x, z]] = parkSign;
    const point = road.at(501);
    const side = -(x / 10 - point.x) * Math.cos(point.yaw) + (z / 10 - point.z) * Math.sin(point.yaw);
    assert.ok(side > 5 && side < 8, 'Biển Nhật Chiêu ở lề phía công viên');
  }
  const xomChua = { '15k': [3430, 3620], hm: [9574, 9763] }[id];
  if (xomChua) {
    const [start, end] = xomChua;
    const alley = [[-372.9, -419.5], [-292.1, -496.5]];
    let grove = 0;
    for (let i = 0; i < frontage.trees.length; i += 3) {
      const x = frontage.trees[i] / 10, z = frontage.trees[i + 1] / 10;
      if (x < -365 || x > -340 || z < -492 || z > -340) continue;
      grove++;
      assert.ok(distToLine(x, z, alley) > 2.7, 'Giữ miệng ngõ Xóm Chùa thông');
      let nearest;
      for (let s = start; s <= end; s++) {
        const p = road.at(s);
        const distance = Math.hypot(p.x - x, p.z - z);
        if (!nearest || distance < nearest.distance) nearest = { ...p, distance, s };
      }
      const lateral = -(x - nearest.x) * Math.cos(nearest.yaw) + (z - nearest.z) * Math.sin(nearest.yaw);
      assert.ok(lateral < 0 && nearest.distance > road.lateral(nearest.s) * HALF_W + 1 && !inWater(x, z),
        'Cây ở phía nhà bên trái và cách mép làn');
    }
    assert.equal(grove, 14, 'Đủ cây ở hai phía miệng Xóm Chùa');
  }
  const quangAn = { '15k': [4274, 4640], hm: [10425, 10790] }[id];
  if (quangAn) {
    const [start, end] = quangAn;
    const fences = hoardings.flatMap((line) => line.slice(1).map((b, i) => [line[i], b]));
    for (let s = start; s <= end; s++) {
      const { x, z } = road.at(s);
      const distance = Math.min(...fences.map((segment) => distToLine(x, z, segment)));
      assert.ok(distance > road.lateral(s) * HALF_W, `${id} · rào công trường lấn cung ở mét ${s}`);
    }
  }
  const laneChange = { '15k': 8070, hm: 14195 }[id];
  if (laneChange) {
    const points = dividers.flatMap((line) => line.slice(1).map((b, i) => [line[i], b]));
    for (let s = laneChange - 8; s <= laneChange + 8; s++) {
      const { x, z } = road.at(s);
      const nearest = Math.min(...points.map((segment) => distToLine(x, z, segment)));
      assert.ok(nearest > 2, `${id} · chừa lối đổi lượt đường Thanh Niên ở mét ${s}`);
    }
  }
  const { passes } = locateLandmarks(road, map.marks);
  const phuEntrance = passes.filter(pass => pass.name === 'Lối vào Phủ Tây Hồ');
  assert.equal(phuEntrance.length, id === '5k' ? 0 : 1, 'Lối vào Phủ Tây Hồ hiện ở hai cung qua Quảng Khánh');
  if (id === '15k' || id === 'hm') {
    const [entrance] = phuEntrance;
    const { x, z, yaw } = road.at(entrance.s);
    const side = -(entrance.x - x) * Math.cos(yaw) + (entrance.z - z) * Math.sin(yaw);
    const entranceAt = id === '15k' ? 3949 : 10091;
    const phu = passes.find(pass => pass.name === 'Phủ Tây Hồ');
    assert.ok(Math.abs(entrance.s - entranceAt) < 3 && side > 15 && side < 20,
      'Ngõ 50 mở về phía phải, khoảng 17 m từ tim chạy ở nút');
    assert.ok(phu && phu.dist > 130 && phu.s > entrance.s, 'Ghim Phủ ở khuôn viên bên hồ, lùi sâu sau lối rẽ');
    const [from, to] = id === '15k' ? [3820, 4060] : [9960, 10200];
    for (let s = from; s <= to; s++) {
      for (const d of [-HALF_W - 0.15, HALF_W + 0.15]) {
        const edge = road.at(s, MID + d);
        assert.ok(!inWater(edge.x, edge.z), `${id} · hai mép làn khô qua đoạn Quảng Khánh tại mét ${s}`);
      }
    }
    const at = id === '15k' ? 3000 : 9144;
    const pondSide = road.at(at, MID + 14);
    const houseSide = road.at(at, MID - 14);
    assert.ok(inWater(pondSide.x, pondSide.z) && !inWater(houseSide.x, houseSide.z),
      'Ao nằm bên phải khi chạy về phía Quảng Khánh');
  }
  if (id === 'hm') {
    for (let s = 3504; s <= 3583; s++) {
      const { x, z } = road.at(s);
      assert.ok(contains(roundaboutSurface, x, z) && !roundaboutIslands.some(poly => contains(poly, x, z)),
        'Tim cung HM qua mặt nhựa và đi ngoài các đảo');
    }
  }
  const somerset = passes.filter(pass => pass.name === 'Somerset West Point');
  assert.equal(somerset.length, id === '5k' ? 1 : 0, 'Somerset là mốc tại nút rẽ của 5 km');
  if (id === '5k') {
    const [pass] = somerset;
    const { x, z, yaw } = road.at(pass.s);
    const side = -(pass.x - x) * Math.cos(yaw) + (pass.z - z) * Math.sin(yaw);
    assert.ok(Math.abs(pass.s - 1245) < 5 && side > 24 && side < 28, 'Tòa Somerset ở bên phải trước nút rẽ');
    const panels = frontage.carriageways.filter(([a, b]) => a > 4150 && a < 4250 && b < -13190 && b > -13210);
    assert.equal(panels.length, 1, 'Có phần nhựa rộng hơn trên Xuân Diệu');
    const asphalt = unpack(panels[0]);
    for (const s of [1175, 1245, 1285]) {
      for (const offset of [-3.7, 3.7]) {
        const p = road.at(s, MID + offset);
        assert.ok(contains(asphalt, p.x, p.z), 'Mặt nhựa phủ hai bên làn mô phỏng');
      }
    }
    const groveRow = frontage.land.find(([kind, a, b]) => kind === 1 && a === 3272 && b === -12874);
    assert.ok(groveRow, 'Có khoảnh cây trước Somerset');
    const grove = unpack(groveRow, 1);
    assert.ok(contains(grove, 385, -1250) && !contains(grove, pass.x, pass.z));
    for (let s = 1120; s <= 1295; s++) {
      const p = road.at(s, MID + road.lateral(s) * HALF_W);
      assert.ok(!contains(grove, p.x, p.z), 'Bãi cây dừng trước mép làn chạy');
    }
    const alleyStarts = new Set(['1763,-9967', '2287,-10161', '1106,-9545', '1663,-9773', '1981,-9972']);
    const alleyLand = frontage.land.filter(([, x, z]) => alleyStarts.has(`${x},${z}`));
    const alleyAprons = alleyLand.filter(([kind]) => kind === 5).map(row => unpack(row, 1));
    const alleyGroves = alleyLand.filter(([kind]) => kind === 1).map(row => unpack(row, 1));
    assert.equal(alleyAprons.length, 3, 'Ba khoảng nền lát trước lối vào Đường Tây Hồ');
    assert.equal(alleyGroves.length, 2, 'Hai khoảnh tán chừa khoảng mở về Đặng Thai Mai');
    for (let s = 1510; s <= 1710; s++) {
      const centre = road.at(s);
      assert.ok(!alleyAprons.some(poly => contains(poly, centre.x, centre.z)), 'Tim chạy tách khỏi nền lát');
      for (const offset of [-HALF_W, HALF_W]) {
        const edge = road.at(s, MID + offset);
        assert.ok(!alleyGroves.some(poly => contains(poly, edge.x, edge.z)), 'Cỏ chừa hai mép làn chạy');
      }
    }
    const alleyTrees = [];
    for (let i = 0; i < frontage.trees.length; i += 3) {
      const [x, z] = frontage.trees.slice(i, i + 2).map(n => n / 10);
      if (alleyGroves.some(poly => contains(poly, x, z))) alleyTrees.push([x, z]);
    }
    assert.equal(alleyTrees.length, 11, 'Chỉ thêm cây trong hai khoảnh theo ảnh');
  }
  if (id !== '5k') {
    const pagoda = passes.filter(pass => pass.id === 'hotay-taosach');
    const pagodaVisits = id === 'hm' ? [[1443, 1], [3439, 1], [19654, -1]] : [[13551, -1]];
    assert.equal(pagoda.length, pagodaVisits.length, 'Các lượt qua Chùa Tảo Sách trên hai phố');
    for (const [i, pass] of pagoda.entries()) {
      const [expected, expectedSide] = pagodaVisits[i];
      const p = road.at(pass.s);
      const side = -(pass.x - p.x) * Math.cos(p.yaw) + (pass.z - p.z) * Math.sin(p.yaw);
      assert.ok(Math.abs(pass.s - expected) < 8 && pass.dist > 46 && pass.dist < 55);
      assert.equal(Math.sign(side), expectedSide, 'Chùa đổi phía theo đường và hướng chạy');
    }
    const dragons = passes.filter(pass => pass.id === 'hotay-dragons');
    const visits = id === 'hm' ? [[1359, -1], [19739, 1]] : [[13635, 1]];
    assert.equal(dragons.length, visits.length);
    for (const [i, pass] of dragons.entries()) {
      const [expected, expectedSide] = visits[i];
      const p = road.at(pass.s);
      const side = -(pass.x - p.x) * Math.cos(p.yaw) + (pass.z - p.z) * Math.sin(p.yaw);
      assert.ok(Math.abs(pass.s - expected) < 8 && pass.dist > 21 && pass.dist < 27);
      assert.equal(Math.sign(side), expectedSide, 'Đôi Rồng Sứ nằm về phía hồ theo từng lượt');
    }
  }
  const flowerGarden = passes.filter(p => p.name === 'Thung lũng hoa Hồ Tây');
  assert.equal(flowerGarden.length, 2);
  for (const [i, pass] of flowerGarden.entries()) {
    const point = road.at(pass.s);
    const side = -(pass.x - point.x) * Math.cos(point.yaw) + (pass.z - point.z) * Math.sin(point.yaw);
    assert.ok(Math.abs(pass.s - (i ? road.length - 110 : 110)) < 5 && Math.abs(side) > 24);
    assert.equal(Math.sign(side), i ? 1 : -1, 'Vườn ở bên trái khi xuất phát, bên phải khi về');
  }
  const rows = id === '5k'
    ? [['Đầm sen Hồ Tây', 0.05, 0, 30], ['Hồ Quảng Bá', 0.49, 0, 185], ['Somerset West Point', 1.245, 0, 30]]
    : references;
  for (const [name, km15, kmHm, reach] of rows) {
    const expected = 1000 * (id === 'hm' ? kmHm : km15);
    assert.ok(passes.some((p) => p.name === name && p.dist < reach && Math.abs(p.s - expected) < 220), `${id} · ${name}`);
  }

  assert.equal(data.distance, event.distance);
  assert.ok(Math.abs(data.measured / event.distance - 1) < 0.055);
  assert.equal(RACES[`hotay-${id}-walk`].routeId, id);
  assert.equal(data.widths.length, Math.ceil(data.length / 3) + 1);
  assert.equal(data.route.length, data.widths.length * 2);
  assert.deepEqual(data.features.filter(([, label]) => label.startsWith('CP')).map(([, label]) => label), codes);
  const turns = data.features.filter(([, label]) => label === 'turn');
  assert.equal(turns.length, turnCount);
  for (const [s] of turns) assert.ok(Math.abs(road.yaw[s + 10] - road.yaw[s - 10]) > 2.45, `${id} · quay đầu ở ${s}`);
  if (id === '5k') {
    const street = (s) => data.streets.findLast(([at]) => at <= s)?.[1];
    const corner = 393; // từ Sen Hồ Tây vào ngõ 52
    const turn = road.yaw[corner + 15] - road.yaw[corner - 15];
    const cues = [{ s: corner, turn }, ...turns.map(([s, kind]) => ({ s, kind }))];
    assert.match(turnGuideAt(cues, corner - 45, 1, street).text, /45 m · Rẽ phải vào Ngõ 52/);
    assert.match(turnGuideAt(cues, corner + 45, -1, street).text, /45 m · Rẽ trái vào Đường Sen Hồ Tây/);
    assert.equal(turnGuideAt(cues, corner - 181, 1, street), null);
    for (const [s] of turns) {
      for (const direction of [-1, 1]) {
        assert.deepEqual(turnGuideAt(cues, s - 25 * direction, direction, street), { kind: 'turn', text: '↶ 25 m · Quay đầu' });
      }
    }
  }
  for (const [km, close] of event.cots) {
    const p = road.progressAt(km * 1000);
    assert.notEqual(p, null);
    const marker = { ...road.at(p), p, kind: 'cut', name: 'Chốt giờ', close };
    for (const direction of [-1, 1]) {
      const s = p - 25 * direction;
      const at = road.at(s);
      const player = { ...at, progress: s, back: direction < 0, head: at.yaw + (direction < 0 ? Math.PI : 0) };
      assert.ok(guideAt([marker], player)?.detail.includes(close));
    }
  }

  let greatestStep = 0;
  let farthestFromRoad = 0;
  for (let s = 0; s <= road.length; s++) {
    const { x, z, yaw } = road.at(s);
    assert.ok([x, z, yaw, road.bend(s)].every(Number.isFinite), `${id} · mét ${s}`);
    if (s) greatestStep = Math.max(greatestStep, Math.hypot(x - road.x[s - 1], z - road.z[s - 1]));
    farthestFromRoad = Math.max(farthestFromRoad, distToRoad(x, z));
    const half = road.lateral(s) * HALF_W;
    let minHalf = 1.79;
    if (id === '5k' && s >= 3660 && s <= 3699) minHalf = 1.09;
    if (finalBank && s >= finalBank.taper[0] && s <= finalBank.taper[1]) minHalf = 1.39;
    assert.ok(half >= minHalf && half <= 5.01, `${id} · nửa bề rộng hợp lệ tại mét ${s}`);
    for (const side of [-1, 1]) {
      const edge = road.at(s, MID + side * HALF_W);
      assert.ok(Math.abs(Math.hypot(edge.x - x, edge.z - z) - half) < 0.001);
    }
  }
  assert.ok(greatestStep < 1.3, `${id}: ${greatestStep} m giữa hai mẫu`);
  assert.ok(farthestFromRoad < 8, `${id}: ${farthestFromRoad} m tới tim đường OSM`);
  console.log(`${id} · ${rows.length} địa danh, ${turnCount} điểm quay đầu, ${codes.length} lượt qua trạm, ${event.cots.length} chốt giờ. Quét ${road.n} mẫu, lệch tim đường tối đa ${farthestFromRoad.toFixed(1)} m.`);
}
