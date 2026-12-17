import type { AssistantAnswer, AssistantSource } from "./diploma-assistant";

export interface AssistantGuide extends AssistantSource {
  question: string;
  body: string;
  steps: string[];
  keywords: string[];
  staffOnly?: boolean;
  issueCodes?: string[];
}

export const assistantGuides: AssistantGuide[] = [
  {
    id: "lookup",
    title: "Mở trang Tra cứu văn bằng",
    href: "/search",
    question: "Tra cứu thông tin văn bằng trong sổ gốc cần nhập những gì?",
    body: "Dạ để tra cứu văn bằng trên hệ thống, mình chỉ cần nhập họ tên, ngày sinh kèm ít nhất một mã định danh (MSSV, số hiệu văn bằng hoặc số vào sổ) là tra được ngay ạ. Các ô ngành học hay năm tốt nghiệp là tùy chọn — nếu chưa nhớ chính xác thì mình cứ để trống, vì thông tin nào đã điền sẽ cần khớp hoàn toàn với hồ sơ gốc. Vì bảo mật dữ liệu cá nhân nên mình thao tác trực tiếp ở trang Tra cứu giúp em nhé!",
    steps: [
      "Mở trang Tra cứu văn bằng, điền đúng họ tên và ngày sinh.",
      "Nhập ít nhất một mã: MSSV, số hiệu bằng hoặc số vào sổ (các trường khác có thể bỏ trống nếu không chắc chắn).",
      "Bấm Tra cứu thông tin để xem kết quả; nếu muốn kiểm tra file PDF ký số hoặc mã QR thì mình chuyển qua mục Xác thực văn bằng.",
    ],
    keywords: [
      "tra cuu",
      "tim bang",
      "tim van bang",
      "thong tin van bang",
      "nhap nhung gi",
      "can nhap gi",
      "nhap gi",
      "mssv",
      "so hieu",
      "so vao so",
      "so goc",
    ],
  },
  {
    id: "lookup-empty",
    title: "Thử lại tại Tra cứu văn bằng",
    href: "/search",
    question: "Vì sao tra cứu văn bằng báo không tìm thấy kết quả?",
    body: "Nếu hệ thống báo chưa tìm thấy văn bằng, thường là do dấu tiếng Việt của họ tên, định dạng ngày sinh chưa khớp hoặc mình điền thêm các trường tùy chọn nhưng bị lệch so với hồ sơ gốc ạ. Một trường hợp khác là hồ sơ văn bằng đang trong quá trình chờ ký số và ghi nhận lên blockchain nên chưa xuất hiện ở sổ tra cứu công khai.",
    steps: [
      "Kiểm tra lại dấu tiếng Việt trong họ tên, ngày tháng năm sinh và mã MSSV / số hiệu / số vào sổ.",
      "Thử xóa bớt các ô tùy chọn chưa chắc chắn và chỉ giữ lại Họ tên + Ngày sinh + 1 mã định danh.",
      "Nếu văn bằng vừa mới xét tốt nghiệp hoặc vẫn không tìm thấy, mình liên hệ phòng quản lý đào tạo để cán bộ kiểm tra trạng thái phát hành nhé.",
    ],
    keywords: [
      "khong tim thay",
      "khong ra ket qua",
      "tra khong ra",
      "chua thay bang",
      "sai thong tin",
      "khong co ket qua",
    ],
  },
  {
    id: "verify",
    title: "Mở trang Xác thực liên kết chia sẻ & PDF",
    href: "/verify",
    question: "Xác thực liên kết chia sẻ, mã QR bảo mật và tệp PDF văn bằng thực hiện như thế nào?",
    body: "Dạ để bảo vệ dữ liệu cá nhân, hệ thống chỉ mở thông tin xác thực qua liên kết chia sẻ có thời hạn (?share=...) hoặc mã QR bảo mật do chính sinh viên cấp, hoặc đối chiếu trực tiếp chữ ký số trên file PDF (tối đa 10 MB) tại cổng Xác thực nhé (trong khung chat này em không nhận file và không tự kết luận bằng thật/giả giúp mình được ạ).",
    steps: [
      "Mở trang Xác thực văn bằng, dán liên kết chia sẻ (?share=...) do ứng viên cung cấp hoặc quét mã QR chia sẻ bảo mật.",
      "Nếu đơn vị có tệp PDF văn bằng gốc, chuyển sang tab Kiểm tra tệp PDF thật / giả để đối chiếu chữ ký số và sổ cái.",
      "Xem chi tiết trạng thái chữ ký số PKI và đối chiếu Hyperledger Fabric hiển thị ngay trên màn hình.",
    ],
    keywords: [
      "xac thuc",
      "kiem tra bang",
      "kiem tra van bang",
      "pdf",
      "ma qr",
      "quet qr",
      "share",
      "hop le",
      "that hay gia",
      "camera",
      "chu ky so",
      "lien ket chia se",
    ],
  },
  {
    id: "account",
    title: "Đăng nhập cổng Sinh viên",
    href: "/login/student",
    question: "Sinh viên đăng nhập, kích hoạt tài khoản và tải PDF văn bằng ở đâu?",
    body: "Dạ sinh viên đăng nhập bằng tài khoản nhà trường cấp, hoặc tự kích hoạt lần đầu bằng MSSV và email sinh viên qua mã OTP ạ. Sau khi vào mục Văn bằng của tôi, mình có thể tải file PDF ký số ngay khi văn bằng đã được phát hành và cho phép tải, đồng thời tạo liên kết chia sẻ có thời hạn cho nhà tuyển dụng. Em không truy cập được tài khoản riêng nên mình tuyệt đối đừng gửi mật khẩu hay mã OTP vào khung chat nhé!",
    steps: [
      "Vào trang Đăng nhập (vai trò Sinh viên); nếu chưa có mật khẩu thì chọn Kích hoạt ngay hoặc Quên mật khẩu để nhận mã OTP qua email.",
      "Đăng nhập xong, mở mục Văn bằng của tôi để xem thông tin, tải file PDF ký số hoặc tạo liên kết chia sẻ.",
      "Nếu không nhận được OTP hoặc chưa thấy văn bằng hiển thị, mình liên hệ bộ phận quản lý văn bằng của trường để được hỗ trợ kiểm tra hồ sơ.",
    ],
    keywords: [
      "dang nhap",
      "tai khoan",
      "kich hoat",
      "otp",
      "quen mat khau",
      "mat khau",
      "tai pdf",
      "tai bang",
      "tai van bang",
      "van bang cua toi",
      "bang cua toi",
      "duoc cap chua",
      "chia se van bang",
    ],
  },
  {
    id: "workflow",
    title: "Mở Hồ sơ cấp văn bằng",
    href: "/diploma-records",
    staffOnly: true,
    question:
      "Cán bộ tại cơ sở chính xử lý hồ sơ và phát hành văn bằng theo quy trình nào?",
    body: "Dạ hệ thống hiện vận hành theo mô hình một cơ sở chính TP.HCM do cán bộ được phân quyền trực tiếp xử lý trọn quy trình (không phải chuyển duyệt qua cơ sở Hà Nội). Quy trình gồm nhập dữ liệu, rà soát lỗi, duyệt ký số và chờ mạng blockchain xác nhận giao dịch. Anh/chị lưu ý bước bấm duyệt chưa đồng nghĩa giao dịch đã ghi xong lên chuỗi, và các bản PDF đã ký số/phát hành sẽ không ghi đè trực tiếp mà cần đi theo luồng đính chính hoặc cấp thay thế ạ.",
    steps: [
      "Vào Hồ sơ cấp văn bằng để tạo đợt, nhập dữ liệu nguồn và rà soát các cảnh báo kiểm tra.",
      "Thực hiện duyệt và ký số phát hành khi hồ sơ đã hợp lệ, sau đó theo dõi trạng thái xác nhận tại Đối chiếu blockchain.",
      "Quản lý văn bằng đã cấp tại Sổ văn bằng; nếu phát sinh sai sót sau phát hành thì dùng chức năng đính chính / phát hành thay thế.",
    ],
    keywords: [
      "quy trinh",
      "duyet",
      "phat hanh",
      "ha noi",
      "co so",
      "cho blockchain",
      "thay the",
      "tu choi",
      "dinh chinh",
    ],
  },
  {
    id: "program",
    title: "Mở Danh mục ngành đào tạo",
    href: "/catalog",
    staffOnly: true,
    question: "Vì sao hồ sơ báo lỗi ngành chưa được ánh xạ (UNMAPPED_PROGRAM)?",
    body: "Dạ mã lỗi UNMAPPED_PROGRAM xuất hiện khi tên ngành trong file nhập vào chưa khớp hoặc chưa được gắn bí danh (alias) với danh mục ngành chuẩn đã phê duyệt của trường. Anh/chị vào mục Danh mục để đối chiếu và bổ sung ánh xạ đúng thẩm quyền nhé — mình tránh gán tạm sang một ngành gần giống để bỏ qua lỗi, và lưu ý việc cập nhật danh mục sẽ chỉ áp dụng cho hồ sơ kiểm tra lại chứ không tự sửa các file PDF đã ký trước đó ạ.",
    steps: [
      "Mở trang Danh mục, đối chiếu tên ngành trong file Excel nguồn với danh sách ngành đào tạo chính thức.",
      "Thêm ngành mới hoặc tạo tên ánh xạ (alias) đúng theo quyết định đào tạo, không chọn tạm ngành tương đương.",
      "Quay lại trang Kiểm tra dữ liệu, mở lại đợt nhập và bấm kiểm tra lại trước khi lưu hồ sơ.",
    ],
    keywords: [
      "anh xa",
      "ten nganh",
      "danh muc",
      "nganh chua",
      "unmapped_program",
    ],
    issueCodes: ["UNMAPPED_PROGRAM"],
  },
  {
    id: "dates",
    title: "Mở trang Kiểm tra dữ liệu",
    href: "/import",
    staffOnly: true,
    question: "Cần xử lý các lỗi ngày sinh, ngày quyết định và ngày cấp như thế nào?",
    body: "Dạ với nhóm lỗi ngày tháng, hệ thống đang kiểm tra logic để đảm bảo ngày sinh và ngày ký quyết định/ngày cấp đều hợp lệ: không nằm ở tương lai, ngày cấp không được trước ngày sinh hoặc trước năm tốt nghiệp. Nếu hồ sơ bị thiếu ngày cấp, anh/chị cần đối chiếu quyết định gốc để bổ sung đúng ngày, tuyệt đối không điền tạm ngày hiện tại cho qua bước kiểm tra ạ.",
    steps: [
      "Đối chiếu lại ngày sinh, ngày quyết định và ngày cấp trên file gốc cùng quyết định tốt nghiệp.",
      "Bấm vào dòng hồ sơ đang báo lỗi tại trang Kiểm tra dữ liệu để cập nhật lại đúng định dạng ngày tháng.",
      "Chạy kiểm tra lại đợt dữ liệu để xác nhận hết cảnh báo trước khi chuyển sang bước lưu.",
    ],
    keywords: [
      "ngay cap",
      "ngay sinh",
      "ngay quyet dinh",
      "ngay thang",
      "ngay ky",
      "tuong lai",
    ],
    issueCodes: [
      "ISSUE_DATE_NOT_IN_SOURCE",
      "INVALID_DOCUMENT_DATE",
      "INVALID_BIRTH_DATE",
    ],
  },
  {
    id: "numbers",
    title: "Kiểm tra số hiệu & số vào sổ",
    href: "/import",
    staffOnly: true,
    question: "Thiếu hoặc trùng số hiệu, số vào sổ văn bằng phải xử lý ra sao?",
    body: "Dạ mỗi văn bằng phát hành đều cần đầy đủ cặp số hiệu và số vào sổ duy nhất. Nếu hệ thống báo thiếu số thì mình bổ sung theo sổ gốc; còn nếu báo trùng ngay trong file đang nhập hoặc trùng với Sổ văn bằng đã lưu, anh/chị kiểm tra giúp em xem dòng đó bị nhập lặp lại hay file nguồn ghi nhầm số nhé — mình không tự gõ số giả định để vượt kiểm tra và không xóa bản ghi văn bằng cũ đã phát hành ạ.",
    steps: [
      "Mở chi tiết cảnh báo trùng hoặc thiếu số để đối chiếu với sổ cấp văn bằng gốc.",
      "Bổ sung số còn thiếu từ nguồn hợp lệ, hoặc loại bỏ/điều chỉnh dòng bị nhập trùng theo đúng hồ sơ.",
      "Bấm kiểm tra lại đợt nhập sau khi đã xác nhận số hiệu và số vào sổ chính xác.",
    ],
    keywords: [
      "trung so",
      "thieu so",
      "trung lap",
      "duplicate",
      "not_yet_issued",
      "incomplete_diploma_numbers",
    ],
    issueCodes: [
      "NOT_YET_ISSUED",
      "INCOMPLETE_DIPLOMA_NUMBERS",
      "EXISTING_CERTIFICATE_NO",
      "EXISTING_REGISTRY_NO",
      "EXISTING_NUMBER",
      "DUPLICATE_NUMBER",
    ],
  },
  {
    id: "grades",
    title: "Đối soát điểm & xếp loại",
    href: "/import",
    staffOnly: true,
    question: "Điểm trung bình (GPA), thang điểm và xếp loại cần kiểm tra thế nào?",
    body: "Dạ hệ thống chỉ chấp nhận thang điểm 4 hoặc 10, với điểm GPA nằm trong khoảng từ 0 đến đúng thang điểm đã khai báo. Riêng mục Xếp loại tốt nghiệp cần được đối chiếu độc lập theo quyết định công nhận tốt nghiệp của nhà trường chứ hệ thống và trợ lý sẽ không tự quy đổi xếp loại từ điểm GPA ạ.",
    steps: [
      "Kiểm tra cột điểm GPA và cột thang điểm (4 hoặc 10) xem có bị lệch cột hay sai định dạng số không.",
      "Đối chiếu cột Xếp loại đúng theo quyết định tốt nghiệp đã phê duyệt.",
      "Cập nhật lại giá trị đúng trên trang Kiểm tra dữ liệu rồi bấm kiểm tra lại.",
    ],
    keywords: ["diem", "gpa", "xep loai", "thang diem"],
    issueCodes: [
      "INVALID_GPA",
      "INVALID_GPA_SCALE",
      "INVALID_CLASSIFICATION",
      "GPA_IN_CLASSIFICATION",
      "SWAPPED_YEAR_CLASSIFICATION",
      "GPA_COLUMN_REALIGNMENT",
    ],
  },
  {
    id: "print",
    title: "Kiểm tra thông tin in văn bằng",
    href: "/import",
    staffOnly: true,
    question:
      "Thiếu thông tin in trên văn bằng hoặc trường dữ liệu không hợp lệ phải làm gì?",
    body: "Dạ các trường phục vụ in phôi bằng như loại văn bằng, tên ngành tiếng Anh, nơi cấp, người ký và chức danh đều cần khớp danh mục chuẩn và không vượt quá độ dài cho phép. Em không tự dịch tên ngành tiếng Anh hay tự điền tên người ký thay nhà trường được, nên anh/chị đối chiếu biểu mẫu chuẩn để bổ sung nhé. Với văn bằng đã ký phát hành rồi thì mình dùng luồng cấp thay thế chứ không sửa đè lên PDF cũ ạ.",
    steps: [
      "Xem cụ thể tên trường in đang báo thiếu hoặc quá dài ngay trên dòng hồ sơ.",
      "Đối chiếu quyết định/danh mục chuẩn để cập nhật thông tin tại màn hình Kiểm tra dữ liệu.",
      "Trường hợp văn bằng đã phát hành mới phát hiện sai thông tin in, chuyển sang quy trình đính chính và phát hành thay thế.",
    ],
    keywords: [
      "thieu thong tin in",
      "nguoi ky",
      "chuc danh",
      "loai bang",
      "noi cap",
      "tieng anh",
      "qua dai",
    ],
    issueCodes: [
      "MISSING_PRINT_FIELD",
      "VALUE_TOO_LONG",
      "INVALID_DEGREE_TYPE",
      "INVALID_GENDER",
    ],
  },
  {
    id: "review",
    title: "Mở trang Kiểm tra dữ liệu",
    href: "/import",
    staffOnly: true,
    question:
      "Dòng dữ liệu cần rà soát hoặc lỗi công thức Excel khi nhập hồ sơ xử lý thế nào?",
    body: "Dạ với các cảnh báo rà soát chung (như lỗi công thức Excel chưa lưu giá trị cache, lệch cột hoặc sai định dạng mã sinh viên/năm tốt nghiệp), anh/chị mở chi tiết từng dòng tại trang Kiểm tra dữ liệu để xem rõ tên cột đang vướng nhé. Lưu ý là lưu tạm được bản ghi chưa đồng nghĩa hồ sơ đã đủ điều kiện phát hành, và mình không cần dán thông tin cá nhân của sinh viên vào chat khi hỏi lỗi đâu ạ.",
    steps: [
      "Mở đúng đợt nhập và dòng đang có cảnh báo tại Kiểm tra dữ liệu để đọc chi tiết trường bị lỗi.",
      "Đối chiếu lại sheet Excel gốc hoặc quyết định tốt nghiệp, sửa lại giá trị tĩnh hợp lệ kèm lý do điều chỉnh nếu có.",
      "Bấm kiểm tra lại cho tới khi hệ thống xác nhận dòng hồ sơ đủ điều kiện chuyển duyệt.",
    ],
    keywords: [
      "kiem tra du lieu",
      "loi ho so",
      "loi excel",
      "can ra soat",
      "sua loi",
      "bo sung",
      "loi nhap",
      "cong thuc",
    ],
    issueCodes: [
      "SUBMISSION",
      "MISSING_ORDINAL",
      "EXTERNAL_FORMULA_CACHE",
      "MISSING_FORMULA_CACHE",
      "EXCEL_ERROR",
      "YEAR_FROM_SHEET",
      "COLUMN_REALIGNMENT",
      "INVALID_STUDENT_CODE",
      "INVALID_NAME",
      "INVALID_GRADUATION_YEAR",
      "COMMIT_CONFLICT",
    ],
  },
];

