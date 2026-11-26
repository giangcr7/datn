import { NextResponse } from "next/server";
import { apiCall } from "@/lib/api";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const data = await apiCall("/shares/verify-bulk", "POST", body);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Không thể xác thực hàng loạt",
      },
      { status: error.status || 500 },
    );
  }
}
