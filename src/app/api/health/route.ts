import { getStore } from "@/lib/store";
import { handleApiError, jsonNoStore } from "../_utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const backend = await getStore().resolveBackendMode();
    return jsonNoStore({ ok: true, backend });
  } catch (err) {
    return handleApiError(err);
  }
}
