import argparse
import collections
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "public" / "hotay"

# Giữ các dạng đất đã được ghi nhận gần đường chạy. Sân lát và sân thể thao có
# vật liệu riêng. Các khu dân cư vẫn là đất đô thị, có nhà theo mặt bằng riêng.
LAND = {
    "residential": 11, "commercial": 11, "retail": 11,
    "farmland": 2, "allotments": 2, "orchard": 1, "greenfield": 3,
    "flowerbed": 10, "grass": 10, "meadow": 10,
}
BARRIERS = {"wall": 2, "fence": 3, "railing": 3}
SIZE = 24
THANH_NIEN_NORTHBOUND = (1564297942, 28190348, 1564297946, 1564297945, 1259560430)
THANH_NIEN_SOUTHBOUND = (1564297944, 1564297947, 1564297948, 196230406, 1564297949)
THANH_NIEN_CROSSINGS = (706522564, 707946994)
THANH_NIEN_OPENINGS = (*THANH_NIEN_CROSSINGS, 1218673091, 1596794877)
THANH_NIEN_DIVIDER = 4
TRAFFIC_ISLAND = 3
# Hai tim cự ly 15 km và HM đổi lượt đường tại đây trong bản đồ mô phỏng.
THANH_NIEN_COURSE_PASS = (1534.2, 1001.5)
QUANG_AN_HOARDING = 6

# Phố Nguyễn Long giữa cổng giải và chỗ hai tim OSM nhập một
# (1237224915, 1285819770, 1285819772). Mặt nhựa nối liền trong ảnh Esri.
SEN_START_ASPHALT = (
    (-328.6, -2112.1), (-292.6, -2069.2), (-254.4, -2023.6),
    (-259.0, -2024.6), (-296.3, -2065.9), (-322.9, -2095.3), (-333.9, -2108.0),
)
# Mép lát ước lượng từ ảnh Esri, từ góc Nhật Chiêu tới trước ngõ 52 Tô Ngọc Vân.
SEN_SHORE = (
    (-235.1, -1992.9), (-229.5, -1989.1), (-216.7, -1970.0),
    (-194.4, -1935.7), (-172.8, -1901.1), (-158.1, -1877.2),
    (-151.9, -1867.5), (-144.2, -1862.3), (-133.7, -1858.5),
    (-111.1, -1853.0), (-88.5, -1847.4), (-77.3, -1845.0),
)
# Khoảng lát trước cổng và sân, luống đất và sân cát trong ranh vườn OSM 194445558.
SEN_GARDEN_LAND = (
    (5, ((-255.0, -2030.0), (-246.6, -2028.2), (-238.3, -2017.8), (-230.2, -2012.0),
         (-230.2, -2007.8), (-236.2, -2005.7), (-248.4, -2015.8), (-254.3, -2023.7))),
    (5, ((-208.6, -2016.5), (-198.9, -2001.2), (-199.6, -1997.1),
         (-206.6, -1991.5), (-218.7, -2007.5), (-217.0, -2014.0))),
    (4, ((-176.6, -1999.5), (-171.7, -1997.4), (-158.8, -1984.2), (-153.3, -1971.1),
         (-145.9, -1958.3), (-152.6, -1952.0), (-165.1, -1965.9), (-171.7, -1981.8), (-179.7, -1992.6))),
    (8, ((-120.9, -1926.0), (-113.9, -1929.9), (-104.5, -1928.8), (-93.7, -1932.3),
         (-90.5, -1925.4), (-91.2, -1913.2), (-88.1, -1907.3), (-93.3, -1899.7),
         (-104.5, -1900.1), (-111.1, -1909.1), (-118.4, -1912.9))),
)
SEN_GARDEN_TREES = (
    (-295.4, -2082.6, 0), (-282.5, -2066.0, 0), (-272.4, -2053.8, 1),
    (-261.6, -2044.8, 0), (-220.5, -2000.5, 1), (-205.9, -1981.1, 1),
    (-188.1, -1956.2, 1), (-174.2, -1939.2, 0), (-154.6, -1907.3, 1),
    (-149.8, -1893.8, 1), (-142.1, -1883.8, 2),
)
# Hai đoạn mép lát ở khúc cong Công viên nước. Điểm đầu và cuối nối vào
# mép hè hiện có trên bờ OSM 9635863, đường cong giữa đọc từ ảnh Esri.
NHAT_CHIEU_SHORE = (
    (
        ((-422.6, -1841.0), (-433.6, -1832.9), (-445.6, -1822.6), (-457.6, -1812.4),
         (-470.7, -1800.7), (-475.7, -1793.5), (-479.4, -1787.0)),
        ((-423.2, -1841.9), (-480.8, -1787.6)),
    ),
    (
        ((-502.4, -1767.5), (-510.2, -1765.8), (-518.3, -1765.5), (-525.0, -1766.9),
         (-531.1, -1769.4), (-536.2, -1772.7), (-541.0, -1778.3)),
        ((-502.5, -1768.7), (-539.9, -1779.8)),
    ),
)
NHAT_CHIEU_PARK_LAND = (
    ((-465.9, -1822.6), (-464.0, -1820.9), (-471.5, -1813.7), (-479.9, -1804.6),
     (-485.4, -1800.7), (-488.8, -1801.8), (-483.5, -1808.2), (-477.1, -1810.7)),
    ((-502.4, -1793.2), (-499.1, -1794.6), (-496.9, -1793.2), (-499.4, -1788.3),
     (-501.0, -1784.4), (-504.1, -1782.4), (-507.2, -1784.1)),
)
NHAT_CHIEU_PARK_TREES = (
    (-457.9, -1837.6, 0), (-465.1, -1830.9, 1), (-471.8, -1824.5, 1), (-477.6, -1818.2, 0),
    (-485.2, -1812.1, 1), (-493.0, -1804.6, 0), (-512.8, -1779.4, 2), (-523.3, -1779.2, 2),
)

