# Kịch bản Demo & Thuyết trình: Hậu kiểm & Phát hiện bất thường (`/anomalies`)

Tài liệu này phục vụ buổi bảo vệ đồ án tốt nghiệp, giúp làm nổi bật giá trị khác biệt của module **Hậu kiểm & Phát hiện bất thường** (`Hybrid Rules · Z-score · Noisy-OR`) so với bước **Kiểm tra dữ liệu đầu vào** (`/import`) và **Xác thực PDF/QR** (`/verify`).

---

## 1. Thông điệp cốt lõi trước hội đồng (30 giây mở đầu)

> *"Trong hệ thống DiplomaChain, chúng em thiết kế **3 tuyến phòng thủ theo chiều sâu (Defense-in-Depth)** thay vì chỉ lưu hash lên Blockchain:*
> 1. ***Tuyến 1 — Tiền kiểm (`/import`):*** *Chặn lỗi định dạng, ánh xạ ngành, trùng số hiệu trước khi ký phát hành.*
> 2. ***Tuyến 2 — Xác thực thụ động (`/verify`):*** *Kiểm tra chữ ký số PAdES và đối chiếu Blockchain khi sinh viên hoặc nhà tuyển dụng chủ động tải file PDF / quét QR.*
> 3. ***Tuyến 3 — Hậu kiểm chủ động 24/7 (`/anomalies`):*** *Tự động đối chiếu mã băm SHA-256 giữa PostgreSQL và sổ cái Hyperledger Fabric, phát hiện hành vi nội gián (duyệt đêm, đột biến thao tác, tự trình tự duyệt), thống kê điểm GPA bất thường bằng Z-score và giám sát hạn chứng thư số PKI/MSP — kể cả khi không có ai mang văn bằng đi xác thực."*

---

## 2. Kịch bản Demo 60 giây: Phát hiện sửa lén CSDL (Database Tampering)

> **Lưu ý an toàn:** Toàn bộ thao tác dưới đây chỉ thay đổi tạm 1 giá trị trên đúng 1 văn bằng đã chọn và **khôi phục nguyên trạng 100% ở Bước 5**. Tuyệt đối không chạy lệnh xóa hoặc sửa hàng loạt.

### Chuẩn bị trước giờ lên thuyết trình
- Hệ thống đang chạy bình thường (`.\run.ps1`), cả PostgreSQL và Hyperledger Fabric đều hoạt động.
- Đã đăng nhập tài khoản **Cán bộ cơ sở chính** hoặc **Quản trị viên** và mở sẵn 2 tab:
  - Tab 1: `http://localhost:3000/anomalies`
  - Tab 2: `http://localhost:3000/certificates`
- Mở sẵn 1 cửa sổ PowerShell tại thư mục dự án.

---

### Bước 1 — Chọn 1 văn bằng đã neo Blockchain (`COMMITTED`) để làm mẫu (10 giây)

Chạy lệnh sau trong PowerShell để lấy `diploma_id`, `version_id`, số hiệu và xếp loại gốc hiện tại của 1 văn bằng đã ghi nhận lên Fabric:

```powershell
docker exec -i diplomachain-postgres-1 psql -U diplomachain_admin -d diplomachain -c @"
SELECT
  d.id AS diploma_id,
  dv.id AS version_id,
  d.certificate_no,
  dv.version,
  dv.payload->>'fullName' AS full_name,
  dv.payload->>'grade' AS original_grade,
  left(dv.payload_hash, 16) AS stored_hash_prefix
FROM diplomas d
JOIN diploma_versions dv
  ON dv.diploma_id = d.id AND dv.version = d.current_version
JOIN blockchain_anchors ba
  ON ba.version_id = dv.id AND ba.event_type = 'ISSUE' AND ba.status = 'COMMITTED'
WHERE d.status = 'ACTIVE'
ORDER BY d.updated_at DESC
LIMIT 3;
"@
```

Ghi lại 3 giá trị của 1 dòng mẫu:
- `DIPLOMA_ID` (ví dụ: `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`)
- `VERSION_ID`
- `ORIGINAL_GRADE` (ví dụ: `Khá` hoặc `Giỏi`)

**Lời thoại khi trình diễn:**
> *"Hiện tại trên màn hình Hậu kiểm (`/anomalies`), chỉ số sức khỏe toàn vẹn đạt mức an toàn và khi bấm **Đối chiếu DB–Fabric**, hệ thống xác nhận **0 sai lệch** giữa PostgreSQL và sổ cái Hyperledger Fabric."*

