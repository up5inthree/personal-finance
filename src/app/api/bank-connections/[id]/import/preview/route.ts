import { z } from "zod";
import { api, HttpError, jsonBody, requireHousehold } from "@/lib/server";
import {
  previewSimplefinImport,
  simplefinPreviewInput,
} from "@/lib/simplefin-import";
import { SimplefinError } from "@/lib/simplefin";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return api(async () => {
    const { household } = await requireHousehold();
    const id = z.uuid().parse((await params).id);
    const input = simplefinPreviewInput.parse(await jsonBody(request));
    try {
      return await previewSimplefinImport(household.id, id, input);
    } catch (error) {
      if (error instanceof SimplefinError)
        throw new HttpError(503, error.message);
      throw error;
    }
  })(request);
}
