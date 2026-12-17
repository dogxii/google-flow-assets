# Google Flow Assets

Tạo game asset (sprite, icon, background, UI, spritesheet, animation) bằng Google Flow qua trình duyệt Chrome/Edge đã đăng nhập sẵn.

Generate game assets (sprites, icons, backgrounds, UI, sprite sheets, and animations) via Google Flow using a persistent Chrome/Edge browser profile or existing CDP port.

An [OhMyGame](https://github.com/WhiteTowerAI/ohmygame) v3 plugin (`realx94/google-flow-assets`).

## Cài đặt / Install

```bash
omg plugin add realx94/google-flow-assets
```

## Cấu hình trình duyệt & FFmpeg / Programs Setup

Plugin tự động tìm **Google Chrome**, **Microsoft Edge** và **FFmpeg** (tuỳ chọn để trích xuất GIF / PNG frames từ video animation). Nếu trình duyệt cài ở đường dẫn khác, bạn có thể chỉ định thủ công trong **Plugins › Google Flow Assets › Settings** hoặc qua CLI:

```bash
omg plugin program google-flow-assets chrome "/path/to/chrome"
omg plugin program google-flow-assets edge "/path/to/msedge"
omg plugin program google-flow-assets ffmpeg "/path/to/ffmpeg"
```

## Chế độ Profile / Profile Modes (OhMyGame v3 Sandbox)

- **`dedicated` (mặc định / recommended)**: Khởi chạy tiến trình Chrome/Edge riêng do OhMyGame quản lý (`host.process`) với thư mục profile lưu trong dữ liệu plugin (`<home>/plugin-data/google-flow-assets/browser-profile`). Chỉ cần đăng nhập Google một lần đầu, không xung đột với cửa sổ Chrome cá nhân và tự dọn dẹp sạch khi dừng/gỡ plugin.
- **`cdp-only`**: Kết nối vào cửa sổ Chrome/Edge bạn tự mở sẵn với cờ `--remote-debugging-port=9222` (hữu ích nếu bạn muốn dùng trực tiếp profile trình duyệt hệ thống bên ngoài sandbox).

## Sử dụng / Usage

Mở panel **Google Flow Assets** ở thanh công cụ `+` trong project, hoặc gọi trực tiếp qua CLI / Agent:

```bash
# Kiểm tra kết nối CDP và trình duyệt
omg google-flow-assets status

# Mở trình duyệt với profile riêng và truy cập Google Flow
omg google-flow-assets launch

# Tạo sprite hoặc animation video
omg google-flow-assets generate "pixel art knight holding a glowing sword" --asset-type sprite --aspect-ratio 1:1

# Kiểm tra DOM tab Google Flow (chỉ đọc, không kích hoạt hay mở tab mới)
omg google-flow-assets inspect

# Tải các ảnh/video mới nhất đang hiển thị trên tab Google Flow
omg google-flow-assets capture-latest --count 4

# Dừng tiến trình trình duyệt do plugin quản lý
omg google-flow-assets stop
```

## Phát triển & Phát hành / Develop & Publish

```bash
omg plugin check .
omg plugin dev . --yes
omg plugin shot google-flow-assets
omg plugin publish .
```