# Hai khoảnh cây giữa các nhánh OSM 1558259860 và 156295844,
# chừa mặt đường mở ngay miệng ngã ba trong ảnh Esri.
QUANG_BA_FORK_GROVES = (
    ((-59.4, -1844.2), (-51.6, -1831.8), (-42.7, -1811.8), (-34.9, -1792.1),
     (-25.1, -1770.5), (-17.6, -1753.6), (-20.4, -1748.6), (-27.6, -1752.5),
     (-34.6, -1761.7), (-40.4, -1775.8), (-47.7, -1794.3), (-53.8, -1814.9), (-59.7, -1831.2)),
    ((-64.1, -1867.2), (-59.7, -1870.0), (-56.0, -1865.3),
     (-59.1, -1860.6), (-63.9, -1859.2), (-67.8, -1862.5)),
)
QUANG_BA_FORK_TREES = (
    (-60.5, -1866.4, 1), (-59.1, -1835.1, 2), (-51.3, -1820.4, 1), (-45.7, -1807.4, 1),
    (-41.8, -1794.1, 0), (-39.9, -1782.7, 1), (-30.7, -1767.5, 0), (-24.6, -1752.5, 1),
)
# Mặt bằng Overture phủ sát tim Quảng Bá ở ba nhà. Gọt cạnh phía đường
# theo lề mô phỏng, giữ các cạnh còn lại và khoảng hở giữa từng nhà.
QUANG_BA_FORK_FACADES = {
    (-340, -17445): ((-30.9, -1738.3), (-30.8, -1738.1), (-21.8, -1742.6), (-25.0, -1749.0), (-30.9, -1746.0)),
    (-125, -17175): ((-27.1, -1717.0), (-24.2, -1713.3), (-12.5, -1717.5), (-14.3, -1722.5), (-27.4, -1717.8)),
    (-248, -17133): ((-20.2, -1708.2), (-7.6, -1711.6), (-9.2, -1717.5), (-24.3, -1713.4)),
}
# Cạnh nhà sát tim tại ngõ 52 và Tô Ngọc Vân. Giữ các mặt quay vào trong xóm
# theo Overture và chừa bề rộng đường đang mô phỏng.
TO_NGOC_VAN_FACADES = {
    (2287, -14312): ((229.5, -1431.5), (239.2, -1435.5), (237.3, -1440.1), (227.8, -1436.2)),
    (2354, -13923): ((242.6, -1397.4), (238.7, -1401.5), (232.2, -1396.9), (235.4, -1392.3)),
    (2633, -13811): ((254.5, -1386.8), (250.2, -1382.9), (259.4, -1373.0), (253.8, -1367.9),
                    (264.8, -1356.1), (269.2, -1360.1), (263.3, -1366.4), (271.1, -1373.6)),
}
# Bờ cây Hồ Quảng Bá và mép dãy mái sáng đối diện trong ngõ 52.
# Mặt bằng mái đọc từ Esri. Mép tường lùi vào trong mái để chừa lòng ngõ
# và lối có mái che OSM 706440771 ở đầu dãy.
TO_NGOC_VAN_LAKE_GROVE = (
    (16.5, -1707.3), (26.4, -1696.7), (40.5, -1680.3), (57.9, -1660.1),
    (76.3, -1638.4), (88.0, -1629.0), (94.8, -1630.0), (80.8, -1641.1),
    (63.0, -1662.6), (45.4, -1683.4), (30.2, -1700.9), (20.1, -1711.5),
)
TO_NGOC_VAN_LAKE_TREES = (
    (20.8, -1707.4, 1), (30.2, -1695.0, 1), (42.4, -1681.5, 2),
    (51.3, -1670.2, 1), (65.0, -1654.9, 1), (77.6, -1639.4, 0),
    (88.8, -1631.9, 1), (107.0, -1611.9, 1), (120.4, -1611.6, 0),
)
TO_NGOC_VAN_LOW_ROOF = ((23.0, -1667.0), (32.1, -1673.2), (60.9, -1640.5), (51.7, -1633.0))
# Hai góc vỉa hè Xuân Diệu định vị bằng ảnh Esri và ảnh nhìn vào Tô Ngọc Vân năm 2024.
XUAN_DIEU_CORNER_PAVING = (
    ((402.6, -1334.1), (411.0, -1333.6), (418.8, -1330.8),
     (419.3, -1325.3), (411.5, -1325.8), (403.2, -1327.5)),
    ((408.7, -1319.7), (418.8, -1318.6), (424.3, -1313.6), (424.9, -1306.4),
     (419.9, -1307.0), (414.3, -1312.0), (407.1, -1313.1)),
)
# Phần nhựa đọc từ ảnh Esri dọc OSM 1258535174, qua miệng Đường Tây Hồ.
# Vuốt hai đầu về bề rộng của lớp đường hiện có.
XUAN_DIEU_ASPHALT = (
    (418.5, -1320.1), (422.5, -1294.0), (434.7, -1235.0), (436.2, -1229.2),
    (448.5, -1189.2), (454.9, -1170.8), (462.9, -1157.1), (468.0, -1148.1),
    (478.1, -1134.9), (486.7, -1127.7), (491.3, -1131.9), (485.1, -1140.5),
    (476.8, -1153.7), (472.1, -1162.3), (464.5, -1175.2), (458.5, -1192.4),
    (446.2, -1232.2), (444.7, -1237.2), (431.5, -1296.0), (424.3, -1321.3),
)
# Sân và hè sát Somerset, cùng hai mảng lát sau khi rẽ vào Đường Tây Hồ.
# Chừa miệng Ngõ 5 và Ngõ 11 ở phía đối diện. Mép hè khuất tán là ước lượng.
SOMERSET_PAVING = (
    ((438.1, -1217.4), (448.5, -1189.2), (454.9, -1170.8), (462.9, -1157.1),
     (457.8, -1147.0), (449.9, -1146.8), (446.3, -1154.4), (449.3, -1156.2),
     (437.3, -1176.2), (444.0, -1180.0), (430.7, -1201.7), (433.8, -1208.8)),
    ((454.3, -1144.0), (425.0, -1128.6), (404.7, -1118.3), (405.8, -1115.0),
     (426.6, -1125.2), (456.0, -1140.9)),
    ((389.7, -1110.9), (373.0, -1102.2), (361.7, -1097.2), (362.8, -1094.9),
     (374.5, -1100.1), (390.9, -1108.4)),
)
# Khoảng tán phía bắc Somerset. Dừng nền xanh trước các mái và lối vào phố.
SOMERSET_GROVE = (
    (327.2, -1287.4), (362.8, -1295.5), (393.0, -1290.8), (398.7, -1279.2),
    (408.7, -1275.1), (421.9, -1260.7), (426.7, -1237.9), (409.4, -1235.1),
    (398.7, -1226.9), (390.8, -1211.3), (387.3, -1200.0), (369.7, -1185.0),
    (355.5, -1186.2), (338.6, -1200.3), (324.4, -1220.4), (310.9, -1234.8),
    (308.0, -1252.6), (313.4, -1273.9),
)
SOMERSET_TREES = (
    (320.9, -1271.4, 0), (319.0, -1246.6, 0), (331.3, -1236.6, 1), (337.0, -1224.4, 0),
    (344.5, -1207.2, 1), (353.3, -1199.4, 0), (364.4, -1194.1, 1), (376.0, -1195.3, 0),
    (374.4, -1216.9, 1), (366.9, -1236.9, 0), (358.7, -1225.7, 1), (352.4, -1245.1, 0),
    (338.6, -1252.6, 1), (350.5, -1269.2, 0), (365.0, -1277.6, 1), (380.1, -1270.1, 0),
    (390.2, -1262.9, 1), (399.9, -1256.4, 0), (410.0, -1249.5, 0), (417.2, -1241.6, 1),
    (401.5, -1238.5, 0), (385.1, -1239.4, 1), (391.1, -1226.3, 0), (453.1, -1156.6, 1),
)
# Sân lát hai phía nhà chùa. Biên sân và gốc cây theo ảnh trên cao,
# đối chiếu hướng cổng nhìn ra Lạc Long Quân và tháp chuông nhìn ra Hồ Tây.
TAO_SACH_COURTYARDS = (
    ((-1100.7, -1369.5), (-1097.4, -1379.0), (-1086.2, -1381.7), (-1075.5, -1375.7),
     (-1076.5, -1350.4), (-1083.4, -1346.3), (-1096.5, -1349.4), (-1103.6, -1358.8)),
    ((-1060.1, -1373.1), (-1040.6, -1373.7), (-1034.1, -1355.8), (-1026.3, -1354.0),
     (-1030.9, -1342.6), (-1040.7, -1331.8), (-1057.8, -1334.7), (-1056.6, -1346.0)),
)
TAO_SACH_TREES = (
    (-1095.2, -1374.4, 0), (-1082.3, -1380.5, 1), (-1076.8, -1367.9, 1),
    (-1089.8, -1356.4, 0), (-1083.2, -1348.8, 0), (-1053.4, -1368.8, 1),
    (-1040.1, -1364.6, 1), (-1045.8, -1354.3, 1), (-1061.2, -1341.6, 1),
)
# Dải cây thấp sát kè và khoảnh đất mở phía trong khúc cong CP4 trên ảnh Esri.
# Chừa mép đường và lối tới hai bàn mô phỏng.
QUANG_BA_CP4_LAND = (
    (1, ((28.9, -1471.3), (44.3, -1478.8), (56.2, -1486.8), (64.6, -1496.2),
         (69.6, -1507.0), (73.0, -1519.2), (76.9, -1517.3), (73.8, -1506.8),
         (69.9, -1496.2), (62.7, -1485.7), (56.8, -1477.7), (49.0, -1473.2),
         (34.5, -1465.5), (25.6, -1461.3), (25.0, -1467.7))),
    (4, ((70.5, -1483.5), (76.3, -1482.4), (82.4, -1479.6), (83.8, -1475.2),
         (81.0, -1469.9), (74.4, -1475.2), (69.3, -1475.4), (67.9, -1479.9))),
)
# Lề sáng màu phía khách sạn, bên phải khi chạy lên điểm quay đầu qua CP12.
# Mép ngoài khuất dưới tán, giữ các khoảng cỏ và lối vào ngõ 94.
QUANG_BA_CP12_PAVING = (
    (-149.5, -1315.4), (-138.6, -1319.6), (-131.1, -1322.3), (-124.1, -1324.9),
    (-123.3, -1322.8), (-130.3, -1318.2), (-138.5, -1315.3), (-147.3, -1311.6),
)

