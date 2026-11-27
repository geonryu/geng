import { cache } from "react";

import { isOrderStatus, type OrderStatus } from "@/features/orders/state";
import type { TossVirtualAccount } from "@/lib/integrations/pg/toss/client";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * 회원 본인의 자사몰 주문 조회 — 세션 클라이언트 + RLS(orders_select_own).
 * 결제 정보는 민감 컬럼을 뺀 member_payments_v 로만 읽는다.
 */
export type MemberOrderRow = {
  orderNo: string;
  createdAt: string;
  orderName: string;
  totalAmount: number;
  status: OrderStatus;
};

export const listMemberOrders = cache(async (memberId: string): Promise<MemberOrderRow[]> => {
  if (!hasSupabaseEnv()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("orders")
    .select("order_no, created_at, order_name, total_amount, status")
    .eq("member_id", memberId)
    .order("created_at", { ascending: false })
    .limit(200);

  return (data ?? [])
    .filter((row) => isOrderStatus(row.status))
    .map((row) => ({
      orderNo: row.order_no,
      createdAt: row.created_at,
      orderName: row.order_name,
      totalAmount: row.total_amount,
      status: row.status as OrderStatus,
    }));
});

export type MemberOrderDetail = MemberOrderRow & {
  id: string;
  itemsAmount: number;
  shippingAmount: number;
  recipient: {
    name: string;
    phone: string;
    postcode: string;
    address: string;
    addressDetail: string | null;
    memo: string | null;
  };
  expiresAt: string | null;
  items: {
    id: string;
    productName: string;
    optionLabel: string | null;
    thumbnailSrc: string | null;
    unitPrice: number;
    quantity: number;
    lineAmount: number;
  }[];
  payment: {
    method: string | null;
    status: string;
    approvedAmount: number;
    canceledAmount: number;
    virtualAccount: TossVirtualAccount | null;
  } | null;
};

export const getMemberOrder = cache(
  async (memberId: string, orderNo: string): Promise<MemberOrderDetail | null> => {
    if (!hasSupabaseEnv()) return null;
    const supabase = await createClient();

    const { data: order } = await supabase
      .from("orders")
      .select(
        "id, order_no, created_at, order_name, status, items_amount, shipping_amount, total_amount, expires_at, " +
          "recipient_name, recipient_phone, postcode, address, address_detail, delivery_memo, " +
          "order_items(id, product_name, option_label, thumbnail_src, unit_price, quantity, line_amount)",
      )
      .eq("member_id", memberId)
      .eq("order_no", orderNo)
      .maybeSingle();
    if (!order) return null;

    const row = order as unknown as {
      id: string;
      order_no: string;
      created_at: string;
      order_name: string;
      status: string;
      items_amount: number;
      shipping_amount: number;
      total_amount: number;
      expires_at: string | null;
      recipient_name: string;
      recipient_phone: string;
      postcode: string;
      address: string;
      address_detail: string | null;
      delivery_memo: string | null;
      order_items: {
        id: string;
        product_name: string;
        option_label: string | null;
        thumbnail_src: string | null;
        unit_price: number;
        quantity: number;
        line_amount: number;
      }[];
    };
    if (!isOrderStatus(row.status)) return null;

    const { data: payment } = await supabase
      .from("member_payments_v")
      .select("method, status, approved_amount, canceled_amount, virtual_account")
      .eq("order_id", row.id)
      .order("approved_at", { ascending: false, nullsFirst: false })
      .limit(1)
      .maybeSingle();

    return {
      id: row.id,
      orderNo: row.order_no,
      createdAt: row.created_at,
      orderName: row.order_name,
      status: row.status,
      totalAmount: row.total_amount,
      itemsAmount: row.items_amount,
      shippingAmount: row.shipping_amount,
      expiresAt: row.expires_at,
      recipient: {
        name: row.recipient_name,
        phone: row.recipient_phone,
        postcode: row.postcode,
        address: row.address,
        addressDetail: row.address_detail,
        memo: row.delivery_memo,
      },
      items: row.order_items.map((item) => ({
        id: item.id,
        productName: item.product_name,
        optionLabel: item.option_label,
        thumbnailSrc: item.thumbnail_src,
        unitPrice: item.unit_price,
        quantity: item.quantity,
        lineAmount: item.line_amount,
      })),
      payment: payment
        ? {
            method: payment.method,
            status: payment.status,
            approvedAmount: payment.approved_amount,
            canceledAmount: payment.canceled_amount,
            virtualAccount: (payment.virtual_account as TossVirtualAccount | null) ?? null,
          }
        : null,
    };
  },
);
