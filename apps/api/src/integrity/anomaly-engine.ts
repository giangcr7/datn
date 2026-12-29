export const ANOMALY_RULE_VERSION = 'hybrid-rules-v2';

export type AnomalySeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type AnomalyCategory =
  | 'INTEGRITY'
  | 'ACADEMIC_DATA'
  | 'BEHAVIOR'
  | 'WORKFLOW';

export type AnomalyRuleDefinition = {
  type: string;
  title: string;
  category: AnomalyCategory;
  defaultScore: number;
  description: string;
  preventionTip: string;
  recommendedActions: string[];
  actionHref: 'explorer' | 'certificates' | 'pending' | 'activity';
};

export type AnomalyCandidate = {
  diplomaId: string;
  type: string;
  category: AnomalyCategory;
  riskScore: number;
  severity: AnomalySeverity;
  confidence: number;
  ruleVersion: string;
  source: 'AI_RULES' | 'INTEGRITY';
  evidence: Record<string, unknown>;
  databaseHash?: string;
  fabricHash?: string | null;
};

export const ANOMALY_CATEGORY_META: Record<
  AnomalyCategory,
  { label: string; description: string; color: string }
> = {
  INTEGRITY: {
    label: 'Toàn vẹn & Blockchain',
    description:
      'Sai lệch mã băm, bất đồng bộ Hyperledger Fabric và lỗi hàng đợi outbox.',
    color: '#cf1322',
  },
  ACADEMIC_DATA: {
    label: 'Dữ liệu học vụ & Pháp lý',
    description:
      'Xung đột GPA - xếp loại, mốc thời gian, trùng nhân thân và chữ ký số PKI.',
    color: '#d46b08',
  },
  BEHAVIOR: {
    label: 'Hành vi vận hành',
    description:
      'Thao tác ngoài giờ, đột biến tốc độ xử lý, tự duyệt hoặc thu hồi gấp.',
    color: '#722ed1',
  },
  WORKFLOW: {
    label: 'Quy trình & Biến động',
    description:
      'Chỉnh sửa sau phê duyệt, thay đổi nhiều phiên bản và yêu cầu sửa lặp lại.',
    color: '#1677ff',
  },
};