# Bờ cỏ theo ranh OSM 1558123220, lối dạo đan gạch hẹp theo ảnh
# VietnamPlus tháng 5/2023 và tim 1296817483 + 1472332722.
THUY_SU_EMBANKMENT = (
    (-238.2, -1089.9), (-244.6, -1096.9), (-249.3, -1081.9),
    (-224.8, -910.8), (-216.8, -915.7), (-241.1, -1080.0),
)
THUY_SU_WALK = (
    (-242.0, -1095.6), (-242.2, -1092.9), (-244.2, -1084.9), (-245.1, -1081.5),
    (-245.0, -1075.0), (-243.9, -1065.5), (-221.8, -919.4), (-220.6, -911.9), (-219.4, -904.6),
)
# Lối xuống bờ cỏ và dải paver xuyên cỏ, theo OSM 1469089115 + 1469089117.
# Các lối lát phía công viên nối với trục OSM 1450036325 ở bờ đông ao.
QUANG_KHANH_WALKS = (
    (1.2, ((-191.0, -761.3), (-193.7, -755.3), (-177.6, -649.3))),
    (2.0, ((-117.9, -744.0), (-114.9, -728.5), (-113.0, -718.8), (-109.2, -701.0),
           (-106.6, -688.6), (-105.8, -684.1))),
    (1.4, ((-114.9, -728.5), (-111.1, -727.3), (-105.3, -723.6), (-101.0, -717.5),
           (-98.8, -710.6), (-99.9, -699.5), (-100.3, -697.0), (-106.6, -688.6))),
    (1.3, ((-113.0, -718.8), (-107.6, -714.6), (-104.3, -708.3), (-103.6, -706.7), (-99.9, -699.5))),
    (1.3, ((-109.2, -701.0), (-104.3, -708.3), (-101.3, -716.7), (-101.0, -717.5))),
    (1.2, ((-98.8, -710.6), (-93.7, -715.9))),
    (1.2, ((-99.9, -699.5), (-91.4, -703.5))),
    # Lối đi sát kè (1178261599) và lối xuống đối diện số 11 (1469089116).
    (1.6, ((-105.8, -684.1), (-151.5, -661.5), (-175.5, -645.1), (-185.0, -638.6))),
    (1.3, ((-175.5, -645.1), (-177.6, -649.3))),
)
QUANG_KHANH_BEND_GROVE = (
    (-228.3, -582.7, 2), (-221.3, -585.2, 1), (-231.0, -573.0, 1), (-214.6, -581.6, 2),
)
# Cụm tán phía dãy nhà qua Xóm Chùa, theo Esri z19. Chừa miệng ngõ OSM 1513317487.
QUANG_KHANH_XOM_CHUA_TREES = (
    (-344.2, -491.3, 1), (-344.2, -482.7, 0), (-341.7, -474.1, 1), (-347.8, -464.4, 0),
    (-355.0, -456.6, 1), (-362.8, -450.3, 1), (-363.1, -442.2, 0), (-361.4, -435.0, 1),
    (-360.6, -412.8, 0), (-359.2, -398.7, 1), (-354.5, -387.6, 0), (-350.6, -358.8, 1),
    (-345.0, -350.8, 0), (-341.1, -340.8, 1),
)
# Dải cỏ hẹp giữa đường và đất công trình, chừa phần đất mở đầu phía nam.
QUANG_KHANH_SOUTH_VERGE = (
    (-336.9, -290.1), (-330.8, -278.7), (-323.0, -259.6), (-313.8, -236.9),
    (-304.3, -213.9), (-299.0, -197.8), (-290.9, -194.2), (-284.3, -198.1),
    (-287.6, -209.5), (-295.4, -229.7), (-304.6, -249.1), (-313.2, -267.4),
    (-319.9, -282.1), (-328.3, -290.4),
)
QUANG_KHANH_SOUTH_TREES = (
    (-335.5, -316.1, 0), (-331.4, -303.1, 0), (-322.4, -293.1, 1),
    (-312.7, -272.4, 0), (-297.4, -238.8, 1), (-286.2, -221.7, 1),
    (-272.0, -194.8, 0), (-275.1, -174.3, 0), (-266.4, -154.3, 1),
)
# Mép ngoài Đầm Trị ở khúc rẽ Phố Quảng Khánh, trong ranh OSM 196084608.
# Ảnh Esri chỉ thấy tán và nền ở ba mặt bằng cũ sát góc.
QUANG_KHANH_CORNER_OLD_BLOCKS = {(-1669, -995), (-1542, -1031), (-1554, -1119)}
QUANG_KHANH_CORNER_VERGES = (
    ((-213.8, -105.3), (-206.0, -106.7), (-200.9, -106.7), (-196.5, -104.2),
     (-194.3, -97.8), (-196.8, -92.8), (-203.7, -89.5), (-208.7, -88.9), (-213.8, -95.6)),
    ((-124.3, -47.4), (-117.6, -53.7), (-105.4, -41.8), (-99.8, -35.7),
     (-109.8, -27.4), (-115.0, -30.5), (-120.0, -40.0)),
)
QUANG_KHANH_CORNER_TREES = (
    (-256.7, -111.4, 0), (-233.3, -109.7, 1), (-225.5, -106.7, 0), (-207.9, -105.3, 1),
    (-199.0, -101.1, 0), (-192.0, -122.2, 0), (-175.6, -123.3, 1), (-164.7, -108.0, 0),
    (-157.5, -115.5, 1), (-117.6, -53.7, 0), (-105.4, -41.8, 1),
)
QUANG_KHANH_PARK_PAVING = (
    ((-90.2, -717.4), (-87.3, -716.4), (-85.6, -713.0), (-86.6, -710.1),
     (-90.1, -708.3), (-92.7, -709.1), (-94.8, -713.1), (-93.7, -715.9)),
    ((-87.9, -705.0), (-83.8, -703.9), (-81.5, -699.5), (-82.6, -695.8),
     (-86.4, -693.4), (-90.6, -694.4), (-93.2, -698.3), (-91.4, -703.5)),
)
# Ba mặt bằng cũ đè lên các sân tròn OSM 1558105856 và 1558105859.
QUANG_KHANH_PARK_OLD_BLOCKS = {(-899, -7142), (-902, -6937), (-860, -6970)}

