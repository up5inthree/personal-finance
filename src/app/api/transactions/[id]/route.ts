import { z } from "zod";
import { api, jsonBody, requireHousehold } from "@/lib/server";
import { editTransactionInput, revisionInput } from "@/lib/transaction-edit";
import {
  editTransaction,
  setTransactionRemoved,
} from "@/lib/transaction-service";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const rawId = (await params).id;
  return api(async (r) => {
    const { household, user } = await requireHousehold();
    const id = z.uuid().parse(rawId);
    return editTransaction(
      id,
      household.id,
      user.id,
      household.timezone,
      editTransactionInput.parse(await jsonBody(r)),
    );
  })(request);
}
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const rawId = (await params).id;
  return api(async (r) => {
    const { household, user } = await requireHousehold();
    const id = z.uuid().parse(rawId);
    const { revision } = revisionInput.parse(await jsonBody(r));
    return setTransactionRemoved(id, household.id, user.id, revision, false);
  })(request);
}