---

### Bước 2 — Giả lập tấn công sửa lén trực tiếp trong PostgreSQL (15 giây)

Giả lập tình huống kẻ tấn công hoặc quản trị viên nội bộ can thiệp thẳng vào PostgreSQL để nâng xếp loại văn bằng thành `Xuất sắc` (hoàn toàn bỏ qua API, bỏ qua `/import` và không tạo bản ghi nhật ký nghiệp vụ):

```powershell
$diplomaId = "<DIPLOMA_ID>"
$versionId = "<VERSION_ID>"

docker exec -i diplomachain-postgres-1 psql -U diplomachain_admin -d diplomachain -c @"
UPDATE diploma_versions
SET payload = jsonb_set(payload, '{grade}', '"Xuất sắc (BỊ SỬA LÉN)"', true)
WHERE id = '$versionId';

UPDATE diplomas
SET updated_at = NOW()
WHERE id = '$diplomaId';
"@
```

**Lời thoại khi trình diễn:**
> *"Giả sử có đối tượng chiếm được quyền truy cập cơ sở dữ liệu PostgreSQL và sửa trực tiếp xếp loại tốt nghiệp của văn bằng này. Thao tác này đi vòng qua hoàn toàn bước Kiểm tra dữ liệu `/import`, và nếu không có ai đi xác thực `/verify` thì hệ thống thông thường sẽ không hề hay biết."*

---

### Bước 3 — Kích hoạt đối chiếu & Bắt quả tang sai lệch `CRITICAL 100/100` (20 giây)

1. Quay lại Tab 1 (`http://localhost:3000/anomalies`).
2. Nhấn nút chính **Đối chiếu DB–Fabric** (trên thanh công cụ hoặc trong thẻ khiên an toàn).
3. Hệ thống lập tức:
   - Hạ **Chỉ số sức khỏe toàn vẹn** xuống trạng thái đỏ **Ưu tiên xử lý ngay**.
   - Xuất hiện cảnh báo **`CRITICAL · 100/100`** gắn nhãn **`DB ↔ FABRIC`** với mã **`HASH_MISMATCH`** (*Sai lệch mã băm dữ liệu*).
4. Bấm **Phân tích** trên dòng cảnh báo để mở ngăn điều tra chi tiết:
   - Mở mục **Bằng chứng kỹ thuật chi tiết (JSON)** cho hội đồng xem trực tiếp 3 mã băm:
     - `databasePayloadHash`: mã SHA-256 vừa tính lại từ payload đã bị sửa lén (đã thay đổi hoàn toàn).
     - `storedPayloadHash`: mã SHA-256 gốc trong CSDL.
     - `fabricPayloadHash`: mã SHA-256 bất biến truy vấn trực tiếp từ **Hyperledger Fabric** (`QueryDiplomaAnchor`).
   - Nhấn mạnh thêm: *"Ngay cả khi kẻ tấn công sửa luôn cả cột `payload_hash` trong PostgreSQL cho khớp với dữ liệu giả, bước đối chiếu với `fabricPayloadHash` trên sổ cái Hyperledger Fabric vẫn phát hiện ngay lập tức."*
   - Bấm **In báo cáo kiểm toán** hoặc **Minh chứng JSON** để chứng minh khả năng xuất biên bản pháp lý phục vụ điều tra.

---

### Bước 4 — Giới thiệu nhanh 3 lớp hậu kiểm còn lại (15 giây)

Ngay trên màn hình `/anomalies`, chỉ nhanh cho hội đồng thấy 3 tính năng bổ trợ:
1. **Tab Bộ quy tắc hậu kiểm (20 quy tắc / 4 trụ cột):** Lọc nhanh theo từng trụ cột (*Toàn vẹn & Blockchain*, *Dữ liệu học vụ & Z-score*, *Hành vi vận hành*, *Quy trình & Biến động*), giải thích cách mô hình **Noisy-OR** cộng hưởng điểm khi nhiều tín hiệu cùng xuất hiện trên 1 văn bằng.
2. **Nút Chứng thư PKI:** Mở modal **Certificate Watchdog** kiểm tra hạn chứng thư ký số PDF PAdES và ví MSP Hyperledger Fabric (tự động chạy `07:00` hàng ngày).
3. **Nút Telegram:** Minh họa cơ chế tự động đẩy cảnh báo mức `CRITICAL/HIGH` ra kênh quản trị Telegram.

---

