import { z } from "zod";
import { api, HttpError, requireHousehold } from "@/lib/server";
import { checkBankConnection } from "@/lib/bank-connections";
import { SimplefinError } from "@/lib/simplefin";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return api(async () => {
    const { household } = await requireHousehold();
    const id = z.uuid().parse((await params).id);
    try {
      return await checkBankConnection(id, household.id, {
        includeActivity:
          new URL(request.url).searchParams.get("activity") === "1",
      });
    } catch (error) {
      if (error instanceof SimplefinError)
        throw new HttpError(503, error.message);
      throw error;
    }
  })(request);
}
