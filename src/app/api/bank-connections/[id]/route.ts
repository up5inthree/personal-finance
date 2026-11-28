import { z } from "zod";
import { api, requireHousehold } from "@/lib/server";
import { disconnectBankConnection } from "@/lib/bank-connections";
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return api(async () => {
    const { household } = await requireHousehold();
    return disconnectBankConnection(
      z.uuid().parse((await params).id),
      household.id,
    );
  })(request);
}