# Bốn footprint nhỏ cũ lấn vào mặt nhựa từ lối rẽ Đường Tây Hồ tới lượt quay
# đầu thứ nhất. Ảnh Esri và tim OSM 675058195 cho thấy dải mặt đường thông.
QUANG_BA_TURN_OLD_BLOCKS = {(-247, -9949), (-846, -9717), (-1320, -9440), (-1578, -9276)}
# Khối nhỏ ở mép nhựa sau lối rẽ Đường Tây Hồ trên lượt chạy về.
QUANG_BA_RETURN_OLD_BLOCKS = {(466, -10488)}
QUANG_BA_TURN_PAVING = (
    ((-114.7, -955.7), (-104.4, -961.5), (-99.4, -958.2), (-110.0, -952.1)),
    ((-150.5, -935.7), (-137.1, -942.6), (-133.5, -939.0), (-147.4, -931.3)),
)
# Mép công viên theo OSM 196085431. Cụm tán theo Esri z19, chừa sân tròn và các lối tỏa ra.
QUANG_BA_RETURN_PARK = (
    (48.5, -1153.6), (120.0, -1151.8), (134.0, -1124.6), (131.2, -1110.2),
    (121.1, -1100.3), (31.6, -1050.3), (22.1, -1049.2), (50.1, -1113.6),
)
QUANG_BA_RETURN_TREES = (
    (60.7, -1073.1, 1), (70.7, -1079.5, 0), (78.8, -1083.1, 1), (88.6, -1088.9, 0),
    (95.3, -1093.6, 1), (110.3, -1099.5, 0), (118.9, -1106.4, 1), (124.2, -1115.0, 0),
    (126.7, -1123.3, 1), (126.2, -1134.1, 0), (119.8, -1141.0, 1), (107.8, -1145.2, 0),
    (95.3, -1145.5, 1), (79.1, -1146.3, 0), (67.1, -1145.7, 1), (59.0, -1138.5, 0),
    (63.5, -1129.1, 1), (69.3, -1122.2, 0), (107.0, -1126.1, 1), (112.3, -1119.1, 0),
)
# Đường dạo công viên 480826766 và lối từ phố tới bờ 480826765.
# Đầu lối tới hồ nối vào hè hiện có ở phía trong lan can.
QUANG_BA_RETURN_WALKS = (
    (1.8, ((23.4, -1038.7), (54.6, -1114.8), (55.8, -1153.5))),
    (1.6, ((80.6, -1114.8), (54.6, -1114.8))),
    (1.4, ((-97.9, -1109.8), (-95.5, -1105.6), (-94.6, -1103.2))),
)
# Lối đất OSM 1472332721, tới đầu bờ nhỏ 1296817483. Dừng trước mép kè.
QUANG_BA_BANK_PATH = (
    (-243.3, -1115.5), (-241.9, -1115.2), (-241.1, -1100.3), (-241.3, -1096.1),
    (-242.7, -1096.1), (-242.5, -1100.0), (-242.9, -1104.7),
)
# Tán và khoảng cỏ phía nhà, theo Esri z19 ở khúc cong trước cột km 3.
QUANG_BA_KM3_VERGE = (
    (-269.2, -1128.8), (-258.1, -1127.2), (-245.0, -1133.0), (-229.4, -1128.8),
    (-215.4, -1126.6), (-200.9, -1121.3), (-191.5, -1112.5), (-197.3, -1106.4),
    (-204.6, -1112.2), (-217.1, -1116.9), (-230.2, -1118.6), (-247.8, -1118.9),
    (-258.6, -1119.1), (-268.1, -1123.0),
)
QUANG_BA_KM3_TREES = (
    (-279.2, -1149.6, 1), (-278.4, -1144.6, 0), (-275.1, -1139.1, 1), (-272.0, -1132.4, 0),
    (-223.0, -1123.0, 1), (-210.7, -1120.2, 0), (-192.6, -1113.6, 1), (-176.4, -1106.9, 0),
    (-173.1, -1096.1, 0), (-163.6, -1099.5, 1), (-159.4, -1109.2, 0),
    (-234.4, -1098.9, 0), (-215.4, -1104.4, 1),
)
# Gọt phần cạnh Overture lấn làn giữa hai mái ngói, giữ hai đầu hồi bên phía nhà.
QUANG_BA_RETURN_TILE_KEY = (1220, -10910)
QUANG_BA_RETURN_TILE_FACADE = (
    (122.4, -1089.3), (123.9, -1086.8), (127.8, -1088.5), (131.8, -1079.3),
    (142.8, -1084.2), (141.9, -1086.2), (150.6, -1090.0), (147.4, -1097.2), (133.0, -1090.8),
)
# Hè và lan can trên bờ bắc ao, thấy trong ảnh Tiền Phong tháng 10/2025.
# Đầu phía tây chừa khoảng mở tới lối xuống. Biên lát đọc theo ảnh Esri.
QUANG_KHANH_POND_PAVING = (
    (-183.0, -754.2), (-154.5, -747.7), (-122.0, -741.4), (-121.4, -738.6),
    (-154.8, -745.0), (-183.7, -751.4),
)
QUANG_KHANH_POND_RAIL = ((-183.7, -751.4), (-154.8, -745.0), (-121.4, -738.6))
QUANG_KHANH_POND_TREES = (
    (-182.5, -752.8, 0), (-173.5, -750.9, 0), (-163.0, -748.7, 1),
    (-151.4, -746.1, 0), (-139.1, -743.9, 0), (-128.8, -741.9, 1),
)
# Lề hẹp sau góc CP5, nối đúng hai mép lát cũ dọc ranh nước OSM 9635863.
QUANG_BA_CP5_SHORE = (
    ((-226.8, -904.3), (-225.6, -904.5)),
    ((-225.3, -892.7), (-224.4, -892.8)),
    ((-223.2, -876.3), (-222.3, -876.4)),
    ((-221.4, -862.4), (-220.5, -862.5)),
    ((-220.1, -852.8), (-219.2, -852.9)),
)

# Dải lát hẹp và hàng cây phía đông Đường Tây Hồ gần CP11. Chừa góc mở
# ở khúc cong phía nam và lối ra Phố Quảng Bá ở đầu còn lại.
TAY_HO_CP11_LAND = (
    (5, ((26.6, -926.0), (16.0, -944.4), (8.5, -957.4), (10.7, -959.1),
         (18.5, -945.1), (29.5, -927.4))),
    (1, ((33.3, -923.3), (23.0, -942.7), (15.4, -956.3), (7.2, -969.4),
         (10.0, -975.1), (18.7, -960.7), (27.4, -947.3), (36.7, -931.2),
         (39.0, -921.0))),
)
TAY_HO_CP11_TREES = (
    (32.8, -926.5, 2), (28.1, -934.4, 1), (22.6, -944.7, 2),
    (17.8, -953.5, 2), (12.6, -962.6, 1),
)

# Khoảng nền sáng trước lối vào nhà và hai cụm tán ở phía Đặng Thai Mai,
# đọc từ ảnh Esri z19. Chừa miệng 1070139060 và dải quanh tim 1560192594.
TAY_HO_ALLEY_LAND = (
    (5, ((176.3, -996.7), (175.8, -1000.5), (180.2, -1005.0), (186.9, -1006.6),
         (193.1, -1003.9), (194.0, -1002.2), (184.1, -996.1))),
    (5, ((228.7, -1016.1), (233.2, -1018.7), (235.5, -1020.1), (237.6, -1015.5),
         (235.4, -1011.1), (232.1, -1012.2))),
    (5, ((110.6, -954.5), (107.2, -957.3), (110.6, -961.7), (117.8, -964.5),
         (123.4, -961.7), (122.9, -961.1), (114.5, -956.5))),
    (1, ((166.3, -977.3), (185.8, -988.3), (188.0, -976.7), (193.1, -960.1),
         (199.2, -942.4), (198.1, -929.6), (186.9, -940.7), (175.8, -962.3))),
    (1, ((198.1, -997.2), (215.9, -1008.3), (227.1, -1010.0), (234.3, -1000.5),
         (243.8, -987.2), (253.2, -975.0), (257.7, -960.6), (250.5, -951.2),
         (236.5, -939.6), (226.5, -931.8), (213.7, -941.2), (207.6, -958.4),
         (201.4, -976.2))),
)
TAY_HO_ALLEY_TREES = (
    (171.3, -975.0, 1), (179.7, -978.9, 0), (183.0, -965.6, 1),
    (202.0, -988.9, 2), (210.9, -997.8, 1), (219.3, -1002.8, 0),
    (231.5, -993.9, 1), (220.4, -984.5, 0), (227.6, -972.8, 1),
    (242.1, -966.7, 0), (231.0, -951.2, 1),
)

