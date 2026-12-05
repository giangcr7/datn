"use client";

import { useState } from "react";
import { Button, Descriptions, Result, Space, message } from "antd";
import { FilePdfOutlined } from "@ant-design/icons";
import type { DiplomaVerification } from "@/lib/public-verification";

const degreeLabels: Record<string, string> = {
  BACHELOR: "Bằng cử nhân",
  ENGINEER: "Bằng kỹ sư",
  MASTER: "Bằng thạc sĩ",
  DOCTOR: "Bằng tiến sĩ",
  OTHER: "Loại khác",
};
const pendingStatuses = new Set([
  "UNAVAILABLE",
  "PKI_UNAVAILABLE",
  "ANCHOR_PENDING",
  "NOT_APPROVED",
  "REPLACEMENT_PENDING",
]);

function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

export default function DiplomaVerificationResult({
  verification,
}: {
  verification: DiplomaVerification;
}) {
  const [exporting, setExporting] = useState(false);

  async function handleDownloadReceipt() {
    setExporting(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "mm", format: "a4" });
      const nowStr = new Date().toLocaleString("vi-VN");
      const receiptId = `VR-${Date.now().toString(36).toUpperCase()}`;
      const statusText = verification.isValid
        ? "HOP LE (VERIFIED)"
        : `KHONG HOP LE (${verification.verificationStatus || "INVALID"})`;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.text("DIPLOMACHAIN — BIEN NHAN XAC THUC VAN BANG", 105, 22, {
        align: "center",
      });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(
        "Phan hieu Truong Dai hoc Thuy loi | He thong Xac thuc Van bang Blockchain",
        105,
        29,
        { align: "center" },
      );
      doc.line(20, 34, 190, 34);

      let y = 44;
      const addRow = (label: string, value: string) => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.text(`${label}:`, 22, y);
        doc.setFont("helvetica", "normal");
        const lines = doc.splitTextToSize(
          stripVietnameseDiacritics(value || "-"),
          115,
        );
        doc.text(lines, 75, y);
        y += Math.max(8, lines.length * 6 + 2);
      };

      addRow("Ma bien nhan", receiptId);
      addRow("Thoi diem xac thuc", nowStr);
      addRow("Ket qua xac thuc", statusText);

      const d = verification.details;
      if (d) {
        addRow("Ho va ten", d.studentName || "-");
        addRow("Nganh dao tao", d.major || "-");
        addRow(
          "Loai van bang",
          degreeLabels[d.degreeType || ""] || d.degreeType || "-",
        );
        addRow("Xep loai", d.grade || "-");
        addRow("Nam tot nghiep", String(d.namTotNghiep || "-"));
        addRow("So hieu van bang", d.soHieu || "-");
        addRow("So vao so goc", d.soVaoSo || "-");
        addRow("Ngay cap", d.issueDate || "-");
      } else if (verification.message) {
        addRow("Chi tiet", verification.message);
      }

      y += 6;
      doc.line(20, y, 190, y);
      y += 8;
      doc.setFontSize(9);
      doc.setTextColor(90);
      doc.text(
        "Bien nhan nay duoc tao tu dong tu Cong xac thuc DiplomaChain (Hyperledger Fabric + PKI PAdES).",
        22,
        y,
      );

      const fileCode = (d?.soHieu || receiptId).replace(/[^a-zA-Z0-9_-]/g, "_");
      doc.save(`Bien_nhan_xac_thuc_${fileCode}.pdf`);
      message.success("Đã tải xuống Biên nhận xác thực (PDF).");
    } catch {
      message.error("Không thể tạo tệp PDF biên nhận xác thực.");
    } finally {
      setExporting(false);
    }
  }

  const receiptButton = (
    <Space wrap className="mt-3">
      <Button
        icon={<FilePdfOutlined />}
        loading={exporting}
        onClick={() => void handleDownloadReceipt()}
      >
        Tải Biên nhận xác thực (PDF)
      </Button>
    </Space>
  );

  if (!verification.isValid) {
    const pending = pendingStatuses.has(verification.verificationStatus || "");
    return (
      <Result
        status={pending ? "warning" : "error"}
        title={pending ? "CHƯA THỂ XÁC THỰC VĂN BẰNG" : "VĂN BẰNG KHÔNG HỢP LỆ"}
        subTitle={verification.message}
        extra={receiptButton}
      />
    );
  }
  const details = verification.details;
  const issueDate = details?.issueDate?.replace(
    /^(\d{4})-(\d{2})-(\d{2})$/,
    "$3/$2/$1",
  );
  return (
    <Result
      status="success"
      title="VĂN BẰNG HỢP LỆ"
      subTitle="Thông tin văn bằng đã được xác thực."
      extra={receiptButton}
    >
      {details && (
        <Descriptions bordered column={1} size="small">
          <Descriptions.Item label="Họ và tên">
            <strong>{details.studentName || "-"}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Ngành đào tạo">
            {details.major || "-"}
          </Descriptions.Item>
          <Descriptions.Item label="Loại văn bằng">
            {degreeLabels[details.degreeType || ""] || "Chưa có thông tin"}
          </Descriptions.Item>
          <Descriptions.Item label="Xếp loại">
            {details.grade || "-"}
          </Descriptions.Item>
          <Descriptions.Item label="Năm tốt nghiệp">
            {details.namTotNghiep || "-"}
          </Descriptions.Item>
          <Descriptions.Item label="Số hiệu văn bằng">
            {details.soHieu || "-"}
          </Descriptions.Item>
          <Descriptions.Item label="Số vào sổ">
            {details.soVaoSo || "-"}
          </Descriptions.Item>
          <Descriptions.Item label="Ngày cấp">
            {issueDate || "Chưa có thông tin"}
          </Descriptions.Item>
          {details.printedDiploma?.issuePlace && (
            <Descriptions.Item label="Nơi cấp">
              {details.printedDiploma.issuePlace}
            </Descriptions.Item>
          )}
        </Descriptions>
      )}
    </Result>
  );
}