export const ANOMALY_RULE_CATALOG: Record<string, AnomalyRuleDefinition> = {
  ANOMALY_RISK: {
    type: 'ANOMALY_RISK',
    title: 'Tổng hợp rủi ro đa tín hiệu',
    category: 'WORKFLOW',
    defaultScore: 50,
    description:
      'Điểm rủi ro tổng hợp theo mô hình Noisy-OR kết hợp hệ số cộng hưởng khi nhiều nhóm bất thường cùng xuất hiện trên một văn bằng.',
    preventionTip:
      'Ưu tiên rà soát các hồ sơ có từ 2 nhóm tín hiệu trở lên trước khi in hoặc trả bằng.',
    recommendedActions: [
      'Kiểm tra lần lượt từng tín hiệu thành phần trong bảng phân tích bên dưới.',
      'Đối chiếu sổ gốc, quyết định tốt nghiệp và nhật ký thao tác liên quan.',
      'Xác nhận xử lý kèm ghi chú rõ ràng sau khi đã khắc phục nguyên nhân gốc.',
    ],
    actionHref: 'certificates',
  },
  HASH_MISMATCH: {
    type: 'HASH_MISMATCH',
    title: 'Sai lệch mã băm dữ liệu (Hash Mismatch)',
    category: 'INTEGRITY',
    defaultScore: 100,
    description:
      'Mã băm tính lại từ payload văn bằng trong CSDL không khớp với payloadHash đã lưu hoặc dữ liệu neo trên Hyperledger Fabric.',
    preventionTip:
      'Tuyệt đối không sửa trực tiếp bảng diplomas/diploma_versions trong CSDL ngoài quy trình nghiệp vụ.',
    recommendedActions: [
      'Khoanh vùng ngay văn bằng này và đối chiếu giao dịch gốc trên Blockchain Explorer.',
      'Kiểm tra nhật ký hoạt động và nhật ký truy cập CSDL để xác định nguyên nhân thay đổi trái phép.',
      'Không phát hành bản sao hoặc xác nhận hiệu lực cho đến khi khôi phục tính toàn vẹn.',
    ],
    actionHref: 'explorer',
  },
  REVOKED_MISMATCH: {
    type: 'REVOKED_MISMATCH',
    title: 'Lệch trạng thái thu hồi với Blockchain',
    category: 'INTEGRITY',
    defaultScore: 100,
    description:
      'Trạng thái thu hồi trong CSDL và trạng thái isRevoked trên sổ cái Hyperledger Fabric không thống nhất.',
    preventionTip:
      'Luôn theo dõi hàng đợi outbox sau mỗi lệnh thu hồi để đảm bảo giao dịch REVOKE đã COMMITTED.',
    recommendedActions: [
      'Mở Đối chiếu blockchain để kiểm tra giao dịch REVOKE gần nhất.',
      'Thực hiện đối chiếu hoặc thử lại đồng bộ giao dịch bị lỗi.',
      'Thông báo đơn vị xác thực nếu văn bằng đã thu hồi nhưng trên chuỗi vẫn còn hiệu lực.',
    ],
    actionHref: 'explorer',
  },
  OUTBOX_RETRY_EXHAUSTED: {
    type: 'OUTBOX_RETRY_EXHAUSTED',
    title: 'Hàng đợi đồng bộ Blockchain kẹt / hết lượt thử',
    category: 'INTEGRITY',
    defaultScore: 78,
    description:
      'Sự kiện outbox (ISSUE/REVOKE) đã thất bại hoặc đạt giới hạn thử lại, khiến văn bằng không thể hoàn tất ghi nhận lên Fabric.',
    preventionTip:
      'Giám sát trạng thái peer/orderer Fabric và chứng thư MSP trước khi duyệt hàng loạt.',
    recommendedActions: [
      'Kiểm tra lỗi chi tiết trong màn hình Đối chiếu blockchain.',
      'Xác minh kết nối Hyperledger Fabric Gateway và tình trạng container mạng blockchain.',
      'Kích hoạt thử lại đồng bộ sau khi hạ tầng ổn định.',
    ],
    actionHref: 'explorer',
  },
  ANCHOR_PENDING_TOO_LONG: {
    type: 'ANCHOR_PENDING_TOO_LONG',
    title: 'Giao dịch neo Blockchain treo quá 24 giờ',
    category: 'INTEGRITY',
    defaultScore: 65,
    description:
      'Văn bằng đã được phê duyệt hơn 24 giờ nhưng giao dịch ISSUE vẫn chưa đạt trạng thái COMMITTED trên Fabric.',
    preventionTip:
      'Kiểm tra worker outbox định kỳ mỗi ngày để không tồn đọng văn bằng chờ neo.',
    recommendedActions: [
      'Mở Đối chiếu blockchain để kiểm tra anchor đang ở trạng thái QUEUED hoặc SUBMITTED.',
      'Kiểm tra worker xử lý outbox của API có đang hoạt động hay không.',
      'Thử gửi lại giao dịch neo nếu cần thiết.',
    ],
    actionHref: 'explorer',
  },
  ANCHOR_FAILURE_PATTERN: {
    type: 'ANCHOR_FAILURE_PATTERN',
    title: 'Giao dịch neo Blockchain thất bại (FAILED)',
    category: 'INTEGRITY',
    defaultScore: 55,
    description:
      'Phiên bản văn bằng có bản ghi BlockchainAnchor rơi vào trạng thái FAILED.',
    preventionTip:
      'Kiểm tra endorsement policy và tham số chaincode khi triển khai phiên bản mới.',
    recommendedActions: [
      'Xem thông báo lỗi lastError của bản ghi anchor trên Đối chiếu blockchain.',
      'Khắc phục lỗi hạ tầng hoặc dữ liệu rồi chạy lại bước đồng bộ.',
    ],
    actionHref: 'explorer',
  },
  ANCHOR_NOT_COMMITTED: {
    type: 'ANCHOR_NOT_COMMITTED',
    title: 'Văn bằng đã duyệt nhưng chưa ghi nhận Blockchain',
    category: 'INTEGRITY',
    defaultScore: 30,
    description:
      'Văn bằng đã được duyệt gần đây (dưới 24 giờ) nhưng chưa có xác nhận COMMITTED trên sổ cái.',
    preventionTip:
      'Chờ hoàn tất đồng bộ blockchain trước khi gửi thông báo tra cứu cho sinh viên.',
    recommendedActions: [
      'Theo dõi tiến trình đồng bộ trong vài phút tại Đối chiếu blockchain.',
      'Nếu quá 15 phút vẫn chưa committed, kiểm tra hàng đợi outbox.',
    ],
    actionHref: 'explorer',
  },
  MULTIPLE_ACTIVE_DIPLOMAS: {
    type: 'MULTIPLE_ACTIVE_DIPLOMAS',
    title: 'Một sinh viên có nhiều văn bằng ACTIVE cùng lúc',
    category: 'ACADEMIC_DATA',
    defaultScore: 78,
    description:
      'Cùng một sinh viên đang có từ 2 văn bằng ở trạng thái ACTIVE đồng thời (có thể do cấp trùng hoặc quy trình thay thế chưa đóng bản cũ).',
    preventionTip:
      'Luôn dùng luồng thay thế văn bằng (SUPERSEDED) thay vì tạo mới văn bằng độc lập cho cùng sinh viên.',
    recommendedActions: [
      'Mở Sổ văn bằng theo MSSV để kiểm tra tất cả các văn bằng đang hiệu lực.',
      'Xác định sinh viên học song ngành hợp lệ hay bị cấp trùng.',
      'Nếu cấp trùng, thực hiện thu hồi hoặc chuyển trạng thái thay thế cho bản sai.',
    ],
    actionHref: 'certificates',
  },
  DUPLICATE_IDENTITY_PATTERN: {
    type: 'DUPLICATE_IDENTITY_PATTERN',
    title: 'Nghi vấn trùng nhân thân khác MSSV',
    category: 'ACADEMIC_DATA',
    defaultScore: 75,
    description:
      'Phát hiện hai mã sinh viên khác nhau nhưng trùng khớp Họ tên, Ngày sinh, Ngành và Năm tốt nghiệp cùng có văn bằng đang hiệu lực.',
    preventionTip:
      'Chuẩn hóa MSSV và đối soát danh sách sinh viên trước khi nhập sổ gốc.',
    recommendedActions: [
      'Đối chiếu hồ sơ tuyển sinh và CCCD của hai MSSV liên quan.',
      'Kiểm tra xem có phải nhập trùng sinh viên dưới hai mã khác nhau hay không.',
      'Thu hồi bản ghi trùng lặp nếu xác nhận là cùng một người.',
    ],
    actionHref: 'certificates',
  },
  GPA_CLASSIFICATION_MISMATCH: {
    type: 'GPA_CLASSIFICATION_MISMATCH',
    title: 'Điểm GPA không khớp xếp loại tốt nghiệp',
    category: 'ACADEMIC_DATA',
    defaultScore: 72,
    description:
      'Điểm trung bình tích lũy (GPA) không phù hợp với mức xếp loại tốt nghiệp theo khung quy chế đào tạo (thang 4 hoặc thang 10).',
    preventionTip:
      'Kiểm tra chéo cột Điểm TBTL và Xếp loại trong tệp Excel trước khi duyệt phát hành.',
    recommendedActions: [
      'Đối chiếu bảng điểm tốt nghiệp gốc và quyết định công nhận tốt nghiệp.',
      'Xác nhận sinh viên có bị hạ bậc xếp loại theo quy chế (học lại quá 5% tín chỉ, kỷ luật) hay là lỗi nhập liệu.',
      'Nếu sai dữ liệu, lập yêu cầu chỉnh sửa/thay thế văn bằng; nếu hạ bậc hợp lệ, ghi rõ vào ghi chú xác nhận.',
    ],
    actionHref: 'certificates',
  },
  CHRONOLOGY_CONFLICT: {
    type: 'CHRONOLOGY_CONFLICT',
    title: 'Xung đột mốc thời gian nghiệp vụ',
    category: 'ACADEMIC_DATA',
    defaultScore: 70,
    description:
      'Phát hiện mốc thời gian bất hợp lý: ngày cấp bằng sớm hơn ngày ký quyết định tốt nghiệp, ngày cấp ở tương lai, hoặc năm cấp sớm hơn năm tốt nghiệp.',
    preventionTip:
      'Chuẩn hóa định dạng ngày dd/MM/yyyy khi nhập Excel để tránh đảo ngày/tháng hoặc sai năm.',
    recommendedActions: [
      'Kiểm tra lại Ngày cấp trên văn bằng, Ngày ký Quyết định tốt nghiệp và Năm tốt nghiệp.',
      'Mở hồ sơ để rà soát xem có bị nhập nhầm định dạng ngày hoặc năm hay không.',
    ],
    actionHref: 'certificates',
  },
  SUSPICIOUS_GRADUATION_AGE: {
    type: 'SUSPICIOUS_GRADUATION_AGE',
    title: 'Độ tuổi tốt nghiệp bất thường',
    category: 'ACADEMIC_DATA',
    defaultScore: 60,
    description:
      'Tuổi của sinh viên tại năm tốt nghiệp quá thấp (< 18 tuổi), quá cao (> 75 tuổi), hoặc ngày sinh sau ngày cấp văn bằng.',
    preventionTip:
      'Rà soát định dạng cột Ngày sinh trong tệp sổ gốc (tránh lỗi số serial Excel hoặc gõ nhầm năm sinh).',
    recommendedActions: [
      'Đối chiếu ngày sinh của sinh viên với hồ sơ quản lý đào tạo/CCCD.',
      'Nếu sai ngày sinh trên bản nháp, chỉnh sửa ngay trước khi ký số và neo blockchain.',
    ],
    actionHref: 'certificates',
  },
  GPA_STATISTICAL_OUTLIER: {
    type: 'GPA_STATISTICAL_OUTLIER',
    title: 'Điểm GPA lệch chuẩn thống kê (Z-score)',
    category: 'ACADEMIC_DATA',
    defaultScore: 42,
    description:
      'Mô hình thống kê phát hiện điểm GPA của hồ sơ lệch mạnh (|Z-score| >= 2.6) so với phân phối cùng ngành và năm tốt nghiệp.',
    preventionTip:
      'Kiểm tra nhanh các điểm GPA sát biên (ví dụ nhầm dấu thập phân 3.5 thành 0.35 hoặc thang 10 nhập vào thang 4).',
    recommendedActions: [
      'Kiểm tra thang điểm (gpaScale = 4 hay 10) và giá trị GPA đã nhập.',
      'Nếu điểm thực tế chính xác (sinh viên thủ khoa/cận dưới hợp lệ), xác nhận xử lý kèm ghi chú.',
    ],
    actionHref: 'certificates',
  },
  MISSING_OFFICIAL_SIGNATURE_OR_PDF: {
    type: 'MISSING_OFFICIAL_SIGNATURE_OR_PDF',
    title: 'Thiếu PDF ký số hoàn chỉnh hoặc chứng thư hết hạn',
    category: 'ACADEMIC_DATA',
    defaultScore: 55,
    description:
      'Văn bằng đang ở trạng thái ACTIVE nhưng chưa có bản PDF ký số hoàn chỉnh, hoặc chữ ký số được tạo bằng chứng thư đã hết hiệu lực tại thời điểm ký.',
    preventionTip:
      'Kiểm tra hạn chứng thư số (PKI) của cơ sở trước mỗi đợt ký phát hành.',
    recommendedActions: [
      'Kiểm tra bản PDF văn bằng và trạng thái chữ ký số trong Sổ văn bằng.',
      'Xác minh hiệu lực chứng thư số ký và thực hiện ký/tạo lại bản PDF hợp lệ nếu cần.',
    ],
    actionHref: 'certificates',
  },
  SELF_APPROVAL_CONFLICT: {
    type: 'SELF_APPROVAL_CONFLICT',
    title: 'Cùng một tài khoản vừa trình vừa duyệt',
    category: 'BEHAVIOR',
    defaultScore: 65,
    description:
      'Tài khoản trình duyệt (requestedBy) trùng với tài khoản phê duyệt (approvedBy), tiềm ẩn rủi ro thiếu kiểm soát chéo (four-eyes).',
    preventionTip:
      'Với các đợt cấp bằng quan trọng, phân tách cán bộ nhập liệu và cán bộ ký duyệt để tăng tính độc lập.',
    recommendedActions: [
      'Kiểm tra nhật ký hoạt động của tài khoản phê duyệt trong cùng khung thời gian.',
      'Xác nhận việc tự trình - tự duyệt nằm trong thẩm quyền cho phép tại cơ sở chính hay cần đối soát lại.',
    ],
    actionHref: 'activity',
  },
  HIGH_VELOCITY_ACTOR_BURST: {
    type: 'HIGH_VELOCITY_ACTOR_BURST',
    title: 'Đột biến tốc độ thao tác nhạy cảm',
    category: 'BEHAVIOR',
    defaultScore: 70,
    description:
      'Phát hiện một tài khoản thực hiện số lượng lớn thao tác nhạy cảm (thu hồi/mở lại/phê duyệt) bất thường trong khung 1 giờ so với mức trung bình.',
    preventionTip:
      'Áp dụng phê duyệt theo đợt có kiểm soát và giám sát phiên đăng nhập bất thường.',
    recommendedActions: [
      'Kiểm tra Nhật ký hoạt động theo tài khoản và địa chỉ IP phát sinh đột biến.',
      'Xác minh với cán bộ phụ trách xem đây là đợt xử lý theo kế hoạch hay dấu hiệu chiếm quyền tài khoản.',
      'Thu hồi phiên đăng nhập nếu nghi ngờ truy cập trái phép.',
    ],
    actionHref: 'activity',
  },
  OFF_HOURS_SENSITIVE_ACTIVITY: {
    type: 'OFF_HOURS_SENSITIVE_ACTIVITY',
    title: 'Thao tác nhạy cảm ngoài giờ hành chính',
    category: 'BEHAVIOR',
    defaultScore: 48,
    description:
      'Hành động phê duyệt, thu hồi hoặc thay đổi văn bằng diễn ra trong khung giờ đêm khuya (22:00 – 05:59 giờ Việt Nam).',
    preventionTip:
      'Hạn chế ký duyệt hoặc thu hồi văn bằng ngoài giờ hành chính trừ khi có lịch trực/đợt cấp bằng đột xuất.',
    recommendedActions: [
      'Kiểm tra tài khoản, thời điểm và thiết bị thực hiện trong Nhật ký hoạt động.',
      'Xác nhận với cán bộ thực hiện để đảm bảo không phải truy cập trái phép.',
    ],
    actionHref: 'activity',
  },
  RAPID_REVOCATION_AFTER_ISSUE: {
    type: 'RAPID_REVOCATION_AFTER_ISSUE',
    title: 'Thu hồi văn bằng gấp ngay sau khi phát hành',
    category: 'BEHAVIOR',
    defaultScore: 58,
    description:
      'Văn bằng bị thu hồi trong vòng 24 giờ kể từ lúc phê duyệt — dấu hiệu hồ sơ chưa được kiểm tra kỹ trước khi ký hoặc có biến động bất thường.',
    preventionTip:
      'Sử dụng bước xem trước PDF và kiểm tra rủi ro hậu kiểm trước khi nhấn Duyệt & Ký số.',
    recommendedActions: [
      'Kiểm tra lý do thu hồi (revokedReason) và đối chiếu văn bản đề nghị thu hồi.',
      'Rà soát các văn bằng khác trong cùng đợt phát hành để phòng lỗi hệ thống tương tự.',
    ],
    actionHref: 'certificates',
  },
  POST_APPROVAL_MUTATION: {
    type: 'POST_APPROVAL_MUTATION',
    title: 'Phát sinh thay đổi sau khi đã phê duyệt',
    category: 'WORKFLOW',
    defaultScore: 52,
    description:
      'Văn bằng phát sinh sự kiện mở lại, chỉnh sửa dữ liệu in hoặc yêu cầu thay thế sau thời điểm phê duyệt.',
    preventionTip:
      'Chốt đầy đủ thông tin song ngữ và dữ liệu in bằng trước khi trình duyệt.',
    recommendedActions: [
      'Xem chuỗi sự kiện trong lịch sử văn bằng để xác nhận tính hợp lệ của thay đổi.',
      'Đảm bảo phiên bản mới đã được ký số và đồng bộ blockchain đầy đủ.',
    ],
    actionHref: 'certificates',
  },
  FREQUENT_CHANGE_REQUESTS: {
    type: 'FREQUENT_CHANGE_REQUESTS',
    title: 'Phát sinh nhiều yêu cầu chỉnh sửa / từ chối lặp lại',
    category: 'WORKFLOW',
    defaultScore: 45,
    description:
      'Hồ sơ có từ 2 yêu cầu chỉnh sửa trở lên hoặc bị từ chối nhiều lần trong quy trình xử lý.',
    preventionTip:
      'Rà soát toàn bộ trường thông tin của sinh viên một lần thay vì sửa lắt nhắt nhiều đợt.',
    recommendedActions: [
      'Mở danh sách Yêu cầu chỉnh sửa của văn bằng để đối soát toàn diện hồ sơ gốc.',
      'Xác nhận thông tin cuối cùng với sinh viên trước khi duyệt bản thay thế.',
    ],
    actionHref: 'pending',
  },
  VERSION_CHURN: {
    type: 'VERSION_CHURN',
    title: 'Thay đổi phiên bản liên tục (>= 3 phiên bản)',
    category: 'WORKFLOW',
    defaultScore: 28,
    description:
      'Văn bằng đã tạo từ 3 phiên bản dữ liệu trở lên, phản ánh dữ liệu đầu vào thiếu ổn định.',
    preventionTip:
      'Hoàn thiện kiểm tra dữ liệu tại bước Nhập sổ gốc trước khi chuyển sang bước phát hành.',
    recommendedActions: [
      'So sánh sự khác biệt giữa phiên bản mới nhất và các phiên bản trước đó.',
      'Xác nhận bản mới nhất đã khớp với bản PDF đã ký và anchor trên Fabric.',
    ],
    actionHref: 'certificates',
  },
};

