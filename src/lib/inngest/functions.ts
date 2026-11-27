import { commitInventoryImport, commitOrderImport } from "@/features/ingestion/jobs";
import { pushInventory } from "@/features/inventory/jobs";
import { expireUnpaidOrders, handleTossWebhook } from "@/features/payments/jobs";
import { pushProductStatus, runDueSchedules } from "@/features/scheduling/jobs";

/** /api/inngest 에 등록되는 함수 목록. 새 잡은 여기에 추가한다. */
export const functions = [
  runDueSchedules,
  pushProductStatus,
  commitOrderImport,
  commitInventoryImport,
  pushInventory,
  handleTossWebhook,
  expireUnpaidOrders,
];