# Giữa hai tim Lạc Long Quân OSM 477077960 và 691593541.
# Đầu dải trồng cây chừa lối sang đường 703154921 gần Ngõ 579.
LAC_LONG_QUAN_CP2_ASPHALT = (
    (-1219.3, -1086.1), (-1213.5, -1099.0), (-1191.2, -1148.3), (-1181.6, -1169.9),
    (-1169.0, -1197.9), (-1149.3, -1243.3), (-1140.8, -1278.4), (-1128.4, -1332.1),
    (-1115.6, -1329.2), (-1127.9, -1275.1), (-1136.9, -1240.1), (-1157.0, -1192.6),
    (-1169.4, -1164.5), (-1178.9, -1143.2), (-1199.7, -1093.2), (-1205.2, -1080.2),
)
LAC_LONG_QUAN_CP2_ISLAND = (
    (-1204.8, -1103.8), (-1186.3, -1146.3), (-1176.8, -1167.8), (-1164.2, -1195.8),
    (-1144.5, -1242.0), (-1135.7, -1277.1), (-1123.4, -1330.9), (-1120.6, -1330.3),
    (-1133.0, -1276.4), (-1141.8, -1241.3), (-1161.7, -1194.7), (-1174.3, -1166.7),
    (-1183.8, -1145.2), (-1202.2, -1102.8),
)
# Nút Nguyễn Hoàng Tôn. Mép nhựa và đảo đo từ ảnh Esri z19.
# Hai đầu dải nhựa phía nam nối vào mảng đã dựng qua CP2.
NGUYEN_HOANG_TON_APPROACH = (
    (-1128.4, -1332.1), (-1120.9, -1363.1), (-1108.4, -1409.7), (-1103.8, -1432.5),
    (-1093.7, -1429.7), (-1095.7, -1420.7), (-1108.7, -1361.1), (-1115.6, -1329.2),
)
NGUYEN_HOANG_TON_JUNCTION = (
    (-1108.4, -1429.0), (-1090.7, -1423.8), (-1082.3, -1429.0), (-1059.7, -1438.7),
    (-1053.6, -1449.4), (-1062.4, -1453.0), (-1066.1, -1457.0), (-1059.6, -1473.5),
    (-1044.5, -1468.9), (-1044.7, -1481.8), (-1055.8, -1486.0), (-1058.1, -1498.0),
    (-1059.8, -1509.8), (-1094.8, -1519.0), (-1113.8, -1503.3), (-1122.2, -1499.8),
    (-1123.7, -1493.2), (-1128.6, -1482.9), (-1120.9, -1475.7), (-1115.2, -1461.9),
    (-1110.6, -1450.1),
)
NGUYEN_HOANG_TON_EXIT = (
    (-1081.9, -1514.7), (-1073.2, -1544.0), (-1059.9, -1544.1),
    (-1067.1, -1517.8), (-1068.8, -1510.9),
)
# Phía bắc vòng xuyến: mặt nhựa hai lượt, dải cây giữa và vỉa hè theo Esri z19.
LAC_LONG_QUAN_NORTH_ASPHALT = (
    (-1075.4, -1543.9), (-1063.2, -1587.4), (-1046.3, -1647.5), (-1029.8, -1706.2),
    (-1013.0, -1764.8), (-992.1, -1839.5), (-980.4, -1882.3), (-964.2, -1941.1),
    (-946.8, -1936.2), (-963.6, -1877.5), (-975.2, -1834.8), (-1009.3, -1714.8),
    (-1029.0, -1648.3), (-1048.1, -1581.7), (-1060.1, -1539.6),
)
LAC_LONG_QUAN_NORTH_PAVING = (
    ((-1047.8, -1650.2), (-1048.3, -1655.8), (-1046.9, -1661.5),
     (-1043.1, -1665.8), (-1042.1, -1663.3), (-1045.4, -1651.5)),
    ((-1016.9, -1758.1), (-1020.7, -1762.1), (-1019.4, -1767.7),
     (-1013.8, -1771.9), (-1012.4, -1767.8), (-1014.8, -1759.5)),
    ((-1048.3, -1574.8), (-1047.6, -1581.3), (-1045.6, -1587.3),
     (-1042.1, -1587.5), (-1041.9, -1577.9), (-1045.3, -1573.1)),
)
LAC_LONG_QUAN_NORTH_WALKS = (
    ((-1055.0, -1546.4), (-1048.1, -1570.4)),
    ((-1039.9, -1598.1), (-1026.5, -1644.7), (-1011.1, -1696.5), (-996.5, -1748.6)),
    ((-992.3, -1763.0), (-987.0, -1781.6), (-985.0, -1788.5)),
)
LAC_LONG_QUAN_NORTH_TREES = (
    (-1055.5, -1585.2, 5), (-1050.9, -1601.2, 5), (-1044.3, -1625.3, 5),
    (-1039.0, -1642.5, 5), (-1031.9, -1667.3, 5), (-1027.7, -1683.1, 5),
    (-1020.9, -1705.7, 5), (-1016.0, -1723.9, 5), (-1010.5, -1743.1, 5), (-1000.9, -1777.5, 5),
    (-1050.2, -1561.3, 1), (-1038.6, -1599.5, 2), (-1033.0, -1621.2, 1),
    (-1024.4, -1650.2, 1), (-1016.6, -1677.4, 2), (-1012.0, -1692.5, 1),
    (-1002.5, -1724.6, 1), (-998.0, -1742.4, 2), (-989.7, -1770.3, 1),
)
# Nối mặt nhựa qua nút Ngõ 683 và Ngõ 508, theo Esri z19.
LAC_LONG_QUAN_683_ASPHALT = (
    (-968.6, -1922.1), (-961.7, -1943.1), (-954.4, -1965.3), (-948.8, -1981.6),
    (-940.2, -1999.9), (-929.3, -2022.4), (-918.2, -2042.0), (-899.8, -2039.8),
    (-911.2, -2018.5), (-922.9, -1995.8), (-931.0, -1976.4), (-938.5, -1956.2),
    (-946.0, -1933.4), (-949.9, -1917.6),
)
# Nối nhựa giữa hai tim 492297039 và 1426152845 tới khúc cong phía bắc.
LAC_LONG_QUAN_566_ASPHALT = (
    (-924.8, -2033.4), (-907.3, -2065.6), (-880.9, -2112), (-855.5, -2151.6),
    (-833, -2187), (-806.5, -2228.5), (-792, -2219.4), (-818.5, -2177.8),
    (-841, -2142.5), (-866.5, -2102.8), (-892.3, -2057.5), (-909.8, -2025.3),
)
# Phục hồi dải giữa sau khe mô phỏng km 3,875. Chừa nút Ngõ 683 – Ngõ 508.
LAC_LONG_QUAN_683_ISLANDS = (
    ((-990.1, -1821.2), (-980.0, -1855.3), (-969.2, -1891.3), (-960.8, -1921.5),
     (-954.7, -1939.8), (-948.0, -1960.6), (-943.8, -1971.7), (-942.1, -1971.7),
     (-946.3, -1960.0), (-953.0, -1939.3), (-959.1, -1921.0), (-967.5, -1890.8),
     (-978.4, -1854.7), (-988.4, -1821.2)),
    (
        (-937.1, -1987.7), (-934.9, -1993.6), (-927.4, -2009.6), (-922.4, -2023.8),
        (-916.6, -2036.1), (-910.3, -2049.3), (-898.0, -2072.5),
        (-879.5, -2104.9), (-859.2, -2135.4), (-839.3, -2166.2), (-825.1, -2188.3),
        (-801.4, -2225.3), (-798.7, -2223.6), (-822.4, -2186.5), (-836.5, -2164.5),
        (-856.2, -2133.5), (-876.1, -2102.7), (-894.7, -2070.7), (-906.8, -2047.5),
        (-910.7, -2040.1), (-914.2, -2033.6), (-919.2, -2024.4), (-926.5, -2010.1),
        (-929.4, -2003.3), (-933.2, -1993.0), (-935.5, -1987.7),
    ),
)
LAC_LONG_QUAN_683_WALKS = (
    ((-976.7, -1824.8), (-972.5, -1838.7), (-969.5, -1849.2), (-966.1, -1855.9)),
    ((-961.7, -1870.0), (-955.0, -1891.9), (-947.2, -1917.6), (-940.5, -1939.0),
     (-933.2, -1958.6), (-928.8, -1969.2)),
    ((-981.2, -1896.6), (-975.9, -1914.0), (-968.9, -1935.1), (-961.9, -1957.8), (-957.5, -1970.3)),
)
LAC_LONG_QUAN_683_TREES = (
    (-985.5, -1834.0, 5), (-979.3, -1854.8, 5), (-973.3, -1875.0, 5),
    (-965.4, -1901.6, 5), (-956.6, -1933.0, 5), (-948.9, -1955.8, 5),
    (-926.8, -2010.6, 5), (-920.1, -2026.1, 5),
    (-938.2, -1943.7, 1), (-944.9, -1926.2, 2), (-951.9, -1905.5, 1),
    (-959.4, -1881.9, 2), (-975.0, -1829.3, 1), (-977.3, -1820.9, 1), (-969.5, -1846.4, 2),
)
# Hè phía đông chừa hai miệng nhánh 684330578 và 597159116.
LAC_LONG_QUAN_566_WALKS = (
    ((-908.3, -2024.5), (-890.8, -2056.7), (-869, -2095.7), (-854.9, -2117.7)),
    ((-844.1, -2134.5), (-829.5, -2157.5), (-819.9, -2172.5)),
    ((-810.3, -2187.5), (-803, -2199), (-790.6, -2218.5)),
)
# Các cụm tán dọc dải giữa và phía mặt tiền theo Esri z19.
LAC_LONG_QUAN_566_TREES = (
    (-907.7, -2050.3, 5), (-900.4, -2064.2, 5), (-889.3, -2084.6, 5),
    (-883.7, -2094.7, 5), (-874.4, -2109.1, 5), (-864.6, -2124, 5),
    (-856.8, -2136.4, 5), (-846.4, -2152.1, 5), (-837.4, -2166.3, 5),
    (-830.1, -2177.7, 5), (-820.3, -2192.7, 5), (-810.7, -2207.6, 5),
    (-802.7, -2220, 5), (-886.4, -2061.4, 1), (-875.1, -2081.6, 1),
    (-861.3, -2104.4, 1), (-837.6, -2141.6, 1), (-805.6, -2192, 1),
)
NGUYEN_HOANG_TON_ISLANDS = (
    tuple((-1088.9 + 8.6 * math.cos(i * math.tau / 28), -1476.1 + 8.6 * math.sin(i * math.tau / 28))
          for i in range(28)),
    ((-1123.9, -1331.1), (-1125.5, -1333.5), (-1121.1, -1350.9), (-1119.0, -1353.3),
     (-1117.1, -1351.1), (-1121.5, -1333.3)),
    ((-1115.2, -1373.2), (-1112.5, -1375.2), (-1100.8, -1426.0), (-1099.7, -1424.6),
     (-1100.6, -1416.7), (-1112.0, -1374.6), (-1114.6, -1372.8)),
    ((-1075.1, -1524.5), (-1069.0, -1544.1), (-1053.9, -1597.8),
     (-1037.1, -1656.4), (-1021.3, -1712.4), (-1007.1, -1763.1), (-999.1, -1792.0),
     (-995.1, -1790.8), (-1003.1, -1762.0), (-1017.3, -1711.3), (-1033.1, -1655.2),
     (-1049.9, -1596.6), (-1065.0, -1544.3), (-1072.3, -1518.7),
     (-1073.9, -1516.5), (-1076.0, -1516.9)),
)
# Hai vạch trên Lạc Long Quân, theo vị trí OSM 702902978 và 702906545.
# Đầu mút mở tới mép vạch trên ảnh Esri, qua cả hai lượt đường.
NGUYEN_HOANG_TON_CROSSINGS = (
    ((-1107.2, -1429.2), (-1091.1, -1425.0)),
    ((-1094.4, -1515.8), (-1062.1, -1507.2)),
)
LAC_LONG_QUAN_CP2_TREES = (
    (-1200.4, -1110.4, 2), (-1190.4, -1133.5, 1), (-1182.5, -1151.4, 2),
    (-1171.9, -1175.4, 1), (-1149.3, -1226.4, 2), (-1139.4, -1256.5, 2),
    (-1131.6, -1288.6, 1), (-1125.7, -1314.6, 2),
)

