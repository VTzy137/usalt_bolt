# Chạy đi! Sân vận động 3D

Trang web 3D cho người chạy bộ: xem trước cung đường Bắc Ninh Legacy Marathon, lên kế hoạch pace theo thời tiết ngày chạy, và chạy thử như chơi game. Làm bằng [Three.js](https://threejs.org) và Vite. Sân và âm thanh được dựng bằng code. Vận động viên và khán giả là người hư cấu, dựng từ dữ liệu cơ thể người của [MakeHuman](https://github.com/makehumancommunity/makehuman) (giấy phép CC0). Cung đường Bắc Ninh Legacy Marathon dựng từ dữ liệu [OpenStreetMap](https://www.openstreetmap.org/copyright) (© OpenStreetMap contributors) và [Overture Maps](https://docs.overturemaps.org/attribution/), giấy phép ODbL; chiều cao nhà đo từ [Google Open Buildings 2.5D Temporal](https://sites.research.google/gr/open-buildings/temporal/), giấy phép CC BY 4.0. Ảnh mặt đường, vỉa hè, cỏ, tường, vỏ cây, lá lấy từ [Poly Haven](https://polyhaven.com) và [ambientCG](https://ambientcg.com), giấy phép CC0. Dự báo thời tiết từ [Open-Meteo](https://open-meteo.com) hoặc [MET Norway](https://api.met.no), giấy phép CC BY 4.0. Đây là trang làm cho vui, không phải sản phẩm của ban tổ chức giải.

## Chạy thử

```
npm install
npm run dev
```

Cho người cùng mạng Wi-Fi/LAN vào chơi: `npm run share`, rồi gửi họ địa chỉ ở dòng `Network` mà lệnh in ra. Nhấn `Ctrl+C` để ngừng chia sẻ.

Đóng gói để đưa lên web: `npm run build`, kết quả nằm trong `dist/`.

## Điều khiển

| Phím | Tác dụng |
| --- | --- |
| `W` / `↑` | Chạy |
| `A` `D` / `←` `→` | Sang trái, sang phải |
| `Shift` | Tăng tốc (tốn thể lực) |
| `Space` | Nhảy qua rào; sát vạch đích thì đánh ngực về đích |
| `F` | Thở theo nhịp: bấm khi vòng tròn khép lại |
| `X` | Quay đầu chạy ngược đường, bấm lần nữa để chạy xuôi (chỉ bị nhắc, không bị chặn) |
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

Trên điện thoại có cần điều khiển ảo và nút Tăng tốc, Nhảy, Vẫy, Gel, Quay đầu. Các lời nhắc hiện trên màn hình đều chạm vào được.

## Nhân vật

Bấm "Tùy chỉnh người chạy" ở màn hình đầu để mở phòng chỉnh nhân vật. Đổi cung đường, cự ly thì bấm "Đường chạy"; cách điều khiển nằm sau nút "Hướng dẫn". Có 10 mẫu người Việt chọn sẵn và nút ngẫu nhiên, sau đó sửa tiếp từng thứ:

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

Muốn gắn link bán hàng thì mở `src/products.js`, dán địa chỉ `https://...` vào `link` của món đó (có sẵn chỗ cho hai đôi giày, đồng hồ và gel). Có link thì nút "Xem ..." hiện ngay dưới món đó trong phòng chỉnh nhân vật, để trống thì không hiện gì.

## Kế hoạch chạy và thời tiết

Lấy dự báo thật cho sáng 10/1/2027 ở Bắc Ninh, hoặc tự chỉnh nhiệt độ, độ ẩm, mưa phùn, mưa nhỏ, mưa to. Từ đó và từ mục tiêu trong phòng chỉnh nhân vật, trang tính ra pace từng đoạn, giờ tới từng mốc, lượng nước, số gel. Công thức nằm ở `src/plan.js`, thời tiết ở `src/weather.js`.

- Ảnh hưởng của nóng ẩm dựa trên bảng nhiệt độ cộng điểm sương của [Mark Hadley](https://maximumperformancerunning.blogspot.com/2013/07/temperature-dew-point.html) và nghiên cứu [El Helou 2012](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0037407).
- Tinh bột theo [PMC4008807](https://pmc.ncbi.nlm.nih.gov/articles/PMC4008807), nước uống theo [PMC11911277](https://pmc.ncbi.nlm.nih.gov/articles/PMC11911277/).
- Mưa không làm kế hoạch chậm đi. Nghiên cứu mới chỉ đo được mưa rất to (40 mm/giờ) ở 5°C làm chạy tốn sức hơn ([2013](https://pubmed.ncbi.nlm.nih.gov/23371827/), [2019](https://pubmed.ncbi.nlm.nih.gov/31694361/)), chưa có con số nào cho trời mát. Trang chỉ nhắc chừa sẵn vài phút khi mưa to.
- Cung đường coi như phẳng: đo trên mô hình độ cao [Copernicus DEM 30 m](https://registry.opendata.aws/copernicus-dem/), mặt đường cao 3,5 tới 9,5 m, không qua cầu hay hầm nào; lên xuống chỉ làm lệch chừng một giây cả giải.
- Đây là gợi ý, không phải lời khuyên y tế.

Dự báo lấy từ Open-Meteo, báo trước được khoảng 16 ngày, nhưng gói miễn phí chỉ cho dùng [phi thương mại](https://open-meteo.com/en/terms). Vì vậy hễ có ảnh quảng cáo trong phố hoặc link bán hàng thì trang tự chuyển sang [MET Norway](https://api.met.no/doc/License) (CC BY 4.0), báo trước khoảng 9 ngày. Kiếm tiền kiểu khác, ví dụ gắn AdSense, thì đổi `EARNING` thành `true` trong `src/weather.js`. Trang đông khách thì MET Norway [yêu cầu](https://api.met.no/doc/TermsOfService) gọi qua máy chủ của mình thay vì gọi thẳng từ trình duyệt.

## Thời điểm

Cung đường Bắc Ninh có hai cách xem: đúng giờ và thời tiết ngày chạy, hoặc ban ngày cho dễ nhìn. Đúng giờ thì xuất phát 3:30 lúc trời còn tối, khoảng 5:45 hửng sáng, mặt trời mọc khoảng 6:35 (tính cho Bắc Ninh ngày 10/1/2027). Sáng hôm đó trăng mới khoảng hai ngày tuổi và chưa mọc, nên ban đêm chỉ có đèn đường và ánh sáng mờ của thành phố.

Sân vận động chọn được sáng sớm, theo giờ giải, ban ngày, hoàng hôn, ban đêm.

## Cự ly

100 m, 200 m, 400 m, 800 m, 10 km, bán marathon (21,1 km), marathon (42,2 km) và chạy tự do.

Ba cự ly dài được rút gọn để chơi trong khoảng 6 tới 10 phút, pace mục tiêu nào cũng vậy; đồng hồ và số km vẫn tính như chạy thật. Muốn đổi thì sửa `scale` trong `src/races.js`. Chạy dài có thêm thanh năng lượng: cạn là "đụng tường", chạy chậm hẳn cho tới khi ăn gel.

## Cung đường Bắc Ninh Legacy Marathon

| Chế độ | Nội dung |
| --- | --- |
| 42K rút gọn | 15 đoạn đáng xem nhất, đúng tỉ lệ thật, khoảng 17 phút với pace 5:30. Giữa hai đoạn có bản đồ báo đang ở đâu |
| 42K đủ | Chạy trọn 42,2 km theo đúng pace mục tiêu: pace 5:30 thì gần 4 tiếng |
| Xem trước đường | Kéo tới đâu xem tới đó, không tính giờ, có pace và giờ tới theo kế hoạch |

Thanh kéo khi xem đường: chấm vàng là địa danh, vạch xanh là trạm nước, vạch đỏ là chốt cắt giờ. Bấm 1×, 4×, 12× để tự chạy dọc cung đường nhanh hay chậm. Nút "Xem ảnh thật" mở Google Street View ở đúng chỗ và đúng hướng đang nhìn. Cờ và băng rôn chỉ có ở gần vạch xuất phát, đích và thưa thớt ở các mốc km. Người điều hướng chỉ đứng ở trạm nước và chỗ rẽ, thêm một nhóm nhỏ ở vạch xuất phát và đích.

Bấm vào bản đồ nhỏ ở góc (hoặc phím `V`) để mở bản đồ lớn cả cung đường: mình đang ở đâu, đoạn nào đã qua, trạm nước, chốt cắt giờ, địa danh. Lăn chuột hoặc chụm hai ngón để phóng, kéo để dời. Bấm vào cung đường để biết đó là km thứ mấy; khi xem đường thì tới thẳng chỗ đó được. Mở bản đồ thì cuộc chạy tạm dừng.

Hai chế độ đua có trạm nước mỗi 1,5 km, có cả hoa quả; phần xem đường đặt trạm theo bản đồ của giải. Hai bên đường có rào. Người chạy phong trào giữ tốc độ từ sub 4:30 trở lên; họ xuất phát trước để lúc nào phía trước cũng có người mà đuổi. Bảng kết quả xếp theo giờ chip, tính từ lúc từng người qua vạch xuất phát.

Đường, hồ và mặt bằng nhà lấy từ bản đồ thật, chỉ dựng nhà nằm sát đường chạy và vài tòa cao nhìn thấy từ xa. Chiều cao nhà đo từ ảnh vệ tinh năm 2023, màu mái theo ảnh chụp từ trên cao. Chừng sáu chục tòa lớn được ghi riêng số tầng, màu tường, kiểu mái theo ảnh. Nhà ống hai bên thì màu tường và cửa sổ chỉ là ước đoán, và không nhà nào đề tên quán. Dải phân cách có ba cỡ (hẹp có lan can, vừa trồng cây, rộng có thảm cỏ), bề rộng đo từ ảnh vệ tinh; xe, dải phân cách, hàng rào cây là vài mẫu làm kỹ rồi lặp lại khắp cung đường.

Công trình tiêu biểu dựng đúng vị trí, hướng và hình khối theo ảnh chụp, không có chi tiết nhỏ. Cổng Đền Cùng đặt theo ảnh từ trên cao nên có thể lệch vài mét. Ban tổ chức không công bố file GPS nên lộ trình được dò theo tên phố trên bản đồ của giải.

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
| `src/road.js` | Hình học đường chạy trên phố, chuyển đoạn trong bản rút gọn |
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
