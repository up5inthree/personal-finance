import { z } from "zod";
import { api, HttpError, jsonBody, requireHousehold } from "@/lib/server";
import {
  commitSimplefinImport,
  simplefinCommitInput,
} from "@/lib/simplefin-import";
import { SimplefinError } from "@/lib/simplefin";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return api(async () => {
    const { household, user } = await requireHousehold();
    const id = z.uuid().parse((await params).id);
    const input = simplefinCommitInput.parse(
      await jsonBody(request, 96 * 1024),
    );
    try {
      return await commitSimplefinImport(household.id, id, user.id, input);
    } catch (error) {
      if (error instanceof SimplefinError)
        throw new HttpError(503, error.message);
      throw error;
    }
  })(request);
}
