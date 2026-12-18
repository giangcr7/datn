export type DiplomaVerification = {
  isValid: boolean;
  message: string;
  verificationStatus?: string;
  signedPdfAvailable?: boolean;
  details?: {
    studentName?: string;
    major?: string;
    grade?: string;
    issueDate?: string | null;
    degreeType?: string | null;
    soVaoSo?: string;
    soHieu?: string;
    namTotNghiep?: string | number;
    printedDiploma?: { issuePlace?: string | null } | null;
    replacementUuid?: string;
    replacementCertificateNo?: string;
  };
};

