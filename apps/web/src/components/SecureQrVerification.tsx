"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Card,
  Space,
  Spin,
  Tag,
  Typography,
  Upload,
  message,
} from "antd";
import {
  CameraOutlined,
  PictureOutlined,
  QrcodeOutlined,
  StopOutlined,
} from "@ant-design/icons";
import jsQR from "jsqr";
import DiplomaVerificationResult from "@/components/DiplomaVerificationResult";
import type { DiplomaVerification } from "@/lib/public-verification";

const { Text } = Typography;

/**
 * Strictly extracts ONLY a private DiplomaChain share token (?share=...).
 * Rejects raw UUIDs, certificate numbers, or arbitrary URLs to protect student PII.
 */
function extractPrivateShareToken(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const token = parsed.searchParams.get("share")?.trim();
    if (token && token.length >= 20 && /^[A-Za-z0-9_-]+$/.test(token)) {
      return token;
    }
    return null;
  } catch {
    return null;
  }
}

export default function SecureQrVerification() {
  const [cameraActive, setCameraActive] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verification, setVerification] = useState<DiplomaVerification | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState("");
  const [decodedLabel, setDecodedLabel] = useState("");
  const scannerRef = useRef<any>(null);
  const verifyingRef = useRef(false);
  const containerId = "diplomachain-secure-qr-reader";

  const stopCamera = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) await instance.stop();
        await instance.clear();
      } catch {
        // Ignore cleanup errors
      }
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const verifyRawQrText = async (rawText: string, sourceLabel: string) => {
    if (verifyingRef.current) return;
    const token = extractPrivateShareToken(rawText);
    if (!token) {
      setVerification(null);
      setErrorMsg(
        "Mã QR này KHÔNG phải liên kết chia sẻ bảo mật của DiplomaChain (?share=...). Hệ thống từ chối xác thực mã công khai để bảo vệ dữ liệu cá nhân sinh viên.",
      );
      return;
    }
    verifyingRef.current = true;
    setVerifying(true);
    setErrorMsg("");
    setVerification(null);
    setDecodedLabel(sourceLabel);
    try {
      const response = await fetch("/api/shares/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(
          data.error ||
            data.message ||
            "Liên kết chia sẻ trong mã QR đã hết hạn hoặc bị thu hồi.",
        );
      }
      setVerification(data);
      message.success("Đã giải mã QR bảo mật và xác thực thành công");
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Không thể xác thực văn bằng từ mã QR này.",
      );
    } finally {
      verifyingRef.current = false;
      setVerifying(false);
    }
  };

  const startCamera = async () => {
    setErrorMsg("");
    setVerification(null);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      setCameraActive(true);
      await new Promise((resolve) => setTimeout(resolve, 120));
      const scanner = new Html5Qrcode(containerId);
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText: string) => {
          void stopCamera();
          void verifyRawQrText(decodedText, "Quét trực tiếp từ Camera");
        },
        () => {
          // Ignore per-frame decode misses
        },
      );
    } catch {
      await stopCamera();
      setErrorMsg(
        "Không thể mở camera trình duyệt. Hãy cấp quyền Camera cho Chrome hoặc sử dụng nút 'Tải ảnh chụp mã QR'.",
      );
    }
  };

  const decodeQrFromImage = async (file: File) => {
    setErrorMsg("");
    setVerification(null);
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Trình duyệt không hỗ trợ xử lý ảnh");
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height);
      if (!decoded?.data) {
        setErrorMsg(
          "Không tìm thấy mã QR rõ nét trong ảnh tải lên. Hãy chụp rõ hơn và thử lại.",
        );
        return;
      }
      await verifyRawQrText(decoded.data, `Ảnh QR: ${file.name}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Không đọc được ảnh mã QR",
      );
    }
  };

  return (
    <Card
      className="mt-4"
      title={
        <Space wrap>
          <QrcodeOutlined style={{ color: "#0056b3" }} />
          <span>Quét mã QR chia sẻ bảo mật (Camera / Ảnh chụp)</span>
          <Tag color="green">Chỉ nhận liên kết chia sẻ có thời hạn</Tag>
        </Space>
      }
    >
      <Text type="secondary" className="block mb-4 text-sm">
        Quét mã QR do sinh viên tạo trong Cổng sinh viên. Ảnh được giải mã cục
        bộ ngay trên trình duyệt; hệ thống chỉ chấp nhận liên kết chia sẻ bảo
        mật (<code>?share=...</code>) và từ chối mọi mã công khai không hợp lệ.
      </Text>

      <Space wrap className="mb-4">
        {!cameraActive ? (
          <Button
            type="primary"
            icon={<CameraOutlined />}
            onClick={() => void startCamera()}
            disabled={verifying}
          >
            Bật Camera quét QR
          </Button>
        ) : (
          <Button
            danger
            icon={<StopOutlined />}
            onClick={() => void stopCamera()}
          >
            Tắt Camera
          </Button>
        )}
        <Upload
          accept="image/png,image/jpeg,image/webp"
          showUploadList={false}
          disabled={verifying}
          beforeUpload={(file) => {
            void decodeQrFromImage(file);
            return false;
          }}
        >
          <Button icon={<PictureOutlined />} disabled={verifying}>
            Tải ảnh chụp mã QR
          </Button>
        </Upload>
      </Space>

      <div
        id={containerId}
        style={{
          display: cameraActive ? "block" : "none",
          width: "100%",
          maxWidth: 420,
          margin: "0 auto 16px",
          borderRadius: 8,
          overflow: "hidden",
          border: "1px solid #d9d9d9",
        }}
      />

      {verifying && (
        <div className="my-4 text-center">
          <Spin description="Đang đối chiếu mã chia sẻ trên Hyperledger Fabric..." />
        </div>
      )}

      {errorMsg && (
        <Alert
          type="error"
          showIcon
          className="mt-3"
          message="Không xác thực được mã QR"
          description={errorMsg}
        />
      )}

      {verification && (
        <div className="mt-4">
          <Alert
            type="success"
            showIcon
            className="mb-4"
            message={`Xác thực thành công qua QR bảo mật (${decodedLabel})`}
          />
          <DiplomaVerificationResult verification={verification} />
        </div>
      )}
    </Card>
  );
}
