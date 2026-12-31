"""Mặt phố Lý Thái Tổ giữa Huyền Quang và chỗ quay theo GPX 2027.

Các điểm (u, v) đọc trên ảnh Esri z18 đã xoay theo trục phố. u tăng về Ngã 6,
v dương về phía công viên. Đối chiếu mặt bằng với OSM và flycam tháng 9/2026.
Chỉ lưu hình học giản lược, vị trí gốc cây và kích thước vật liệu là ước lượng.
"""

from math import cos, pi, sin


def xy(u, v):
    return (-73.2 + 0.4568 * u + 0.3184 * v, 834.4 - 0.3166 * u + 0.4543 * v)


def box(u0, v0, u1, v1):
    return [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]


def oval(u, v, a, b, petals=0, points=32, angle=0):
    coast = []
    for i in range(points):
        t = i * 2 * pi / points
        r = 1 + 0.17 * cos(t * petals) if petals else 1
        x, y = a * cos(t) * r, b * sin(t) * r
        coast.append((u + x * cos(angle) - y * sin(angle), v + x * sin(angle) + y * cos(angle)))
    return coast


def add_scene(data, pack):
    def packed(points, tol=0.08):
        return pack([xy(*p) for p in points], tol)

    # Ảnh sau khánh thành cho thấy vạch vàng trên nhựa trước công viên. Dải cây
    # còn thấy trên Esri ở phía đông bắc, chừa lối ngang và vị trí GPX quay.
    road = [(18, -29), (282, -29), (553, -30), (730, -29), (970, -27),
            (970, 30), (850, 30), (733, 31), (556, 34), (288, 32.5), (18, 34)]
    data.setdefault("carriageways", []).append(packed(road))
    data["lanePaint"] = [packed([(40, v), (532, v)]) for v in (-21, -14, -7, 8, 15, 22)]
    for start, end in [(594, 744), (936, 1125)]:
        island = [(start, 0), (start + 5, -3), (end - 5, -3), (end, 0),
                  (end - 5, 3), (start + 5, 3)]
        data["medians"].append([3] + packed(island))

    # Hai phía vẫn mở ở lối nối, tiền sảnh và ngã rẽ. Giữ vạch OSM tại Huyền Quang.
    for start, end, lateral in [
        (42, 266, -36), (291, 398, -36), (421, 545, -36),
        (590, 720, -37), (742, 835, -37), (867, 921, -36),
        (47, 169, 38), (189, 397, 37), (431, 539, 39),
        (593, 714, 38), (738, 843, 37), (861, 962, 36),
    ]:
        data["walkways"].append([36] + packed([(start, lateral), (end, lateral)]))
    data["crosswalks"].append(packed([(537, -31), (538, 34)]))

    # Các mảng chính từ ảnh thẳng trên cao: sân sự kiện phía Huyền Quang,
    # trục song song mặt phố, sân Kết đoàn và hồ sen đặt đền theo trục đài tưởng niệm.
    for surface, outline in [
        (6, [(38, 141), (118, 123), (204, 125), (277, 137), (353, 125), (432, 124), (546, 139),
             (545, 123), (432, 108), (353, 109), (277, 119), (204, 108), (118, 107), (38, 124)]),
        (5, box(129, 43, 186, 115)), (5, box(392, 43, 459, 133)),
        (5, box(83, 46, 92, 113)), (5, box(186, 46, 196, 113)),
        (5, box(311, 47, 325, 119)), (5, box(474, 48, 486, 120)),
        (5, oval(155, 199, 89, 76)),
        (6, oval(424, 148, 35, 23)), (5, oval(424, 148, 46, 32)),
        (9, oval(425, 232, 39, 37, petals=8, points=64)),
        (5, box(419, 170, 431, 227)), (5, box(410, -186, 435, -33)),
    ]:
        data["land"].append([surface] + packed(outline))
    for i in (1, 2, 3, 4, 6, 7, 8, 9):
        t = i * (2 * pi / 10)
        data["land"].append([10] + packed(oval(155 + cos(t) * 59, 199 + sin(t) * 47, 16, 20, points=14, angle=t)))
    for path in [
        [(232, 154), (254, 153), (279, 168), (297, 184), (313, 183), (321, 149), (341, 119)],
        [(297, 184), (282, 209), (255, 219), (236, 221)],
        [(313, 183), (316, 220), (310, 256), (288, 275), (265, 282)],
        [(469, 120), (501, 143), (519, 175), (527, 211), (530, 249), (546, 271)],
    ]:
        data["walkways"].append([30] + packed(path))

    # Mặt bằng Việt Long và hai tháp Phoenix theo OSM. Hai tháp Lotus Central,
    # khối đế, tòa phía Agribank và dãy mái ngắn theo ảnh thẳng từ trên cao.
    for levels, style, wall, roof, outline in [
        (6, 2, 2, 8, [(40, -64), (63, -64), (63, -69), (112, -69), (112, -65), (258, -64),
                      (259, -111), (112, -112), (112, -105), (65, -106), (65, -112), (41, -112)]),
        (18, 7, 2, 8, box(47, -104, 118, -71)),
        (4, 2, 2, 8, box(602, -99, 705, -56)),
        (15, 7, 2, 8, box(607, -97, 648, -62)), (15, 7, 2, 8, box(653, -97, 702, -62)),
        (9, 4, 3, 8, box(758, -93, 822, -57)),
        (25, 7, 2, 8, [(728, 77), (847, 77), (846, 104), (732, 104), (731, 110), (718, 110), (718, 77)]),
        (29, 7, 2, 8, [(758, 129), (786, 122), (805, 130), (825, 146), (834, 146),
                       (834, 124), (846, 124), (846, 182), (818, 182), (758, 142)]),
        (2, 3, 3, 4, [(593, 66), (680, 66), (680, 96), (593, 94)]),
        (3, 0, 4, 1, [(593, 135), (617, 136), (614, 160), (592, 159)]),
        (3, 0, 2, 2, [(627, 133), (640, 139), (628, 170), (616, 164)]),
        (3, 0, 1, 1, [(643, 138), (656, 143), (645, 172), (632, 166)]),
        (4, 0, 2, 1, [(658, 142), (674, 148), (662, 176), (648, 171)]),
        (1, 6, 6, 1, box(62, 272, 103, 284)), (1, 6, 6, 1, box(211, 273, 250, 285)),
        (1, 6, 6, 1, box(322, 66, 335, 98)), (1, 6, 6, 1, box(507, 64, 518, 95)),
    ]:
        data["blocks"].append([levels, style, wall, roof] + packed(outline))

    for u, v, kind in [
        (49, 34, 2), (83, 35, 1), (113, 34, 2), (146, 34, 1), (203, 34, 1),
        (235, 35, 2), (273, 36, 1), (303, 35, 2), (343, 35, 1), (372, 34, 1),
        (473, 35, 1), (501, 35, 2), (525, 36, 1),
        (67, -40, 2), (102, -42, 1), (153, -43, 1), (184, -42, 1), (214, -43, 2),
        (245, -42, 1), (313, -48, 1), (339, -48, 0), (370, -46, 1),
        (447, -46, 1), (481, -47, 1), (513, -49, 0),
        (302, -82, 0), (322, -100, 0), (479, -87, 0), (519, -104, 0),
        (614, -40, 2), (641, -41, 1), (681, -41, 1), (699, -42, 2),
        (614, 46, 1), (638, 45, 1), (661, 46, 1), (691, 45, 2),
        (871, 40, 1), (903, 43, 0), (929, 41, 1), (952, 45, 1),
    ]:
        x, z = xy(u, v)
        data["trees"].extend([round(x * 10), round(z * 10), kind])

    for ident, name, u, v, yaw, reach in [
        ("bac-ho", "Đền thờ Bác Hồ", 425, 232, -2.53, 140),
        ("", "Công viên Văn Miếu", 155, 115, 0, 100),
        ("van-mieu-memorial", "Đài tưởng niệm Anh hùng Liệt sĩ", 425, -190, 0.61, 135),
    ]:
        x, z = xy(u, v)
        data["marks"].append([ident, name, round(x, 1), round(z, 1), yaw, reach])