# Mét cục bộ. Ranh OSM 1446451348 và ảnh nhìn từ hồ tháng 2/2026 cho thấy
# rào tôn bên đất liền. Chừa lối vào phía Đặng Thai Mai và vườn ở đầu kia.
QUANG_AN_FENCES = (
    ((112.2, -115.8), (122.0, -121.1)),
    ((131.5, -126.4), (204.3, -166.1), (284.2, -210.2), (344.6, -260.3),
     (346.6, -264.1), (351.2, -278.8), (354.9, -286.4), (370.0, -304.3),
     (366.2, -308.2)),
)
# Chỉ tô các khoảnh đất đã dọn thấy rõ trong ảnh, giữ vườn và nhà ngoài ranh.
QUANG_AN_CLEARINGS = (
    ((144, -195), (169, -216), (194, -227), (211, -217), (224, -196),
     (215, -180), (197, -170), (180, -174), (172, -189)),
    ((283, -307), (294, -331), (319, -346), (360, -331), (373, -314),
     (370, -302), (357, -292), (340, -289), (327, -282), (305, -292)),
)
# Vị trí xấp xỉ theo cụm tán ở đầu dãy vườn và những cây thưa ven kè.
QUANG_AN_TREES = (
    (121, -130, 1), (132, -140, 0), (138, -152, 1), (153, -147, 1),
    (168, -168, 0), (176, -157, 1), (226, -180, 1), (243, -194, 1),
    (270, -213, 1), (298, -239, 1), (318, -253, 0), (338, -269, 1),
    (350, -283, 1), (392, -344, 0), (398, -335, 1), (416, -352, 1),
)
# Từ mép kè OSM vào mép hè. Hai đầu mỗi dải khớp với cặp điểm trong map.json.
QUANG_AN_SHORE = (
    (((77.6, -82.1), (76.8, -83.2)), ((90.4, -92.5), (89.6, -93.7)),
     ((107.2, -102.0), (106.4, -103.5)), ((114.6, -106.0), (113.8, -107.6))),
    (((355.1, -259.8), (353.3, -260.2)), ((359.3, -278.9), (357.8, -279.5)),
     ((362.8, -284.5), (361.6, -285.6)), ((374.9, -296.6), (374.1, -297.5))),
)


def packed(coords):
    points = []
    previous = 0, 0
    for x, z in coords:
        xy = round(x * 10), round(z * 10)
        points.extend((xy[0] - previous[0], xy[1] - previous[1]))
        previous = xy
    return points


def points(row, offset=0):
    x = z = 0
    out = []
    for i in range(offset, len(row), 2):
        x += row[i]
        z += row[i + 1]
        out.append((x / 10, z / 10))
    return out


def cells(poly, margin=0):
    xs, zs = zip(*poly)
    for i in range(math.floor((min(xs) - margin) / SIZE), math.floor((max(xs) + margin) / SIZE) + 1):
        for j in range(math.floor((min(zs) - margin) / SIZE), math.floor((max(zs) + margin) / SIZE) + 1):
            yield i, j


def inside(point, poly):
    x, z = point
    hit = False
    for (a, b), (c, d) in zip(poly, (*poly[1:], poly[0])):
        if (b > z) != (d > z) and x < a + (c - a) * (z - b) / (d - b):
            hit = not hit
    return hit


def center(poly):
    return tuple(sum(values) / len(poly) for values in zip(*poly))


def project(point, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    d = dx * dx + dz * dz
    t = min(1, max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / d)) if d else 0
    return a[0] + t * dx, a[1] + t * dz


def distance(point, a, b):
    return math.dist(point, project(point, a, b))


def area(poly):
    return abs(sum(a * d - b * c for (a, b), (c, d) in zip(poly, (*poly[1:], poly[0])))) * 0.5


def elements(path):
    return sorted(json.loads(path.read_text())["elements"], key=lambda e: e["id"])


