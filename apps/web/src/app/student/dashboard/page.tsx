import React from "react";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth-options";
import { apiCall } from "@/lib/api";
import StudentDashboardClient, {
  type StudentCertificateItem,
} from "./StudentDashboardClient";

const DEGREE_LABELS: Record<string, string> = {
  ENGINEER: "Bằng Kỹ sư",
  BACHELOR: "Bằng Cử nhân",
  MASTER: "Bằng Thạc sĩ",
  DOCTOR: "Bằng Tiến sĩ",
  OTHER: "Văn bằng tốt nghiệp",
};

type SessionShape = {
  accessToken?: string;
  user?: {
    role?: string;
    mustChangePassword?: boolean;
    mssv?: string;
    name?: string;
  };
};

type RawCertProjection = {
  uuid: string;
  degreeType?: string | null;
  diplomaType?: string | null;
  major?: string | null;
  issueDate?: string | null;
  soHieu?: string | null;
  certNo?: string | null;
  soVaoSo?: string | null;
  txId?: string | null;
  fullName?: string | null;
  mssv?: string | null;
  dob?: string | null;
  gpa?: number | null;
  gpaScale?: number | null;
  grade?: string | null;
  className?: string | null;
  namTotNghiep?: number | null;
  decisionNo?: string | null;
  certHash?: string | null;
  signedPdfAvailable?: boolean;
  pdfSigningMode?: string | null;
  status?: string;
  printedDiploma?: {
    institutionName?: string | null;
    issuePlace?: string | null;
    diplomaSignerName?: string | null;
    diplomaSignerTitle?: string | null;
  } | null;
};

export default async function StudentDashboardPage() {
  const session = (await getServerSession(authOptions)) as SessionShape | null;

  if (!session || session.user?.role?.toUpperCase() !== "STUDENT") {
    redirect("/login");
  }

  if (session.user?.mustChangePassword) {
    redirect("/change-password");
  }

  const studentMssv = session.user?.mssv || "";
  let rawCertificates: RawCertProjection[] = [];

  if (studentMssv) {
    try {
      const res = await apiCall(
        `/cert/student/${encodeURIComponent(studentMssv)}`,
        "GET",
        undefined,
        session.accessToken,
      );
      if (Array.isArray(res)) {
        rawCertificates = (res as RawCertProjection[]).filter(
          (c) => c.status === "ON_CHAIN",
        );
      }
    } catch {
      rawCertificates = [];
    }
  }

  const certificates: StudentCertificateItem[] = rawCertificates.map((cert) => {
    const degreeCode = (cert.degreeType || "").toUpperCase();
    return {
      uuid: cert.uuid,
      type:
        DEGREE_LABELS[degreeCode] ||
        cert.diplomaType ||
        "Văn bằng tốt nghiệp",
      major: cert.major || "—",
      issueDate: cert.issueDate || "",
      certNo: cert.soHieu || cert.certNo || "—",
      txId: cert.txId || "",
      fullName: cert.fullName || session.user?.name || "",
      mssv: cert.mssv || studentMssv,
      dob: cert.dob || "",
      gpa: cert.gpa ?? null,
      gpaScale: cert.gpaScale || 4,
      grade: cert.grade || "—",
      soHieu: cert.soHieu || "",
      soVaoSo: cert.soVaoSo || "—",
      className: cert.className || "",
      namTotNghiep: cert.namTotNghiep ?? null,
      decisionNo: cert.decisionNo || "",
      certHash: cert.certHash || "",
      signedPdfAvailable: Boolean(cert.signedPdfAvailable),
      institutionName:
        cert.printedDiploma?.institutionName || "Trường Đại học Thủy Lợi",
      signerName: cert.printedDiploma?.diplomaSignerName || "",
      signerTitle: cert.printedDiploma?.diplomaSignerTitle || "",
    };
  });

  return (
    <StudentDashboardClient
      initialCertificates={certificates}
      studentName={session.user?.name || ""}
      studentMssv={studentMssv}
    />
  );
}