export function normalizeAssistantText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function hasWholePhrase(normalizedText: string, phrase: string) {
  const clean = normalizedText
    .replace(/[^\p{L}\p{N}\s_]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return false;
  return (" " + clean + " ").includes(" " + phrase + " ");
}

export function selectConversationalReply(
  question: string,
  staff: boolean,
): AssistantAnswer | null {
  const normalized = normalizeAssistantText(question);
  const words = normalized
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!words || words.split(" ").length > 12) return null;

  const hasDomainTopic = assistantGuides.some(
    (guide) =>
      (staff || !guide.staffOnly) &&
      guide.keywords.some((keyword) =>
        keyword.length <= 3
          ? hasWholePhrase(normalized, keyword)
          : normalized.includes(keyword),
      ),
  );
  if (hasDomainTopic) return null;

  const greetingPhrases = [
    "xin chao",
    "chao em",
    "chao ban",
    "chao ad",
    "chao tro ly",
    "chao buoi sang",
    "chao buoi chieu",
    "chao buoi toi",
    "chao",
    "hello",
    "hi",
    "hey",
    "alo",
    "ban oi",
    "em oi",
  ];
  if (greetingPhrases.some((phrase) => hasWholePhrase(normalized, phrase))) {
    return {
      answer: staff
        ? "Dạ em chào anh/chị! 👋 Em là Trợ lý văn bằng của Trường Đại học Thủy Lợi. Anh/chị cần trao đổi về quy trình phát hành, giải thích mã lỗi kiểm tra dữ liệu hay hướng dẫn tra cứu, xác thực PDF/QR thì cứ nhắn tự nhiên cho em nhé!"
        : "Chào bạn! 👋 Mình là Trợ lý văn bằng của Trường Đại học Thủy Lợi. Bạn đang cần tra cứu thông tin bằng, kiểm tra file PDF/mã QR hay đăng nhập để tải văn bằng cá nhân? Cứ nhắn câu hỏi cho mình nhé!",
      steps: [],
      sources: [],
      mode: "guide",
    };
  }

  const thanksPhrases = [
    "cam on",
    "cam on em",
    "cam on ban",
    "cam on nhieu",
    "thanks",
    "thank you",
    "tks",
    "ok cam on",
    "hieu roi",
    "da hieu",
    "ok roi",
    "oke em",
    "ok em",
  ];
  if (thanksPhrases.some((phrase) => hasWholePhrase(normalized, phrase))) {
    return {
      answer: staff
        ? "Dạ không có gì đâu ạ! Nếu trong lúc rà soát hồ sơ hay đối chiếu dữ liệu có mã lỗi nào cần giải thích thêm, anh/chị cứ nhắn em bất cứ lúc nào nhé."
        : "Dạ rất vui được hỗ trợ bạn! Nếu trong lúc tra cứu hay xác thực văn bằng còn chỗ nào chưa rõ, bạn cứ nhắn tiếp cho mình nhé.",
      steps: [],
      sources: [],
      mode: "guide",
    };
  }

  const farewellPhrases = [
    "tam biet",
    "bye",
    "goodbye",
    "hen gap lai",
    "chao tam biet",
  ];
  if (farewellPhrases.some((phrase) => hasWholePhrase(normalized, phrase))) {
    return {
      answer:
        "Dạ chào tạm biệt và chúc anh/chị một ngày tốt lành nhé! Khi nào cần hỗ trợ về văn bằng, mình cứ mở lại khung chat này là gặp em ngay ạ.",
      steps: [],
      sources: [],
      mode: "guide",
    };
  }

  const capabilityPhrases = [
    "ban la ai",
    "em la ai",
    "gioi thieu",
    "lam duoc gi",
    "giup duoc gi",
    "ho tro gi",
    "huong dan su dung",
  ];
  if (capabilityPhrases.some((phrase) => hasWholePhrase(normalized, phrase))) {
    return {
      answer: staff
        ? "Dạ em là Trợ lý văn bằng trên hệ thống DiplomaChain. Em có thể hướng dẫn nhanh các bước tra cứu, xác thực chữ ký số PDF/QR, quy trình duyệt cấp văn bằng cũng như giải thích ý nghĩa các mã lỗi khi kiểm tra file dữ liệu nguồn (mà không cần anh/chị gửi thông tin cá nhân của sinh viên vào chat)."
        : "Mình là Trợ lý văn bằng trên hệ thống DiplomaChain của Trường Đại học Thủy Lợi. Mình có thể hướng dẫn bạn cách tra cứu sổ văn bằng, kiểm tra tính toàn vẹn file PDF ký số hoặc mã QR, và cách đăng nhập kích hoạt tài khoản sinh viên để tải văn bằng.",
      steps: [],
      sources: [
        { id: "lookup", title: "Mở trang Tra cứu văn bằng", href: "/search" },
        { id: "verify", title: "Mở trang Xác thực PDF & QR", href: "/verify" },
        ...(staff
          ? [
              {
                id: "review",
                title: "Mở trang Kiểm tra dữ liệu",
                href: "/import",
              },
            ]
          : [
              {
                id: "account",
                title: "Đăng nhập cổng Sinh viên",
                href: "/login/student",
              },
            ]),
      ],
      mode: "guide",
    };
  }

  return null;
}

export function selectAssistantGuides(
  question: string,
  codes: string[],
  staff: boolean,
) {
  const allowed = assistantGuides.filter((guide) => staff || !guide.staffOnly);
  if (codes.length) {
    const selected = allowed.filter((guide) =>
      guide.issueCodes?.some((code) => codes.includes(code)),
    );
    return (
      selected.length
        ? selected
        : allowed.filter((guide) => guide.id === "review")
    ).slice(0, 3);
  }
  const normalized = normalizeAssistantText(question);
  return allowed
    .map((guide) => ({
      guide,
      score: guide.keywords.reduce((score, keyword) => {
        const matched =
          keyword.length <= 3
            ? hasWholePhrase(normalized, keyword)
            : normalized.includes(keyword);
        return score + (matched ? keyword.split(" ").length : 0);
      }, 0),
    }))
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 2)
    .map((item) => item.guide);
}
