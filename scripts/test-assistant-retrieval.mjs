// Checks which guide the assistant picks for everyday questions that are worded
// differently from the guide titles. Offline: the language model is not called.
import assert from "node:assert/strict";
import { createWebLoader } from "./lib/web-component-loader.mjs";

const load = createWebLoader({ "server-only": {} });
const { selectAssistantGuides } = load("lib/assistant-knowledge.ts");
// [question, expected guide (null = out of scope), asked by staff]
const cases = [
  ["Muốn tra cứu bằng thì phải điền gì?", "lookup", false],
  [
    "Tôi quên số hiệu, chỉ nhớ họ tên và ngày sinh thì tìm bằng được không?",
    "lookup",
    false,
  ],
  ["Nhập đúng thông tin rồi mà không ra kết quả", "lookup-empty", false],
  ["Hệ thống báo không tìm thấy văn bằng của tôi", "lookup-empty", false],
  [
    "Công ty nhận được file PDF bằng của ứng viên, kiểm tra thật giả ở đâu?",
    "verify",
    false,
  ],
  ["Quét mã QR trên bằng để làm gì?", "verify", false],
  ["Ứng viên gửi cho tôi một đường link chia sẻ, mở thế nào?", "verify", false],
  ["Em chưa nhận được mã OTP", "account", false],
  ["Sinh viên tải bằng của mình ở đâu?", "account", false],
  ["Em quên mật khẩu thì làm sao?", "account", false],
  ["Các bước duyệt và ký phát hành một văn bằng?", "workflow", true],
  ["Lỗi UNMAPPED_PROGRAM nghĩa là gì?", "program", true],
  ["Tên ngành trong Excel khác tên trong danh mục", "program", true],
  ["Ngày cấp sớm hơn ngày quyết định thì sửa thế nào?", "dates", true],
  ["Hai sinh viên bị trùng số hiệu văn bằng", "numbers", true],
  ["GPA 3.4 mà xếp loại Khá có đúng không?", "grades", true],
  ["Hồ sơ thiếu tên tiếng Anh của ngành để in bằng", "print", true],
  ["Ô Excel bị lỗi công thức khi nhập sổ gốc", "review", true],
  ["Hôm nay thời tiết thế nào?", null, false],
  ["Viết giúp tôi một bài thơ về biển", null, false],
];
let first = 0;
let within = 0;
for (const [question, expected, staff] of cases) {
  const picked = selectAssistantGuides(question, [], staff).map(
    (guide) => guide.id,
  );
  const top = (picked[0] ?? null) === expected;
  const any = expected === null ? !picked.length : picked.includes(expected);
  if (top) first++;
  if (any) within++;
  console.log(
    `${top ? "TOP1" : any ? "TOP2" : "MISS"} | ${question} | ${expected} | ${picked.join(", ") || "-"}`,
  );
}
console.log(
  `Assistant retrieval: ${first}/${cases.length} first choice, ${within}/${cases.length} within the two guides returned.`,
);
assert(within >= 16, "Assistant retrieval regressed below 16/20");
