import { NextResponse } from "next/server";
import { apiCall } from "@/lib/api";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const data = await apiCall("/auth/forgot-password/send-otp", "POST", body);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Không gửi được mã OTP khôi phục mật khẩu",
      },
      { status: error.status || 500 },
    );
  }
}
