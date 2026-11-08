import { NextResponse, type NextRequest } from "next/server";

import { getCurrentAdmin } from "@/features/admin/auth";
import { canAccess } from "@/features/admin/permissions";
import { SALES_CHANNELS } from "@/features/orders/channels";
import { createClient } from "@/lib/supabase/server";
import { kstDate } from "@/lib/utils/kst";

/**
 * CSV 채널용 재고 내보내기 (REQ003-02). API 가 없는 채널은 이 파일을 채널 관리자에 올린다.
 * 열: 채널 상품번호 · 품목코드 · SKU · 수량. 매핑된 SKU 만 나간다.
 */
function cell(value: unknown) {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export async function GET(request: NextRequest) {
  const admin = await getCurrentAdmin();
  if (!admin || !canAccess(admin.role, "inventory")) {
    return NextResponse.json({ error: "권한이 없습니다" }, { status: 403 });
  }

  const channel = request.nextUrl.searchParams.get("channel") ?? "";
  if (!SALES_CHANNELS.some((item) => item.id === channel)) {
    return NextResponse.json({ error: "알 수 없는 채널" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("channel_skus")
    .select("external_product_id, external_variant_id, sku, inventory_items(quantity, name)")
    .eq("channel", channel)
    .order("sku")
    .limit(20000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const lines = [["채널상품번호", "품목코드", "SKU", "상품명", "수량"].join(",")];
  for (const row of data ?? []) {
    const item = row.inventory_items as unknown as { quantity: number; name: string } | null;
    lines.push([row.external_product_id, row.external_variant_id, row.sku, item?.name, item?.quantity].map(cell).join(","));
  }

  // 엑셀이 한글을 깨뜨리지 않도록 BOM 을 붙인다.
  return new NextResponse(`﻿${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="inventory-${channel}-${kstDate()}.csv"`,
    },
  });
}
