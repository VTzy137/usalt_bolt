# Chạy đi! Sân vận động 3D

Trang web 3D cho người chạy bộ: xem trước cung đường Bắc Ninh Legacy Marathon, lên kế hoạch pace theo thời tiết ngày chạy, và chạy thử như chơi game. Làm bằng [Three.js](https://threejs.org) và Vite. Sân và âm thanh được dựng bằng code. Vận động viên và khán giả là người hư cấu, dựng từ dữ liệu cơ thể người của [MakeHuman](https://github.com/makehumancommunity/makehuman) (giấy phép CC0). Cung đường Bắc Ninh Legacy Marathon dựng từ dữ liệu [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors) và [Overture Maps](https://docs.overturemaps.org/attribution/), giấy phép ODbL; chiều cao nhà đo từ [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/), giấy phép CC BY 4.0. Ảnh mặt đường, vỉa hè, cỏ, tường, vỏ cây, lá lấy từ [Poly Haven](https://polyhaven.com) và [ambientCG](https://ambientcg.com), giấy phép CC0. Dự báo thời tiết từ [Open-Meteo](https://open-meteo.com) hoặc [MET Norway](https://api.met.no), giấy phép CC BY 4.0. Đây là trang làm cho vui, không phải sản phẩm của ban tổ chức giải.

## Chạy thử

```
npm install
npm run dev
```

Cho người cùng mạng Wi-Fi/LAN vào chơi: `npm run share`, rồi gửi họ địa chỉ ở dòng `Network` mà lệnh in ra. Nhấn `Ctrl+C` để ngừng chia sẻ.

Đóng gói để đưa lên web: `npm run build`, kết quả nằm trong `dist/`.

## Triển khai tự động

Mỗi lần push lên `main`, GitHub Actions kiểm tra cung đường và đóng gói `dist/` vào bản phát hành `website-build`. VPS kiểm tra bản mới mỗi hai phút, đối chiếu mã SHA-256 rồi chuyển đường dẫn phục vụ sang bản đã giải nén. Nginx tiếp tục dùng web root hiện tại qua `/srv/usalt-bolt/current`. Kho mã nguồn công khai nên VPS tải gói web qua HTTPS bằng tài khoản dịch vụ riêng.

Sau khi GitHub Actions đóng gói lần đầu, chép `tools/install_website_deploy.sh` và `tools/pull_website.py` vào cùng một thư mục trên VPS rồi chạy `sudo sh install_website_deploy.sh`. Xem trạng thái bằng `systemctl status usalt-bolt-deploy.timer` và `journalctl -u usalt-bolt-deploy.service -n 30`. Phiên bản đang phục vụ được ghi tại `https://run.vtrera.com/build-revision.txt`.

## Điều khiển

| Phím | Tác dụng |
| --- | --- |
| `W` / `↑` | Chạy |
| `A` `D` / `←` `→` | Giữ để xoay hướng chạy 360° ngoài phố, đổi làn khi đua trong sân |
| `Shift` | Tăng tốc (tốn thể lực) |
| `Space` | Nhảy qua rào; sát vạch đích thì đánh ngực về đích |
| `F` | Thở theo nhịp: bấm khi vòng tròn khép lại |
| `X` | Quay đầu khi chạy trong sân |
| `E` | Lấy nước, hoa quả, gel ở trạm tiếp sức (chạy sát mép đường) |
| `G` | Ăn một gói gel mang theo |
| `H` | Vẫy tay chào |
| `J` `K` `L` | Xử lý sự cố dọc đường: chuột rút, tuột dây giày, xóc hông |
| `S` / `↓` | Giảm tốc |
| `Q` | Tự giữ chạy |
| `C` | Đổi góc nhìn (5 góc) |
| `N` / `B` | Xem đường: lướt tới địa danh sau / trước |
| `,` / `.` | Xem đường: lùi / tiến 200 m |
| `T` | Xem đường: trời đúng giờ chạy hoặc ban ngày cho dễ nhìn |
| `V` | Ngoài phố: mở, đóng bản đồ lớn |
| `R` / `M` / `Esc` | Chạy lại / tắt tiếng / tạm dừng |
| Kéo chuột, lăn chuột | Xoay, phóng camera (nhấp đúp để về mặc định) |

Trên điện thoại, giữ cần điều khiển sang trái hoặc phải để xoay hướng khi chạy ngoài phố. Các lời nhắc hiện trên màn hình đều chạm vào được.

## Nhân vật

Mở **Công cụ khác** rồi chọn **Tùy chỉnh người chạy** để vào phòng chỉnh nhân vật. Trên màn hình chính, **Đổi cung** cho chọn đường và cự ly, còn **Hướng dẫn** mở phần làm quen. Có 10 mẫu người Việt chọn sẵn và nút ngẫu nhiên, sau đó sửa tiếp từng thứ.

| Trang | Chỉnh được |
| --- | --- |
| Dáng người | Tên, giới tính, tuổi, chiều cao, cân nặng, cơ bắp, màu da |
| Mặt, tóc | Kiểu tóc, màu tóc, khuôn mặt, mắt, mũi, môi, lông mày |
| Trang phục | Áo, quần, kiểu phối màu, ống tay, mũ, kính |
| Giày, gel | Giày tập êm, đế carbon, mỏng nhẹ, đế gai, Goya Strides 3, Goya Plus (6 phối màu); tất; số gel mang theo (0 tới 6 gói) |
| Bib, pace | Số bib, mục tiêu sub cho 10K, HM hoặc FM, pace từng giây, đồng hồ (có Huawei Watch Fit 4) |

Chiều cao và cân nặng làm đổi dáng người thật: phần mềm tính thể tích cơ thể rồi tìm độ gầy, đầy cho ra đúng số kg. Đây là ước tính, không phải số đo y khoa.

Mục tiêu sub và pace là một: chọn sub 4:00 thì game đặt pace chậm nhất mà vẫn về dưới 4 tiếng. Chạy đúng cự ly đang nhắm tới thì bảng kết quả báo đạt hay lỡ sub.

Lựa chọn cũng ảnh hưởng lúc chạy. Cự ly dài thì tốc độ chạy đều chính là pace mục tiêu. Giày nào cũng có chỗ được chỗ mất: đế carbon và giày mỏng nhẹ nhanh hơn nhưng tốn sức hơn, giày tập đỡ mệt, đế gai vấp ít bị mất đà. Có đeo đồng hồ thì chạy từ 10 km màn hình báo pace, chênh bao nhiêu so với mục tiêu, giờ dự kiến về đích, nhịp tim ước tính theo tuổi và giờ trong ngày. Các con số cân bằng nằm trong `feel` và `tuned` ở `src/me.js`.

### Đồ bán thật và link

Goya Strides 3, Goya Plus và Huawei Watch Fit 4 được dựng lại theo ảnh sản phẩm; tên và nhãn hiệu thuộc về các hãng, game không phải sản phẩm của họ. Trong game hai đôi Goya được tính như giày tập êm vì chưa có số đo để so.

[Google Sheets sản phẩm](https://docs.google.com/spreadsheets/d/11TbCgjlqv8fiNZj0B3jNtn1Z2aUlAvoUlfzyCrkaAuU/edit) là nơi lấy và yêu cầu link Shopee. Đọc `Tong_Hop` theo nhóm Chạy bộ & Marathon hoặc cột Dự án / Kênh áp dụng ghi Web Chạy bộ. Với món còn thiếu, ghi tên, tiêu chí chọn và từ khóa trong `Can_Them_Chay_Bo`. Điền link tìm được vào cột **Link Shopee** của yêu cầu tương ứng.

`src/products.js` lưu bản dùng trong game. Khi cập nhật, lấy đúng URL Shopee và tên sản phẩm từ bảng rồi ghép với mã trang bị tương ứng. Các mẫu có link hiện nút mở đúng sản phẩm trong phần chỉnh trang bị. Link cũ chờ xác minh tên nằm trong tab `Link_Cu_San_Co`.

Nút **Sản phẩm** ở màn hình chính mở danh sách `SHOP_ITEMS` trong cùng file. Các mục có `equipment` khớp với mã trang bị cũng hiện link ngay dưới món tương ứng trong phòng chỉnh nhân vật.

## Kế hoạch chạy và thời tiết

Lấy dự báo thật cho sáng 10/1/2027 ở Bắc Ninh, hoặc tự chỉnh nhiệt độ, độ ẩm, mưa phùn, mưa nhỏ, mưa to. Từ đó và từ mục tiêu trong phòng chỉnh nhân vật, trang tính ra pace từng đoạn, giờ tới từng mốc, lượng nước, số gel. Công thức nằm ở `src/plan.js`, thời tiết ở `src/weather.js`.

- Ảnh hưởng của nóng ẩm dựa trên bảng nhiệt độ cộng điểm sương của [Mark Hadley](https://maximumperformancerunning.blogspot.com/2013/07/temperature-dew-point.html) và nghiên cứu [El Helou 2012](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0037407).
- Tinh bột theo [PMC4008807](https://pmc.ncbi.nlm.nih.gov/articles/PMC4008807), nước uống theo [PMC11911277](https://pmc.ncbi.nlm.nih.gov/articles/PMC11911277/).
- Mưa không làm kế hoạch chậm đi. Nghiên cứu mới chỉ đo được mưa rất to (40 mm/giờ) ở 5°C làm chạy tốn sức hơn ([2013](https://pubmed.ncbi.nlm.nih.gov/23371827/), [2019](https://pubmed.ncbi.nlm.nih.gov/31694361/)), chưa có con số nào cho trời mát. Trang chỉ nhắc chừa sẵn vài phút khi mưa to.
- Cung đường coi như phẳng: đo trên mô hình độ cao [Copernicus DEM 30 m](https://registry.opendata.aws/copernicus-dem/), mặt đường cao 3,5 tới 9,5 m, không qua cầu hay hầm nào; lên xuống chỉ làm lệch chừng một giây cả giải.
- Đây là gợi ý, không phải lời khuyên y tế.

Dự báo lấy từ Open-Meteo, báo trước được khoảng 16 ngày, nhưng gói miễn phí chỉ cho dùng [phi thương mại](https://open-meteo.com/en/terms). Vì vậy hễ có ảnh quảng cáo trong phố hoặc link bán hàng thì trang tự chuyển sang [MET Norway](https://api.met.no/doc/License) (CC BY 4.0), báo trước khoảng 9 ngày. Kiếm tiền kiểu khác, ví dụ gắn AdSense, thì đổi `EARNING` thành `true` trong `src/weather.js`. Trang đông khách thì MET Norway [yêu cầu](https://api.met.no/doc/TermsOfService) gọi qua máy chủ của mình thay vì gọi thẳng từ trình duyệt.

## Thời điểm

Cung đường Bắc Ninh có hai cách xem: ánh sáng theo giờ chạy hoặc ban ngày cho dễ nhìn. Bản xem 42 km hiện mô phỏng vạch xuất phát lúc 03:30, còn 21 km lúc 04:30. Tại Bắc Ninh ngày 10/1/2027, trời hửng khoảng 05:45 và mặt trời mọc khoảng 06:35. Sáng hôm đó trăng mới khoảng hai ngày tuổi và chưa mọc.

Sân vận động chọn được sáng sớm, theo giờ giải, ban ngày, hoàng hôn, ban đêm.

## Giáo án trước giải

Mở **Giáo án trước giải** ở màn hình chính. Chọn cự ly, ngày giải, 4, 8, 12 hoặc 16 tuần, số buổi chạy mỗi tuần, tổng km gần đây và buổi dài nhất. Lịch hiện ngày và nội dung từng buổi, tổng km, buổi dài và các tuần giảm tải. Với nền còn thấp, phần này hiện lịch xây nền theo khối lượng đã nhập. Pace mục tiêu tham khảo lấy từ hồ sơ người chạy.

## Cự ly

Trong sân có 100 m, 200 m, 400 m, 800 m, 10 km, bán marathon (21,1 km) và chạy tự do. Cung marathon Bắc Ninh nằm trong **Xem 42 km**.

10 km và bán marathon trong sân được rút gọn để người chạy xem một lượt ngắn. Đồng hồ và số km dùng cùng hệ số trong `src/races.js`. Chế độ đua đường dài có thêm thanh năng lượng.

## Cung đường Bắc Ninh Legacy Marathon

| Chế độ | Nội dung |
| --- | --- |
| Xem 42 km | Bản xem dùng sơ đồ và giờ trước bản cập nhật ngày 28/12/2026. Tự chạy theo pace trong kế hoạch và có thể kéo đến bất cứ km nào |
| Xem 21 km / Đua 21 km | Xuất phát 04:30 ở Lý Thái Tông – Hồ Đôi, vòng sau Tượng đài Lý Thái Tổ, quay đầu ở Huyền Quang tại nút Văn Miếu rồi về Hồ Đôi. Giới hạn 3 giờ 30 phút, đóng cự ly 08:00 |

Giờ và trạm của 21 km đối chiếu với sơ đồ ngày 28/12/2026. Chỗ đặt bàn tiếp sức trong mô phỏng là xấp xỉ. [Sơ đồ 21 km](https://cdn.timanh.vn/zahamarthon/races/content/Untitled-2-06_20261228_131514_47c16e5a.png) · [Sơ đồ 42 km](https://cdn.timanh.vn/zahamarthon/races/content/Untitled-2-05_20261228_131455_f6eaa6c6.png)

Trên thanh xem đường, chấm vàng là địa danh, vạch xanh là trạm nước và vạch đỏ là chốt giờ. Chọn 1× để xem đúng tốc độ theo pace, hoặc 4× và 12× để xem nhanh. Nút **Xem ảnh thật** mở Google Street View ở chỗ đang đứng. Cờ và băng rôn tập trung ở vạch xuất phát, đích và vài mốc km.

Trong **Xem 42 km**, bấm phím di chuyển hoặc dùng cần lái để chuyển sang điều khiển tay. Bấm **Tự chạy** hoặc `Q` để tiếp tục theo kế hoạch. Ngoài phố, giữ `A`/`D` để xoay người và kéo chuột để đổi góc nhìn. Chọn **Địa danh** để tới từng lượt đi ngang.

Biển km, địa danh, trạm và chốt giờ trong phố đọc được từ cả hai hướng. Tọa độ tuyến và giờ chốt đang dùng là dữ liệu tham khảo của bản mô phỏng.

Bấm vào bản đồ nhỏ ở góc (hoặc phím `V`) để mở bản đồ lớn cả cung đường: mình đang ở đâu, đoạn nào đã qua, trạm nước, chốt cắt giờ, địa danh. Lăn chuột hoặc chụm hai ngón để phóng, kéo để dời. Bấm vào cung đường để biết đó là km thứ mấy; khi xem đường thì tới thẳng chỗ đó được. Mở bản đồ thì cuộc chạy tạm dừng.

Trạm tiếp sức đặt theo từng sơ đồ cự ly. Chế độ đua 21 km xếp hạng theo giờ chip, tính từ lúc từng người qua vạch xuất phát.

Đường, hồ và mặt bằng nhà lấy từ bản đồ thật, chỉ dựng nhà nằm sát đường chạy và vài tòa cao nhìn thấy từ xa. Chiều cao nhà đo từ ảnh vệ tinh năm 2023, màu mái theo ảnh chụp từ trên cao. Chừng sáu chục tòa lớn được ghi riêng số tầng, màu tường, kiểu mái theo ảnh. Nhà ống hai bên thì màu tường và cửa sổ chỉ là ước đoán, và không nhà nào đề tên quán. Dải phân cách có ba cỡ (hẹp có lan can, vừa trồng cây, rộng có thảm cỏ), bề rộng đo từ ảnh vệ tinh; xe, dải phân cách, hàng rào cây là vài mẫu làm kỹ rồi lặp lại khắp cung đường.

Công trình tiêu biểu dựng đúng vị trí, hướng và hình khối theo ảnh chụp, không có chi tiết nhỏ. Cổng Đền Cùng đặt theo ảnh từ trên cao nên có thể lệch vài mét. Ban tổ chức không công bố file GPS nên lộ trình được dò theo tên phố trên bản đồ của giải.

## Cung đường Tây Hồ Half Marathon 2026

Trong **Đường chạy**, chọn **Xem** hoặc **Đua** 5 km, 15 km hay 21,0975 km. Trong phần xem trước, kéo thanh hoặc chọn địa danh để đến đoạn cần xem. Phím `V` mở bản đồ lớn. **Cả cung** hiện lộ trình đang chọn và **Cả hồ** hiện toàn bộ khu vực.

| Cự ly | Xuất phát | Đóng đường | Giới hạn | Chốt trên đường |
| --- | --- | --- | --- | --- |
| 5 km | 06:15 | 07:35 | 1 giờ 20 phút | — |
| 15 km | 05:00 | 07:30 | 2 giờ 30 phút | Km 11 lúc 06:50 |
| 21,0975 km | 03:00 | 06:50 | 3 giờ 30 phút | Km 17 lúc 06:00 |

Hai hồ, phố và cây đã được ghi nhận trong [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors, ODbL) nằm trong `public/hotay/map.json`. Mặt bằng nhà kết hợp OpenStreetMap và [Overture Maps Foundation, bản 2026-12-16.0, gồm dữ liệu Google Open Buildings và Microsoft Global ML Building Footprints](https://docs.overturemaps.org/attribution/#buildings). Lan can, hè đá và hàng cây Thanh Niên được bổ sung ở những đoạn có ảnh đối chiếu. Mô hình các địa danh, kích thước cây, chiều cao nhà thiếu dữ liệu và một phần vỉa hè là ước lượng. [Ảnh đối chiếu lan can ven hồ](https://vnexpress.net/ha-noi-chinh-trang-ven-ho-tay-4533815.html) · [Ảnh đường Thanh Niên](https://vietnam.vnanet.vn/vietnamese/long-form/duong-thanh-nien-trong-nhip-song-thu-do-483439.html).

Các tệp `5k.json`, `15k.json` và `hm.json` lưu tim đường, bề rộng, tên phố, trạm và các điểm quay đầu riêng cho từng cung. Cung 5 km quay đầu hai lần ở Quảng Bá. Tim đường được dựng theo sơ đồ người dùng cung cấp và mạng đường OpenStreetMap. Trò chơi dùng chiều dài cự ly của giải cho đồng hồ và mốc km. Vị trí cổng, trạm và mốc là xấp xỉ. Cung Hồ Tây dùng ánh sáng theo giờ chạy ngày 12/04/2026. [Thông tin giải](https://sovhtt.hanoi.gov.vn/giai-chay-tay-ho-half-marathon-chinh-thuc-tro-lai/).

`frontages.json` bổ sung mặt bằng nhà và các khoảng đất sát cung chạy theo dữ liệu bản đồ. Nền khu dân cư, sân lát, vườn và đất canh tác dùng vật liệu khác nhau. Ảnh đường phố giúp đối chiếu nhà sát ngõ Tô Ngọc Vân, khoảng thoáng ven Quảng An và lan can dọc Thanh Niên. [Tô Ngọc Vân](https://www.youtube.com/watch?v=xJiKmSVLgNM) · [Quảng An](https://nhandan.vn/quang-an-mot-trong-nhung-tuyen-duong-thu-vi-nhat-the-gioi-post800964.html) · [Thanh Niên](https://vietnam.vnanet.vn/vietnamese/long-form/duong-thanh-nien-trong-nhip-song-thu-do-483439.html).

Khi thêm giải mới trên cùng khu vực, đặt tệp tuyến mới dưới `public/hotay/`, khai báo thông số trong `src/races.js` và thêm lựa chọn trong `index.html`. Để tạo lại dữ liệu, cài NumPy và DuckDB rồi chạy `python3 tools/build_hotay.py <thư mục lưu dữ liệu> --download --overture`. Chạy `node tools/check_hotay_routes.mjs` để kiểm tra.

## Gắn quảng cáo

Bỏ ảnh vào `public/quang-cao/` rồi ghi tên file vào `public/quang-cao/danh-sach.json`:

```json
{
  "rao": ["nha-tai-tro.png"],
  "nha": [
    { "anh": "quan-ca-phe.png", "ten": "Quán cà phê A", "link": "https://..." },
    "giay-chay.png"
  ]
}
```

| Chỗ | Vị trí | Cỡ ảnh nên dùng |
| --- | --- | --- |
| `rao` | Bạt trên hàng rào, xen kẽ với tên giải, ở khu xuất phát, đích và các mốc km | 1640 x 328 |
| `nha` | Biển trên mặt nhà ven đường, ban đêm sáng đèn | 1024 x 256 |

Nhiều ảnh thì chia lần lượt cho các chỗ. Để trống thì rào chỉ có tên giải, nhà không có biển. Món nào có `link` thì bấm vào biển sẽ hiện nút mở trang đó; chỉ nhận địa chỉ `https://`. Món chỉ có tên file thì để ngắm.

## Mã nguồn

| File | Nội dung |
| --- | --- |
| `src/track.js` | Hình học đường chạy 400 m |
| `src/stadium.js` | Sân, khán đài, khán giả, trời, ánh sáng |
| `src/athlete.js`, `src/gait.js` | Vận động viên (lưới, quần áo, xương) và dáng chạy |
| `tools/build_athletes.py` | Dựng thân hình, khuôn mặt từng người vào `public/athletes/` |
| `src/me.js` | Thông tin người chơi: các lựa chọn, mẫu có sẵn, ảnh hưởng của giày và pace |
| `src/editor.js` | Phòng chỉnh nhân vật |
| `src/mannequin.js`, `src/gear.js` | Dựng người theo chiều cao, cân nặng, nét mặt; mũ, kính, đồng hồ, đai gel |
| `src/shoe.js` | Khuôn giày chạy và hoa văn hai đôi Goya |
| `src/products.js` | Đồ bán thật và chỗ dán link |
| `src/ads.js` | Đọc ảnh quảng cáo cho rào và mặt nhà |
| `src/weather.js`, `src/plan.js`, `src/planner.js` | Thời tiết, cách tính chiến thuật, bảng kế hoạch |
| `src/timeline.js` | Dòng thời gian: pace, giờ tới theo kế hoạch |
| `src/times.js`, `src/lamps.js`, `src/rain.js` | Ánh sáng theo giờ trong ngày, đèn đường, mưa |
| `src/photo.js`, `tools/build_photo.py` | Ảnh chụp bề mặt trong `public/photo/` và cách tạo |
| `src/median.js`, `src/vehicles.js` | Ba mẫu dải phân cách; ô tô, xe máy đỗ |
| `tools/bake_leaves.mjs` | Tạo ảnh chùm lá cho cây |
| `tools/build_mannequin.py` | Dựng khung người tùy chỉnh vào `public/me/` |
| `src/crowd.js` | Khán giả: xếp chỗ, đứng ngồi, vỗ tay |
| `tools/build_crowd.py` | Vẽ sẵn 12 khán giả ở các tư thế vào `public/crowd/` |
| `src/races.js` | Thông số từng cự ly: tốc độ, trạm, mức rút gọn |
| `src/interact.js` | Thở theo nhịp, trạm tiếp sức, sự cố, vẫy tay, đánh ngực |
| `src/course.js` | Xu, nước, tia sét, rào, bàn tiếp sức |
| `src/game.js` | Luật chơi, đối thủ, camera. Các hằng số cân bằng nằm ở đầu file |
| `src/road.js` | Hình học đường chạy trên phố |
| `src/training.js` | Lịch tập từng tuần tính theo ngày giải và nền chạy hiện tại |
| `src/city.js`, `src/landmarks.js` | Mặt đất, cờ, rào, khán giả, bản đồ nhỏ; các công trình Bắc Ninh |
| `src/houses.js`, `src/roadside.js` | Nhà cửa, chỗ gắn biển; cây, tường, cột điện, cầu vượt |
| `src/tour.js` | Thanh kéo khi xem đường |
| `src/atlas.js` | Bản đồ lớn cả cung đường |
| `src/field.js`, `src/herd.js` | Đoàn chạy phong trào: tốc độ, tránh nhau; vẽ hàng trăm người bằng GPU |
| `src/kit.js`, `src/mesher.js` | Chất liệu, chữ vẽ, cờ và cách ghép khối dùng chung |
| `tools/build_bacninh.py` | Dựng `public/bacninh.json` từ bản đồ |
| `tools/bacninh_look.py` | Bảng ghi tay: hàng cây, dải phân cách, kiểu nhà theo từng đoạn đường, từng tòa nhà nhận ra được |
| `tools/bacninh_sources.py` | Tải mái nhà, chiều cao nhà và nhận màu mái quanh cung đường |
| `src/input.js`, `src/audio.js`, `src/hud.js`, `src/effects.js` | Điều khiển, âm thanh, giao diện, hiệu ứng |

## Dựng lại vận động viên

File trong `public/athletes/` đã có sẵn, chơi game không cần bước này. Muốn đổi vóc dáng, khuôn mặt hay thêm người thì sửa `ATHLETES` trong `tools/build_athletes.py` rồi chạy (cần Python với `numpy`, `Pillow` và dữ liệu MakeHuman tải riêng):

```
python tools/build_athletes.py <thư mục dữ liệu MakeHuman>
```

Thêm `--mesh` để chỉ dựng lại hình khối, giữ nguyên ảnh da; ghi thêm tên thì chỉ dựng những người đó (`--mesh lan amara`). Khung người của nhân vật người chơi nằm trong `public/me/`, dựng bằng `python tools/build_mannequin.py <thư mục dữ liệu MakeHuman>`, khoảng 20 giây; các file cần tải thêm ghi ở đầu file đó. Khán giả làm tương tự với `tools/build_crowd.py`, mỗi lần khoảng 35 giây.

## Dựng lại bản đồ Bắc Ninh

`public/bacninh.json` đã có sẵn. Thấy chỗ nào chưa đúng (thiếu cây, sai kiểu nhà, sai số tầng) thì sửa bảng trong `tools/bacninh_look.py`; đổi lộ trình thì sửa `tools/build_bacninh.py`. Sau đó chạy:

```
pip install numpy scipy pillow duckdb pyproj tifffile imagecodecs
python tools/bacninh_sources.py <thư mục chứa dữ liệu bản đồ>
python tools/build_bacninh.py <thư mục chứa dữ liệu bản đồ>
```

Lệnh đầu tải mái nhà, chiều cao nhà và xếp nhóm màu mái từ ảnh Esri World Imagery (chỉ giữ số thứ tự nhóm màu, không lưu ảnh), chỉ cần chạy một lần. Lệnh sau tự tải thêm khoảng 18 MB từ Overpass nếu thư mục chưa có. Thêm `--preview xem.png` để xuất ảnh xem trước.

Sau khi dựng bản đồ, đối chiếu lại các điểm cây với ảnh Esri World Imagery. Ảnh chỉ nằm trong thư mục đệm cục bộ. Dữ liệu trò chơi lưu vị trí và nhóm hình dáng, với kích thước tán ước lượng từ ảnh nhìn từ trên xuống.

```sh
python3 tools/refine_bacninh_trees.py public/bacninh.json --cache /tmp/bacninh-imagery --out public/bacninh.json
```

`node tools/check_bacninh_route.mjs` kiểm tra lần lượt địa danh, cột mốc và từng mét trên tuyến mô phỏng.

Bốn tuyến Bắc Ninh 5, 10, 21 và 42 km dùng chung dữ liệu phố trong `public/bacninh.json`. Để tạo lại tim đường, tải GPX về một thư mục theo tên `5.gpx`, `10.gpx`, `21.gpx`, `42.gpx`. [GPX và sơ đồ của ban tổ chức](https://drive.google.com/drive/folders/1SMwqWiUEoKnfvSW8Tdo5cUu1ysOxEitt).

Dùng kết quả JSON từ truy vấn Overpass `[out:json];way[highway][name](21.160,106.046,21.217,106.085);out tags geom;` để gắn tên phố.

```sh
python3 tools/build_bacninh_routes.py /tmp/bacninh-gpx /tmp/bacninh-streets.json
```

Giao diện chia mốc theo cự ly công bố. Trạm, y tế và chốt cắt giờ lấy theo sơ đồ và được đặt theo km dọc GPX. Vị trí đặt bàn ngoài thực tế có thể chênh so với mô phỏng.
