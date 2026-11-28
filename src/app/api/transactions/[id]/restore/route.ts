import { z } from "zod";
import { api, jsonBody, requireHousehold } from "@/lib/server";
import { revisionInput } from "@/lib/transaction-edit";
import { setTransactionRemoved } from "@/lib/transaction-service";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const rawId = (await params).id;
  return api(async (r) => {
    const { household, user } = await requireHousehold();
    const id = z.uuid().parse(rawId);
    const { revision } = revisionInput.parse(await jsonBody(r));
    return setTransactionRemoved(id, household.id, user.id, revision, true);
  })(request);
}