def quang_an_frontage(base, blocks):
    cleared = []
    for row in [*base["blocks"], *blocks]:
        shape = points(row, 4)
        if shape and any(all(inside(p, patch) for p in shape) for patch in QUANG_AN_CLEARINGS):
            cleared.append(row[4:6])
    return {
        "land": [[4, *packed(poly)] for poly in QUANG_AN_CLEARINGS],
        "walls": [
            *([QUANG_AN_HOARDING, *packed(line)] for line in QUANG_AN_FENCES),
            *([5, *packed([((5 * a[0] + b[0]) / 6, (5 * a[1] + b[1]) / 6) for a, b in section])]
              for section in QUANG_AN_SHORE),
        ],
        "shoreRepairs": [[5, *packed([p for pair in section for p in pair])] for section in QUANG_AN_SHORE],
        "trees": [v for x, z, kind in QUANG_AN_TREES for v in (round(x * 10), round(z * 10), kind)],
        "removedBlocks": cleared,
    }


def shore_surfaces(outline, end_inset=None, land_on_right=False):
    pairs = []
    inside_road = []
    for i, (x, z) in enumerate(outline):
        a = outline[max(i - 1, 0)]
        b = outline[min(i + 1, len(outline) - 1)]
        length = math.dist(a, b)
        # Từ cạnh phía hồ vào phía đường.
        side = -1 if land_on_right else 1
        dx, dz = side * (b[1] - a[1]) / length, side * (a[0] - b[0]) / length
        pairs.extend(((x, z), (x + dx * 1.3, z + dz * 1.3)))
        inside_road.append((x + dx * 5.5, z + dz * 5.5))
    if end_inset:
        pairs[1], pairs[-1] = end_inset
    asphalt = packed([*pairs[1::2], *reversed(inside_road)])
    if land_on_right:
        pairs = [p for i in range(len(pairs) - 2, -1, -2) for p in pairs[i:i + 2]]
    return [5, *packed(pairs)], asphalt


def thanh_nien_surfaces(source, to_world):
    snapshot = elements(source)
    nodes = {e["id"]: to_world(e) for e in snapshot if e["type"] == "node"}
    ways = {e["id"]: e["nodes"] for e in snapshot if e["type"] == "way"}

    def line(ids):
        path = []
        for way in ids:
            section = [nodes[n] for n in ways[way]]
            if path and path[-1] != section[0]:
                raise ValueError(f"Ngắt tim đường Thanh Niên ở OSM {way}")
            path.extend(section[1:] if path else section)
        return path

    north = line(THANH_NIEN_NORTHBOUND)
    south = line(THANH_NIEN_SOUTHBOUND)
    opposite = list(zip(south, south[1:]))
    openings = [line([way]) for way in THANH_NIEN_OPENINGS]
    gaps = [(a, b) for opening in openings for a, b in zip(opening, opening[1:])]
    crosswalks = [packed(line([way])) for way in THANH_NIEN_CROSSINGS]

    # Trám giữa tim hai lượt OSM, lấy chính mặt nhựa hiện có làm hai mép ngoài.
    # Dải bê tông nằm giữa. Chừa khoảng trống ở vạch sang đường và chỗ nối làn.
    stations = []
    for a, b in zip(north, north[1:]):
        n = max(1, math.ceil(math.dist(a, b) / 2.0))
        stations.extend((a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n))
    stations.append(north[-1])
    pairs = [(a, min((project(a, *segment) for segment in opposite), key=lambda b: math.dist(a, b))) for a in stations]
    if not all(5.0 < math.dist(a, b) < 12.0 for a, b in pairs):
        raise ValueError("Hai tim đường Thanh Niên không còn song song trong đoạn đã đối chiếu.")

    carriageways = []
    for i in range(0, len(pairs) - 1, 55):
        right, left = zip(*pairs[i:i + 56])
        carriageways.append(packed([*right, *reversed(left)]))

    medians, run = [], []
    for a, b in pairs:
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        if any(distance(mid, *gap) < 3.1 for gap in gaps) or math.dist(mid, THANH_NIEN_COURSE_PASS) < 6.3:
            if len(run) >= 2:
                medians.append([THANH_NIEN_DIVIDER, *packed(run)])
            run = []
        else:
            run.append(mid)
    if len(run) >= 2:
        medians.append([THANH_NIEN_DIVIDER, *packed(run)])
    return {"carriageways": carriageways, "medians": medians, "crosswalks": crosswalks}


