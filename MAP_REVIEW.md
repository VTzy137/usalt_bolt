# Nhật ký rà cung đường

## Mốc đang làm

- Tây Hồ 15 km, km 4,3–4,7 ở Quảng An. Tại km 4,44 (21,057551° Bắc, 105,824168° Đông), thấy một mảng cỏ trống lớn phía bên đường. OpenStreetMap ghi vùng sát đoạn này là đất dự án công viên. Đối chiếu phạm vi, loại bề mặt và ảnh trước khi dựng. [OpenStreetMap](https://www.openstreetmap.org/way/1446451348)
- Sau Quảng An, rà khu Tượng đài Lý Thái Tổ và Hồ Văn Miếu của Bắc Ninh 21 km.
- Bản `bef67fc` đã có gói GitHub Release `website-build`. VPS cần cài bộ tự cập nhật lần đầu qua phiên SSH dùng chung. Dùng `https://run.vtrera.com/build-revision.txt` để xác nhận commit thực sự đang phục vụ.

## Thanh Niên và Chùa Trấn Quốc

- Ở km 8, mô hình cũ lộ nền cỏ giữa hai làn vì hai tuyến OSM được vẽ thành hai dải nhựa rộng 6 m riêng. Trên trích xuất OSM ngày 29/12/2026, khoảng cách tim hai chiều phần lớn khoảng 8 m. Ảnh trực diện và ảnh gần cầu Thủy Trung Tiên công bố tháng 12/2026 cho thấy mặt nhựa sát dải phân cách hẹp, chân sơn đỏ trắng và lan can kim loại. Tài liệu năm 2020 mô tả dải trồng cây. Bài từ tháng 8/2025 nói đến việc tháo tạm đoạn đầu phía Thụy Khuê. Dùng ảnh gần nhất để chọn kiểu dải phân cách trong đoạn đang rà. [Báo Ảnh Việt Nam](https://vietnam.vnanet.vn/vietnamese/long-form/duong-thanh-nien-trong-nhip-song-thu-do-483439.html) · [VOV Giao thông](https://vovgiaothong.vn/newsaudio/do-bo-hang-loat-dai-phan-cach-cung-duong-pho-ha-noi-khoac-ao-moi-don-dai-le-02-9-d46469.html)
- Dữ liệu đối chiếu của đoạn này lấy từ [OpenStreetMap, đường 28190348](https://www.openstreetmap.org/way/28190348) và [OpenStreetMap, đường 196230406](https://www.openstreetmap.org/way/196230406). Bản trích chứa tim đường và lối qua đường, còn bề rộng dải phân cách là ước lượng theo ảnh.
- Đã dựng 8 mảng mặt nhựa nối hai tim đường, 5 đoạn lan can trên chân bê tông đỏ trắng và hai vạch qua đường theo OSM. Các đoạn lan can hở ở chỗ qua đường và nối làn. Dữ liệu sinh từ `tools/build_hotay_frontages.py`, đọc tệp `thanh-nien-osm.json` và lưu vào `public/hotay/frontages.json`. [Bản trích qua API OSM](https://api.openstreetmap.org/api/0.6/map.json?bbox=105.8344,21.0418,105.8397,21.0501)
- Kiểm tra hình học sau ảnh km 8 cho thấy tim mô phỏng đổi làn ở km 8,070 của cung 15 km và km 14,195 của cung HM, cùng tại tọa độ cục bộ x 1534,2 và z 1001,5. Điểm này cách vạch sang chùa đã ghi trên OSM vài chục mét. Dùng một khe dành riêng cho mô phỏng để người chạy không xuyên qua lan can; tại đây chưa có nguồn xác nhận khe thật.
- Đã xem trong Chrome ở km 8,00, 8,04, 8,07, 8,33 của cung 15 km và km 13,93, 14,195 của cung HM. Đã qua `npm run build` và hai script kiểm tra cung Tây Hồ, Bắc Ninh. Script Tây Hồ kiểm tra cả mặt nhựa, vạch qua đường và khoảng hở lan can tại chỗ đổi làn.

## Lượt đã hoàn tất

| Commit | Đoạn đã xem từ góc người chạy | Kết quả |
| --- | --- | --- |
| `bef67fc` | Tây Hồ 5 km tại km 0,95, Tây Hồ 15 km tại km 4,44 và 8,00 | Thêm 6 mặt bằng nhà và 89 vùng mặt đất có dữ liệu nguồn. Đã xem Tô Ngọc Vân, Quảng An, Thanh Niên. Sửa hướng camera và tải cảnh khi nhảy xa. Thời gian mở cảnh trong Chrome dùng GPU phần mềm giảm từ 11,5 xuống 3,3 giây ở Bắc Ninh 42 km và từ 8,9 xuống 3,2 giây ở Tây Hồ 5 km. Đã kiểm tra desktop, mobile và màn hình rộng 320 px. |

Các mốc trên ghi những điểm đã kiểm tra bằng mắt trong mô hình. Các script quét tim đường, mốc km, trạm nước và chốt giờ được chạy riêng cho toàn cung.
