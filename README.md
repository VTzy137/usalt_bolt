# Chạy đi! Sân vận động 3D

Game chạy bộ 3D trên web, làm bằng [Three.js](https://threejs.org) và Vite. Sân và âm thanh được dựng bằng code. Vận động viên và khán giả là người hư cấu, dựng từ dữ liệu cơ thể người của [MakeHuman](https://github.com/makehumancommunity/makehuman) (giấy phép CC0).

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
| `Space` | Nhảy qua rào |
| `S` / `↓` | Giảm tốc |
| `Q` | Tự giữ chạy |
| `C` | Đổi góc nhìn (5 góc) |
| `R` / `M` / `Esc` | Chạy lại / tắt tiếng / tạm dừng |
| Kéo chuột, lăn chuột | Xoay, phóng camera (nhấp đúp để về mặc định) |

Trên điện thoại có cần điều khiển ảo và nút Tăng tốc, Nhảy.

## Mã nguồn

| File | Nội dung |
| --- | --- |
| `src/track.js` | Hình học đường chạy 400 m |
| `src/stadium.js` | Sân, khán đài, khán giả, trời, ánh sáng |
| `src/athlete.js`, `src/gait.js` | Vận động viên (lưới, quần áo, xương) và dáng chạy |
| `tools/build_athletes.py` | Dựng thân hình, khuôn mặt từng người vào `public/athletes/` |
| `src/crowd.js` | Khán giả: xếp chỗ, đứng ngồi, vỗ tay |
| `tools/build_crowd.py` | Vẽ sẵn 12 khán giả ở các tư thế vào `public/crowd/` |
| `src/course.js` | Xu, nước, tia sét, rào |
| `src/game.js` | Luật chơi, đối thủ, camera. Các hằng số cân bằng nằm ở đầu file |
| `src/input.js`, `src/audio.js`, `src/hud.js`, `src/effects.js` | Điều khiển, âm thanh, giao diện, hiệu ứng |

## Dựng lại vận động viên

File trong `public/athletes/` đã có sẵn, chơi game không cần bước này. Muốn đổi vóc dáng, khuôn mặt hay thêm người thì sửa `ATHLETES` trong `tools/build_athletes.py` rồi chạy (cần Python với `numpy`, `Pillow` và dữ liệu MakeHuman tải riêng):

```
python tools/build_athletes.py <thư mục dữ liệu MakeHuman>
```

Thêm `--mesh` để chỉ dựng lại hình khối, giữ nguyên ảnh da. Khán giả làm tương tự với `tools/build_crowd.py`, mỗi lần khoảng 35 giây.
# usalt_bolt