def main():
    parser = argparse.ArgumentParser(description="Bổ sung đất, nhà và rào Hồ Tây từ trích xuất Overpass.")
    parser.add_argument("source", type=Path)
    parser.add_argument("--map-dir", type=Path, default=ROOT)
    args = parser.parse_args()
    base = json.loads((args.map_dir / "map.json").read_text())
    lat, lon = base["origin"]
    kx = 111320 * math.cos(math.radians(lat))

    def to_world(point):
        return (point["lon"] - lon) * kx, (lat - point["lat"]) * 110700

    def geometry(item):
        return [to_world(p) for p in item.get("geometry", [])]

    route_samples = collections.defaultdict(set)
    centerlines = collections.defaultdict(list)
    for name in ("5k", "15k", "hm"):
        route = points(json.loads((args.map_dir / f"{name}.json").read_text())["route"])
        for p in route[::3]:
            route_samples[next(cells([p]))].add(p)
        for a, b in zip(route, route[1:]):
            for cell in cells([a, b], 18):
                centerlines[cell].append((a, b))

    def near(poly, reach, closed=True):
        edges = list(zip(poly, poly[1:]))
        if closed:
            edges.append((poly[-1], poly[0]))
        return any(
            (closed and inside(p, poly)) or any(distance(p, a, b) <= reach for a, b in edges)
            for cell in cells(poly, reach) for p in route_samples.get(cell, ())
        )

    land = []
    for item in elements(args.source / "hotay-land.json"):
        poly = geometry(item)
        tags = item["tags"]
        kind = 7 if tags.get("leisure") == "pitch" else 5 if tags.get("highway") == "pedestrian" else LAND.get(tags.get("landuse"))
        if kind and len(poly) > 3 and poly[0] == poly[-1] and near(poly[:-1], 135 if kind in (1, 2, 3) else 65):
            land.append([kind, *packed(poly[:-1])])

    water = [points(row) for row in base["water"]]
    existing = collections.defaultdict(list)
    known_footprints = {tuple(row[4:]) for row in base["blocks"]}
    for row in base["blocks"]:
        poly = points(row, 4)
        if poly:
            for cell in cells(poly):
                existing[cell].append(poly)
    blocks = []

    def add_building(poly, levels, apartment, variant, tight, roof=7):
        mid = center(poly)
        if area(poly) < 9 or not near(poly, 48) or any(inside(mid, lake) for lake in water):
            return
        if tight:
            lines = centerlines[next(cells([mid]))]
            closest = min((distance(mid, a, b) for a, b in lines), default=math.inf)
            if not 2.5 <= closest <= 16 or any(inside(a, poly) or inside(b, poly) for a, b in lines):
                return
        footprint = tuple(packed(poly))
        if footprint in known_footprints:
            return
        old_polys = [old for cell in cells(poly) for old in existing[cell]]
        if any(inside(mid, old) or inside(center(old), poly) or sum(inside(p, old) for p in poly) > len(poly) / 2 for old in old_polys):
            return
        levels = max(1, min(42, levels)) if levels is not None else 2 if area(poly) < 48 else 3
        style = 7 if apartment or levels >= 6 else 0
        blocks.append([levels, style, [1, 2, 3, 7][variant % 4], roof, *footprint])
        known_footprints.add(footprint)
        for cell in cells(poly):
            existing[cell].append(poly)

    for item in elements(args.source / "hotay-buildings.json"):
        ring = geometry(item)
        tags = item["tags"]
        if len(ring) < 4 or ring[0] != ring[-1] or tags.get("building") in ("roof", "construction", "greenhouse"):
            continue
        value = tags.get("building:levels", "")
        add_building(ring[:-1], int(value) if value.isdigit() else None, tags.get("building") == "apartments", item["id"], False)

    overture = args.source / "hotay-overture.json"
    original_count = len(blocks)
    if overture.exists():
        for index, (_, floors, height, ring) in enumerate(json.loads(overture.read_text())):
            if len(ring) < 4 or ring[0] != ring[-1]:
                continue
            poly = [((x - lon) * kx, (lat - z) * 110700) for x, z in ring[:-1]]
            levels = int(floors) if floors else round(height / 3) if height else None
            add_building(poly, levels, False, index, True)

    walls = []
    old_walls = [points(row, 1) for row in base["walls"]]
    source = args.source / "hotay-walls.json"
    if source.exists():
        for item in elements(source):
            line = geometry(item)
            kind = BARRIERS[item["tags"]["barrier"]]
            if len(line) < 2 or not near(line, 28, closed=False):
                continue
            probe = [line[0], line[-1], line[len(line) // 2]]
            if all(any(distance(p, a, b) < 1.2 for old in old_walls for a, b in zip(old, old[1:])) for p in probe):
                continue
            walls.append([kind, *packed(line)])
            old_walls.append(line)

    source = "© OpenStreetMap contributors (ODbL)"
    if len(blocks) > original_count:
        source += " · Overture Maps Foundation 2026-12-16.0 (ODbL)"
    add_building(TO_NGOC_VAN_LOW_ROOF, 1, False, 1, tight=False, roof=6)
    reviewed = quang_an_frontage(base, blocks)
    out = {"source": source, "land": [*land, *reviewed.pop("land")],
           "blocks": blocks, "walls": [*walls, *reviewed.pop("walls")], **reviewed}
    target = args.map_dir / "frontages.json"
    street = args.source / "thanh-nien-osm.json"
    if street.exists():
        out.update(thanh_nien_surfaces(street, to_world))
    elif target.exists():
        previous = json.loads(target.read_text())
        out.update({key: previous[key] for key in ("carriageways", "medians", "crosswalks") if key in previous})
    reviewed_shores = [shore_surfaces(SEN_SHORE), *(
        shore_surfaces(outline, end_inset, land_on_right=True) for outline, end_inset in NHAT_CHIEU_SHORE
    )]
    carriageways = out.setdefault("carriageways", [])
    for panel in [packed(SEN_START_ASPHALT), packed(LAC_LONG_QUAN_CP2_ASPHALT), packed(XUAN_DIEU_ASPHALT),
                  packed(NGUYEN_HOANG_TON_APPROACH), packed(NGUYEN_HOANG_TON_JUNCTION), packed(NGUYEN_HOANG_TON_EXIT),
                  packed(LAC_LONG_QUAN_NORTH_ASPHALT), packed(LAC_LONG_QUAN_683_ASPHALT),
                  packed(LAC_LONG_QUAN_566_ASPHALT),
                  *(panel for _, panel in reviewed_shores)]:
        if panel not in carriageways:
            carriageways.append(panel)
    medians = out.setdefault("medians", [])
    for poly in (LAC_LONG_QUAN_CP2_ISLAND, *NGUYEN_HOANG_TON_ISLANDS, *LAC_LONG_QUAN_683_ISLANDS):
        island = [TRAFFIC_ISLAND, *packed(poly)]
        for index, previous in enumerate(medians):
            if previous[:3] == island[:3]:
                medians[index] = island
                break
        else:
            medians.append(island)
    crossings = out.setdefault("crosswalks", [])
    for line in NGUYEN_HOANG_TON_CROSSINGS:
        row = packed(line)
        if row not in crossings:
            crossings.append(row)
    out["shoreRepairs"].extend(shore for shore, _ in reviewed_shores)
    out["shoreRepairs"].append([5, *packed([point for pair in QUANG_BA_CP5_SHORE for point in pair])])
    out["land"].extend([kind, *packed(poly)] for kind, poly in SEN_GARDEN_LAND)
    out["land"].extend([5, *packed(poly)] for poly in NHAT_CHIEU_PARK_LAND)
    out["land"].extend([1, *packed(poly)] for poly in QUANG_BA_FORK_GROVES)
    out["land"].append([1, *packed(TO_NGOC_VAN_LAKE_GROVE)])
    out["land"].extend([5, *packed(poly)] for poly in XUAN_DIEU_CORNER_PAVING)
    out["land"].extend([5, *packed(poly)] for poly in SOMERSET_PAVING)
    out["land"].append([1, *packed(SOMERSET_GROVE)])
    out["land"].extend([5, *packed(poly)] for poly in TAO_SACH_COURTYARDS)
    out["land"].extend([kind, *packed(poly)] for kind, poly in QUANG_BA_CP4_LAND)
    out["land"].append([5, *packed(QUANG_BA_CP12_PAVING)])
    out["land"].extend([5, *packed(poly)] for poly in QUANG_BA_TURN_PAVING)
    out["land"].append([10, *packed(QUANG_BA_RETURN_PARK)])
    out["land"].append([10, *packed(QUANG_BA_KM3_VERGE)])
    out["land"].append([4, *packed(QUANG_BA_BANK_PATH)])
    out["land"].append([10, *packed(THUY_SU_EMBANKMENT)])
    out["land"].append([5, *packed(QUANG_KHANH_POND_PAVING)])
    out["land"].extend([5, *packed(poly)] for poly in QUANG_KHANH_PARK_PAVING)
    out["land"].append([10, *packed(QUANG_KHANH_SOUTH_VERGE)])
    out["land"].extend([10, *packed(poly)] for poly in QUANG_KHANH_CORNER_VERGES)
    out["land"].extend([5, *packed(poly)] for poly in LAC_LONG_QUAN_NORTH_PAVING)
    out["walls"].append([5, *packed(QUANG_KHANH_POND_RAIL)])
    out["walkways"] = [[15, *packed(THUY_SU_WALK)],
                       *([round(width * 10), *packed(path)] for width, path in (*QUANG_KHANH_WALKS, *QUANG_BA_RETURN_WALKS)),
                       *([24, *packed(path)] for path in (*LAC_LONG_QUAN_NORTH_WALKS, *LAC_LONG_QUAN_683_WALKS,
                                                       *LAC_LONG_QUAN_566_WALKS))]
    out["land"].extend([kind, *packed(poly)] for kind, poly in (*TAY_HO_CP11_LAND, *TAY_HO_ALLEY_LAND))
    out["trees"].extend(v for x, z, kind in (*SEN_GARDEN_TREES, *NHAT_CHIEU_PARK_TREES, *QUANG_BA_FORK_TREES,
                                           *TAY_HO_CP11_TREES, *LAC_LONG_QUAN_CP2_TREES, *TO_NGOC_VAN_LAKE_TREES,
                                           *SOMERSET_TREES, *QUANG_KHANH_POND_TREES, *QUANG_KHANH_BEND_GROVE, *TAO_SACH_TREES,
                                           *TAY_HO_ALLEY_TREES, *LAC_LONG_QUAN_NORTH_TREES, *QUANG_BA_RETURN_TREES,
                                           *LAC_LONG_QUAN_683_TREES, *LAC_LONG_QUAN_566_TREES,
                                           *QUANG_KHANH_XOM_CHUA_TREES, *QUANG_KHANH_SOUTH_TREES,
                                           *QUANG_BA_KM3_TREES, *QUANG_KHANH_CORNER_TREES)
                        for v in (round(x * 10), round(z * 10), kind))
    adjusted_facades = QUANG_BA_FORK_FACADES | TO_NGOC_VAN_FACADES
    for row in base["blocks"]:
        key = tuple(row[4:6])
        frontage = adjusted_facades.get(key)
        if frontage:
            out["removedBlocks"].append(row[4:6])
            out["blocks"].append([*row[:4], *packed(frontage)])
        elif key == QUANG_BA_RETURN_TILE_KEY:
            out["removedBlocks"].append(row[4:6])
            out["blocks"].append([*row[:3], 1, *packed(QUANG_BA_RETURN_TILE_FACADE)])
        elif (key in QUANG_KHANH_PARK_OLD_BLOCKS or key in QUANG_BA_TURN_OLD_BLOCKS
              or key in QUANG_BA_RETURN_OLD_BLOCKS or key in QUANG_KHANH_CORNER_OLD_BLOCKS):
            out["removedBlocks"].append(row[4:6])
    target.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"{len(land)} vùng mặt đất, {len(blocks)} mặt bằng nhà mới, {len(walls)} đoạn tường/rào mới")


if __name__ == "__main__":
    main()