export function getRuleDefinition(type: string): AnomalyRuleDefinition {
  return (
    ANOMALY_RULE_CATALOG[type] || {
      type,
      title: type,
      category: 'WORKFLOW',
      defaultScore: 40,
      description: 'Tín hiệu bất thường được ghi nhận bởi hệ thống giám sát.',
      preventionTip: 'Kiểm tra kỹ dữ liệu và lịch sử thao tác của hồ sơ.',
      recommendedActions: [
        'Mở chi tiết văn bằng và đối chiếu với sổ gốc.',
        'Ghi chú kết quả kiểm tra khi xác nhận xử lý.',
      ],
      actionHref: 'certificates',
    }
  );
}

export function severityForScore(score: number): AnomalySeverity {
  if (score >= 85) return 'CRITICAL';
  if (score >= 65) return 'HIGH';
  if (score >= 40) return 'MEDIUM';
  return 'LOW';
}

export function clampScore(score: number) {
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function makeCandidate(
  candidate: Omit<
    AnomalyCandidate,
    'riskScore' | 'severity' | 'ruleVersion' | 'category' | 'confidence'
  > & {
    riskScore: number;
    category?: AnomalyCategory;
    confidence?: number;
    ruleVersion?: string;
  },
): AnomalyCandidate {
  const rule = getRuleDefinition(candidate.type);
  const riskScore = clampScore(candidate.riskScore);
  const confidence =
    candidate.confidence !== undefined
      ? Math.max(0.1, Math.min(1, Number(candidate.confidence.toFixed(2))))
      : riskScore >= 90
        ? 0.98
        : riskScore >= 65
          ? 0.88
          : 0.76;
  return {
    ...candidate,
    category: candidate.category || rule.category,
    riskScore,
    severity: severityForScore(riskScore),
    confidence,
    ruleVersion: candidate.ruleVersion || ANOMALY_RULE_VERSION,
  };
}

/**
 * Probabilistic Noisy-OR risk aggregation with multi-pillar correlation boost.
 * - Any 100-score integrity failure guarantees 100 (CRITICAL).
 * - Multiple signals across distinct pillars (e.g., BEHAVIOR + ACADEMIC_DATA)
 *   receive a synergy bonus (+8 per additional pillar) to surface compound risks.
 */
export function aggregateRisk(
  diplomaId: string,
  signals: AnomalyCandidate[],
): AnomalyCandidate | null {
  if (!signals.length) return null;
  const maxScore = Math.max(...signals.map((s) => s.riskScore));
  const categories = Array.from(new Set(signals.map((s) => s.category)));

  let combinedScore: number;
  if (maxScore >= 100) {
    combinedScore = 100;
  } else {
    const noisyOrProb =
      1 -
      signals.reduce((survival, signal) => {
        const p = Math.min(0.95, Math.max(0.05, signal.riskScore / 100));
        return survival * (1 - p);
      }, 1);
    const synergyBonus = Math.max(0, categories.length - 1) * 8;
    combinedScore = clampScore(noisyOrProb * 100 + synergyBonus);
    // Never score lower than the strongest single signal
    combinedScore = Math.max(combinedScore, maxScore);
  }

  const avgConfidence =
    signals.reduce((sum, s) => sum + s.confidence, 0) / signals.length;
  const primarySignal = [...signals].sort(
    (a, b) => b.riskScore - a.riskScore,
  )[0];

  return makeCandidate({
    diplomaId,
    type: 'ANOMALY_RISK',
    category: primarySignal.category,
    riskScore: combinedScore,
    confidence: Math.min(0.99, avgConfidence + (signals.length > 1 ? 0.05 : 0)),
    source: 'AI_RULES',
    evidence: {
      scoringModel: 'noisy-or-synergy-v2',
      signalCount: signals.length,
      categoryCount: categories.length,
      categories,
      primarySignal: primarySignal.type,
      signals: signals.map((signal) => ({
        type: signal.type,
        title: getRuleDefinition(signal.type).title,
        category: signal.category,
        riskScore: signal.riskScore,
        severity: signal.severity,
        confidence: signal.confidence,
        evidence: signal.evidence,
      })),
    },
  });
}

// ============================================================================
// Academic & Data Quality Evaluators
// ============================================================================

export function expectedClassificationForGpa(
  gpa: number,
  scale: number,
): string | null {
  if (!Number.isFinite(gpa) || gpa < 0) return null;
  if (scale === 4) {
    if (gpa > 4.0) return 'OUT_OF_RANGE';
    if (gpa >= 3.6) return 'EXCELLENT';
    if (gpa >= 3.2) return 'VERY_GOOD';
    if (gpa >= 2.5) return 'GOOD';
    if (gpa >= 2.0) return 'AVERAGE_GOOD';
    return 'AVERAGE';
  }
  if (scale === 10) {
    if (gpa > 10.0) return 'OUT_OF_RANGE';
    if (gpa >= 9.0) return 'EXCELLENT';
    if (gpa >= 8.0) return 'VERY_GOOD';
    if (gpa >= 7.0) return 'GOOD';
    if (gpa >= 6.0) return 'AVERAGE_GOOD';
    return 'AVERAGE';
  }
  return null;
}

const CLASSIFICATION_RANK: Record<string, number> = {
  AVERAGE: 1,
  AVERAGE_GOOD: 2,
  GOOD: 3,
  VERY_GOOD: 4,
  EXCELLENT: 5,
};

export type AcademicCheckInput = {
  diplomaId: string;
  status: string;
  issuedOn: Date | null;
  graduationYear: number;
  gpa: number | null;
  gpaScale: number;
  classification: string | null;
  dateOfBirth: Date | null;
  decisionSignedOn: Date | null;
  hasCompletedSignedPdf: boolean;
  expiredPdfSignatures: Array<{
    signerName: string;
    signedAt: string;
    validTo: string;
  }>;
  now: Date;
};

export function evaluateAcademicRules(
  input: AcademicCheckInput,
): AnomalyCandidate[] {
  const results: AnomalyCandidate[] = [];

  // 1. GPA vs Classification mismatch
  if (input.gpa !== null && input.classification) {
    const expected = expectedClassificationForGpa(input.gpa, input.gpaScale);
    if (expected === 'OUT_OF_RANGE') {
      results.push(
        makeCandidate({
          diplomaId: input.diplomaId,
          type: 'GPA_CLASSIFICATION_MISMATCH',
          riskScore: 82,
          confidence: 0.99,
          source: 'AI_RULES',
          evidence: {
            gpa: input.gpa,
            gpaScale: input.gpaScale,
            classification: input.classification,
            expectedClassification: 'OUT_OF_RANGE',
            reason: `GPA ${input.gpa} vượt quá thang điểm ${input.gpaScale}`,
          },
        }),
      );
    } else if (expected && expected !== input.classification) {
      const expectedRank = CLASSIFICATION_RANK[expected] || 0;
      const actualRank = CLASSIFICATION_RANK[input.classification] || 0;
      const gap = Math.abs(expectedRank - actualRank);
      // Upgrading classification above GPA is more severe than regulatory 1-level downgrade
      const isUpgraded = actualRank > expectedRank;
      if (isUpgraded || gap >= 2) {
        results.push(
          makeCandidate({
            diplomaId: input.diplomaId,
            type: 'GPA_CLASSIFICATION_MISMATCH',
            riskScore: isUpgraded ? 78 : 58,
            confidence: isUpgraded ? 0.95 : 0.82,
            source: 'AI_RULES',
            evidence: {
              gpa: input.gpa,
              gpaScale: input.gpaScale,
              classification: input.classification,
              expectedClassification: expected,
              direction: isUpgraded ? 'HIGHER_THAN_GPA' : 'LOWER_THAN_GPA',
              rankGap: gap,
            },
          }),
        );
      }
    }
  }

  // 2. Chronology conflicts
  const chronologyIssues: string[] = [];
  if (input.issuedOn) {
    const sevenDaysAhead = input.now.getTime() + 7 * 86400000;
    if (input.issuedOn.getTime() > sevenDaysAhead) {
      chronologyIssues.push('ISSUED_IN_FUTURE');
    }
    if (
      input.decisionSignedOn &&
      input.issuedOn.getTime() < input.decisionSignedOn.getTime()
    ) {
      chronologyIssues.push('ISSUED_BEFORE_DECISION');
    }
    if (input.issuedOn.getUTCFullYear() < input.graduationYear) {
      chronologyIssues.push('ISSUED_YEAR_BEFORE_GRADUATION_YEAR');
    }
  }
  if (chronologyIssues.length > 0) {
    results.push(
      makeCandidate({
        diplomaId: input.diplomaId,
        type: 'CHRONOLOGY_CONFLICT',
        riskScore: chronologyIssues.includes('ISSUED_BEFORE_DECISION')
          ? 74
          : 66,
        confidence: 0.94,
        source: 'AI_RULES',
        evidence: {
          issues: chronologyIssues,
          issuedOn: input.issuedOn?.toISOString().slice(0, 10) || null,
          decisionSignedOn:
            input.decisionSignedOn?.toISOString().slice(0, 10) || null,
          graduationYear: input.graduationYear,
        },
      }),
    );
  }

  // 3. Suspicious graduation age
  if (input.dateOfBirth) {
    const birthYear = input.dateOfBirth.getUTCFullYear();
    const ageAtGraduation = input.graduationYear - birthYear;
    const issuedBeforeBirth =
      input.issuedOn !== null &&
      input.issuedOn.getTime() < input.dateOfBirth.getTime();
    if (issuedBeforeBirth || ageAtGraduation < 18 || ageAtGraduation > 75) {
      results.push(
        makeCandidate({
          diplomaId: input.diplomaId,
          type: 'SUSPICIOUS_GRADUATION_AGE',
          riskScore: issuedBeforeBirth || ageAtGraduation < 16 ? 76 : 56,
          confidence: 0.92,
          source: 'AI_RULES',
          evidence: {
            dateOfBirth: input.dateOfBirth.toISOString().slice(0, 10),
            graduationYear: input.graduationYear,
            ageAtGraduation,
            issuedBeforeBirth,
          },
        }),
      );
    }
  }

  // 4. Missing official signed PDF or expired PKI certificate on ACTIVE diploma
  if (input.status === 'ACTIVE') {
    if (!input.hasCompletedSignedPdf || input.expiredPdfSignatures.length > 0) {
      results.push(
        makeCandidate({
          diplomaId: input.diplomaId,
          type: 'MISSING_OFFICIAL_SIGNATURE_OR_PDF',
          riskScore: input.expiredPdfSignatures.length > 0 ? 68 : 48,
          confidence: 0.9,
          source: 'AI_RULES',
          evidence: {
            hasCompletedSignedPdf: input.hasCompletedSignedPdf,
            expiredSignatureCount: input.expiredPdfSignatures.length,
            expiredSignatures: input.expiredPdfSignatures,
          },
        }),
      );
    }
  }

  return results;
}

// ============================================================================
// Behavioral & Operational Evaluators
// ============================================================================

/** Returns hour (0-23) in Asia/Ho_Chi_Minh (UTC+7) */
export function vietnamHour(date: Date): number {
  return (date.getUTCHours() + 7) % 24;
}

export function isOffHoursVietnam(date: Date): boolean {
  const hour = vietnamHour(date);
  return hour >= 22 || hour < 6;
}

export type BehavioralCheckInput = {
  diplomaId: string;
  requestedById: string | null;
  approvedById: string | null;
  approvedAt: Date | null;
  revokedAt: Date | null;
  revokedReason: string | null;
  changeRequestCount: number;
  rejectedEventCount: number;
  distinctStaffCount: number;
};

export function evaluateBehavioralRules(
  input: BehavioralCheckInput,
): AnomalyCandidate[] {
  const results: AnomalyCandidate[] = [];

  // 1. Self-approval conflict (only when institution has >1 active staff or always flag as governance audit)
  if (
    input.requestedById &&
    input.approvedById &&
    input.requestedById === input.approvedById &&
    input.distinctStaffCount > 1
  ) {
    results.push(
      makeCandidate({
        diplomaId: input.diplomaId,
        type: 'SELF_APPROVAL_CONFLICT',
        riskScore: 65,
        confidence: 0.95,
        source: 'AI_RULES',
        evidence: {
          actorId: input.approvedById,
          approvedAt: input.approvedAt?.toISOString() || null,
          distinctStaffCount: input.distinctStaffCount,
        },
      }),
    );
  }

  // 2. Off-hours sensitive activity (approval or revocation between 22:00 - 05:59 VN time)
  const offHoursActions: Array<{ action: string; at: string; vnHour: number }> =
    [];
  if (input.approvedAt && isOffHoursVietnam(input.approvedAt)) {
    offHoursActions.push({
      action: 'APPROVE',
      at: input.approvedAt.toISOString(),
      vnHour: vietnamHour(input.approvedAt),
    });
  }
  if (input.revokedAt && isOffHoursVietnam(input.revokedAt)) {
    offHoursActions.push({
      action: 'REVOKE',
      at: input.revokedAt.toISOString(),
      vnHour: vietnamHour(input.revokedAt),
    });
  }
  if (offHoursActions.length > 0) {
    results.push(
      makeCandidate({
        diplomaId: input.diplomaId,
        type: 'OFF_HOURS_SENSITIVE_ACTIVITY',
        riskScore: offHoursActions.some((a) => a.action === 'REVOKE') ? 56 : 46,
        confidence: 0.85,
        source: 'AI_RULES',
        evidence: {
          timezone: 'Asia/Ho_Chi_Minh',
          actions: offHoursActions,
        },
      }),
    );
  }

  // 3. Rapid revocation within 24 hours of approval
  if (input.approvedAt && input.revokedAt) {
    const diffMs = input.revokedAt.getTime() - input.approvedAt.getTime();
    if (diffMs >= 0 && diffMs <= 24 * 3600 * 1000) {
      const hours = Number((diffMs / 3600000).toFixed(1));
      results.push(
        makeCandidate({
          diplomaId: input.diplomaId,
          type: 'RAPID_REVOCATION_AFTER_ISSUE',
          riskScore: hours <= 2 ? 68 : 55,
          confidence: 0.9,
          source: 'AI_RULES',
          evidence: {
            approvedAt: input.approvedAt.toISOString(),
            revokedAt: input.revokedAt.toISOString(),
            hoursBetween: hours,
            revokedReason: input.revokedReason || null,
          },
        }),
      );
    }
  }

  // 4. Frequent change requests or repeated rejections
  if (input.changeRequestCount >= 2 || input.rejectedEventCount >= 2) {
    results.push(
      makeCandidate({
        diplomaId: input.diplomaId,
        type: 'FREQUENT_CHANGE_REQUESTS',
        riskScore:
          input.changeRequestCount >= 3 || input.rejectedEventCount >= 3
            ? 55
            : 44,
        confidence: 0.86,
        source: 'AI_RULES',
        evidence: {
          changeRequestCount: input.changeRequestCount,
          rejectedEventCount: input.rejectedEventCount,
        },
      }),
    );
  }

  return results;
}

// ============================================================================
// Statistical & Cross-Record AI Detectors
// ============================================================================

export type GpaCohortRecord = {
  diplomaId: string;
  programId: string;
  graduationYear: number;
  gpa: number;
  gpaScale: number;
};

/**
 * Detects statistical GPA outliers within each (programId, graduationYear, gpaScale) cohort
 * using Z-score when the cohort is large enough and standard deviation >= 0.05.
 *
 * With the population standard deviation, |Z| can never exceed sqrt(n - 1), so a
 * cohort of 7 tops out at 2.45 and the 2.6 threshold is only reachable from n = 8.
 */
export const MIN_GPA_COHORT_SIZE = 8;

export function detectGpaStatisticalOutliers(
  records: GpaCohortRecord[],
  zThreshold = 2.6,
): AnomalyCandidate[] {
  const cohorts = new Map<string, GpaCohortRecord[]>();
  for (const rec of records) {
    if (!Number.isFinite(rec.gpa)) continue;
    const key = `${rec.programId}:${rec.graduationYear}:${rec.gpaScale}`;
    const list = cohorts.get(key) || [];
    list.push(rec);
    cohorts.set(key, list);
  }

  const results: AnomalyCandidate[] = [];
  cohorts.forEach((group) => {
    if (group.length < MIN_GPA_COHORT_SIZE) return;
    const mean = group.reduce((s, r) => s + r.gpa, 0) / group.length;
    const variance =
      group.reduce((s, r) => s + (r.gpa - mean) ** 2, 0) / group.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev < 0.05) return;

    for (const rec of group) {
      const zScore = (rec.gpa - mean) / stdDev;
      if (Math.abs(zScore) >= zThreshold) {
        results.push(
          makeCandidate({
            diplomaId: rec.diplomaId,
            type: 'GPA_STATISTICAL_OUTLIER',
            riskScore: Math.abs(zScore) >= 3.5 ? 58 : 42,
            confidence: Math.min(
              0.95,
              0.7 + (Math.abs(zScore) - zThreshold) * 0.1,
            ),
            source: 'AI_RULES',
            evidence: {
              gpa: rec.gpa,
              gpaScale: rec.gpaScale,
              cohortSize: group.length,
              cohortMean: Number(mean.toFixed(2)),
              cohortStdDev: Number(stdDev.toFixed(2)),
              zScore: Number(zScore.toFixed(2)),
            },
          }),
        );
      }
    }
  });

  return results;
}