### Bước 5 — Khôi phục nguyên trạng CSDL ngay sau khi Demo

Chạy lệnh sau để trả `payload->>'grade'` về đúng giá trị ban đầu (`ORIGINAL_GRADE`), sau đó bấm **Đối chiếu DB–Fabric** và đóng cảnh báo thử nghiệm kèm ghi chú kiểm thử:

```powershell
$versionId = "<VERSION_ID>"
$originalGrade = "<ORIGINAL_GRADE>" # Ví dụ: Khá hoặc Giỏi

docker exec -i diplomachain-postgres-1 psql -U diplomachain_admin -d diplomachain -c @"
UPDATE diploma_versions
SET payload = jsonb_set(payload, '{grade}', to_jsonb('$originalGrade'::text), true)
WHERE id = '$versionId';
"@
```

Sau khi khôi phục:
- Vào ngăn **Phân tích** của cảnh báo vừa tạo, bấm **Đánh giá lại ngay** để xác nhận hồ sơ sạch trở lại.
- Nhập ghi chú: `"Hoàn tất kịch bản demo đối chiếu DB-Fabric và đã khôi phục dữ liệu gốc"` rồi bấm **Xác nhận đã xử lý**.

---

## 3. Bộ câu hỏi phản biện hội đồng hay hỏi & Cách trả lời chuẩn

| Câu hỏi của hội đồng | Hướng trả lời ngắn gọn, chắc chắn |
| :--- | :--- |
| **1. Hệ thống đã có bước Kiểm tra dữ liệu khi nhập Excel (`/import`) và Xác thực PDF (`/verify`) rồi, tại sao cần thêm `/anomalies`?** | `/import` là **tiền kiểm** (chỉ chạy trước khi cấp bằng), `/verify` là **xác thực thụ động** (chỉ chạy khi có người mang bằng đi kiểm tra). `/anomalies` là **hậu kiểm chủ động 24/7** sau phát hành: tự phát hiện sửa lén trực tiếp trong CSDL (đối chiếu DB ↔ Fabric), phát hiện bất thường hành vi nội bộ (duyệt đêm, đột biến thu hồi), phát hiện trùng nhân thân xuyên đợt khác MSSV và cảnh báo sắp hết hạn chứng thư số PKI/MSP. |
| **2. Module này có dùng AI / Machine Learning thật không? Train bằng dữ liệu gì?** | Em **không** dùng mô hình học sâu hộp đen (Deep Learning) vì bài toán quản lý văn bằng yêu cầu **tính giải thích minh bạch 100% (explainability)** cho kiểm toán. Em xây dựng kiến trúc **Hybrid Rules + Statistical Z-score + Noisy-OR Risk Scoring**: luật nghiệp vụ rõ ràng + phát hiện ngoại lai thống kê Z-score theo từng nhóm (Ngành + Năm tốt nghiệp) + mô hình xác suất Noisy-OR kết hợp hệ số cộng hưởng đa trụ cột để xếp hạng mức rủi ro `0–100`. |
| **3. Nếu dữ liệu bị sửa lén trong PostgreSQL thì hệ thống có tự sửa lại được không?** | Hệ thống cố ý **không tự ghi đè ngược** dữ liệu để bảo toàn hiện trường kiểm toán (forensic evidence). Thay vào đó, hệ thống lập tức gắn cờ `CRITICAL 100/100`, lưu nguyên bộ 3 mã băm (`databasePayloadHash`, `storedPayloadHash`, `fabricPayloadHash`), bắn cảnh báo Telegram và cho phép cán bộ xuất **Biên bản minh chứng kiểm toán (JSON/PDF)** để đối soát với sổ gốc và khôi phục theo quy trình có phê duyệt. |
| **4. Tại sao lại dùng mô hình Noisy-OR để cộng điểm thay vì cộng tuyến tính thông thường?** | Nếu cộng tuyến tính, 3 cảnh báo nhỏ mức `35` sẽ vọt lên `105` (gây báo động giả). Mô hình xác suất **Noisy-OR** ($P = 1 - \prod (1 - p_i)$) giữ điểm hội tụ mượt trong khoảng `[0, 100]`, không bao giờ thấp hơn tín hiệu lớn nhất, và chỉ tăng trọng số cộng hưởng (`+8`/trụ cột) khi bất thường xuất hiện đồng thời trên **nhiều trụ cột khác nhau** (ví dụ: vừa duyệt lúc 2h sáng vừa có GPA lệch chuẩn Z-score). |
