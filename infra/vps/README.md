# Hướng dẫn đẩy DiplomaChain lên VPS Ubuntu (Chỉ 3 bước)

Bộ công cụ trong `infra/vps/` đã tự động hóa trọn gói toàn bộ hạ tầng: **Docker + PostgreSQL 18 + Hyperledger Fabric 2.5 (kênh `diploma`, chaincode `educert`, ví phát hành ABAC mã hóa AES-256-GCM) + Chữ ký số PAdES B-T (TSA/OCSP/CRL) + NestJS API + Next.js Web + Caddy Reverse Proxy (tự động SSL HTTPS)**.

---

## 1. Cấu hình VPS khuyến nghị

- **Hệ điều hành**: **Ubuntu 22.04 LTS** hoặc **Ubuntu 24.04 LTS** (64-bit, x86_64).
- **Cấu hình chạy đầy đủ cả mạng Blockchain Hyperledger Fabric**:
  - **4 vCPU · 4 GB – 8 GB RAM · 40 GB SSD/NVMe** *(nếu VPS 4 GB RAM, script tự động tạo thêm 4 GB Swap để chạy mượt cả Fabric + Next.js build)*.
- **Cấu hình tiết kiệm (tắt Fabric tạm bằng `--no-fabric`)**:
  - **2 vCPU · 2 GB – 4 GB RAM · 25 GB SSD**.
- **Cổng mạng (Firewall / Security Group trên nhà cung cấp VPS)**:
  - Chỉ cần mở **`22` (SSH)**, **`80` (HTTP)** và **`443` (HTTPS)**.
  - Tất cả các cổng nội bộ (`3000`, `3001`, `3318`, `5432`, `7050–9054`) đều khóa kín tại `127.0.0.1` bên trong VPS để đảm bảo an toàn tuyệt đối.

---

## 2. Triển khai lần đầu khi vừa nhận VPS (3 lệnh duy nhất)

SSH vào VPS (`ssh root@<IP_VPS>` hoặc tài khoản `ubuntu`), sau đó chạy lần lượt:

### Bước 1 — Tải mã nguồn từ GitHub về VPS
```bash
git clone https://github.com/giangcr7/datn.git /opt/diplomachain
cd /opt/diplomachain
```
*(Nếu repo ở chế độ Private, tạo Personal Access Token trên GitHub hoặc gắn Deploy SSH Key để clone).*

### Bước 2 — Cài đặt tự động Docker, Node.js 24 LTS, Caddy, Swap & Firewall
```bash
sudo bash infra/vps/bootstrap-ubuntu.sh
```

### Bước 3 — Triển khai toàn bộ hệ thống (hỗ trợ cả IP lẫn Tên miền)

- **Cách A — Chưa có tên miền (chạy ngay bằng địa chỉ IP của VPS):**
  ```bash
  bash infra/vps/deploy-vps.sh --domain <IP_VPS>
  ```
  > Sau khi chạy xong, mở ngay trình duyệt tại `http://<IP_VPS>`.

- **Cách B — Đã có tên miền trỏ bản ghi `A` về IP của VPS (tự động có HTTPS xanh ổ khóa):**
  ```bash
  bash infra/vps/deploy-vps.sh --domain vanbang.tenmien-cua-anh.vn
  ```
  > Caddy sẽ tự động xin chứng chỉ SSL Let's Encrypt miễn phí và mở tại `https://vanbang.tenmien-cua-anh.vn`.
  > *(Lưu ý: Nếu chạy trên Chrome bằng HTTPS tên miền, tính năng **Thông báo nổi trên trình duyệt Chrome** và **Camera quét mã QR** sẽ hoạt động đầy đủ 100% trên mọi thiết bị!)*

### Xem tài khoản Quản trị (`ADMIN`) và Nhà trường (`UNIVERSITY`) vừa khởi tạo
Ngay sau khi Bước 3 báo `DIPLOMACHAIN DA SAN SANG TREN VPS!`, xem mật khẩu khởi tạo lần đầu bằng lệnh:
```bash
sudo cat /etc/diplomachain/bootstrap-credentials.txt
```
*(Sau khi đăng nhập và đổi mật khẩu lần đầu xong, anh có thể xóa file text này bằng `sudo rm -f /etc/diplomachain/bootstrap-credentials.txt`).*

---

## 3. Cấu hình thêm Gmail OTP, Telegram Bot hoặc AI (Tùy chọn)

Mở file cấu hình Backend hoặc Frontend trên VPS để điền khóa thật khi cần:

1. **Cấu hình gửi Email OTP / Chia sẻ văn bằng & Cảnh báo Telegram (`apps/api/.env`)**:
   ```bash
   nano /opt/diplomachain/apps/api/.env
   ```
   Điền các dòng:
   ```env
   EMAIL_USER=email-cua-anh@gmail.com
   EMAIL_PASS=xxxx-xxxx-xxxx-xxxx
   EMAIL_FROM="Trường Đại học Thủy Lợi <email-cua-anh@gmail.com>"
   TELEGRAM_BOT_TOKEN=...
   TELEGRAM_CHAT_ID=...
   ```
   Sau đó khởi động lại API:
   ```bash
   sudo systemctl restart diplomachain-api
   ```

2. **Cấu hình Trợ lý văn bằng AI (`apps/web/.env.local`)**:
   ```bash
   nano /opt/diplomachain/apps/web/.env.local
   ```
   Sau đó khởi động lại Web:
   ```bash
   sudo systemctl restart diplomachain-web
   ```

---

## 4. Khi sửa code ở máy cá nhân và muốn đẩy bản mới lên VPS

1. Ở máy cá nhân: `git push` lên nhánh `main` như bình thường.
2. SSH vào VPS, chạy **đúng 1 lệnh**:
   ```bash
   cd /opt/diplomachain && bash infra/vps/update-vps.sh
   ```
   *(Script tự động `git pull`, chạy Prisma migration mới nếu có, build lại API/Web và restart dịch vụ mà **giữ nguyên 100% cơ sở dữ liệu PostgreSQL, sổ cái Blockchain và các tệp PDF văn bằng đã ký**).*

---

## 5. Các lệnh quản trị & kiểm tra nhanh trên VPS

| Tác vụ | Câu lệnh trên VPS |
| :--- | :--- |
| Kiểm tra trạng thái dịch vụ | `sudo systemctl status diplomachain-api diplomachain-web diplomachain-pki caddy` |
| Xem log Backend API trực tiếp | `sudo journalctl -u diplomachain-api -f` |
| Xem log Frontend Web trực tiếp | `sudo journalctl -u diplomachain-web -f` |
| Xem các container Postgres & Fabric | `docker ps` |
| Đổi từ chạy IP sang Tên miền HTTPS | `bash infra/vps/deploy-vps.sh --domain vanbang.tenmien-moi.vn` |