export type ActorEventSample = {
  diplomaId: string;
  actorId: string;
  eventType: string;
  createdAt: Date;
};

/**
 * Detects abnormal velocity bursts of sensitive actions (REVOKE, REOPENED, CORRECTION_REQUESTED)
 * by a single actor within a 1-hour bucket.
 */
export function detectActorVelocityBursts(
  events: ActorEventSample[],
  burstThreshold = 8,
): AnomalyCandidate[] {
  const sensitiveTypes = new Set([
    'REVOKED',
    'REVOKE',
    'REOPENED',
    'CORRECTION_REQUESTED',
    'REPLACEMENT_REQUESTED',
  ]);
  const buckets = new Map<
    string,
    { actorId: string; hourBucket: string; items: ActorEventSample[] }
  >();

  for (const ev of events) {
    if (!ev.actorId || !sensitiveTypes.has(ev.eventType)) continue;
    const hourBucket = ev.createdAt.toISOString().slice(0, 13); // YYYY-MM-DDTHH
    const key = `${ev.actorId}:${hourBucket}`;
    const entry = buckets.get(key) || {
      actorId: ev.actorId,
      hourBucket,
      items: [],
    };
    entry.items.push(ev);
    buckets.set(key, entry);
  }

  const results: AnomalyCandidate[] = [];
  const seenDiplomas = new Set<string>();
  buckets.forEach((bucket) => {
    const uniqueDiplomaIds = Array.from(
      new Set(bucket.items.map((item) => item.diplomaId)),
    );
    if (uniqueDiplomaIds.length < burstThreshold) return;
    const score = uniqueDiplomaIds.length >= burstThreshold * 2 ? 78 : 66;
    for (const diplomaId of uniqueDiplomaIds) {
      if (seenDiplomas.has(`${diplomaId}:${bucket.hourBucket}`)) continue;
      seenDiplomas.add(`${diplomaId}:${bucket.hourBucket}`);
      results.push(
        makeCandidate({
          diplomaId,
          type: 'HIGH_VELOCITY_ACTOR_BURST',
          riskScore: score,
          confidence: 0.91,
          source: 'AI_RULES',
          evidence: {
            actorId: bucket.actorId,
            hourBucketUtc: bucket.hourBucket,
            affectedDiplomaCount: uniqueDiplomaIds.length,
            eventCount: bucket.items.length,
            eventTypes: Array.from(
              new Set(bucket.items.map((item) => item.eventType)),
            ),
            threshold: burstThreshold,
          },
        }),
      );
    }
  });

  return results;
}

export type IdentitySample = {
  diplomaId: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  dateOfBirth: Date | null;
  programId: string;
  graduationYear: number;
};

export function normalizePersonName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Detects different student accounts sharing identical fullName + dateOfBirth
 * with ACTIVE diplomas in the same program & graduation year.
 */
export function detectDuplicateIdentities(
  samples: IdentitySample[],
): AnomalyCandidate[] {
  const groups = new Map<string, IdentitySample[]>();
  for (const sample of samples) {
    if (!sample.dateOfBirth || !sample.fullName.trim()) continue;
    const dob = sample.dateOfBirth.toISOString().slice(0, 10);
    const key = `${normalizePersonName(sample.fullName)}|${dob}|${sample.programId}|${sample.graduationYear}`;
    const list = groups.get(key) || [];
    list.push(sample);
    groups.set(key, list);
  }

  const results: AnomalyCandidate[] = [];
  groups.forEach((group) => {
    const distinctStudents = new Set(group.map((g) => g.studentId));
    if (distinctStudents.size < 2) return;
    const studentCodes = Array.from(new Set(group.map((g) => g.studentCode)));
    for (const item of group) {
      results.push(
        makeCandidate({
          diplomaId: item.diplomaId,
          type: 'DUPLICATE_IDENTITY_PATTERN',
          riskScore: 76,
          confidence: 0.92,
          source: 'AI_RULES',
          evidence: {
            fullName: item.fullName,
            dateOfBirth: item.dateOfBirth?.toISOString().slice(0, 10) || null,
            graduationYear: item.graduationYear,
            matchingStudentCodes: studentCodes,
            matchingDiplomaIds: group.map((g) => g.diplomaId),
          },
        }),
      );
    }
  });

  return results;
}

// ============================================================================
// System Operational Health Score
// ============================================================================

export function computeHealthScore(counts: {
  critical: number;
  high: number;
  medium: number;
  low: number;
}): {
  score: number;
  status: 'HEALTHY' | 'ATTENTION' | 'DEGRADED' | 'CRITICAL';
} {
  const penalty =
    counts.critical * 25 +
    counts.high * 10 +
    counts.medium * 4 +
    counts.low * 1;
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const status =
    counts.critical > 0 || score < 50
      ? 'CRITICAL'
      : counts.high > 0 || score < 75
        ? 'DEGRADED'
        : counts.medium > 0 || score < 90
          ? 'ATTENTION'
          : 'HEALTHY';
  return { score, status };
}
