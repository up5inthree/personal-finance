import { z } from "zod";
import {
  api,
  HttpError,
  jsonBody,
  limited,
  requireHousehold,
} from "@/lib/server";
import { connectSimplefin } from "@/lib/bank-connections";
import { SimplefinError } from "@/lib/simplefin";
export const POST = api(async (request) => {
  const { household, user } = await requireHousehold();
  await limited(`bank-connect:${household.id}`, 10);
  const input = z
    .object({
      label: z.string().trim().min(1).max(60),
      token: z.string().trim().min(1).max(6000),
    })
    .parse(await jsonBody(request));
  try {
    return await connectSimplefin(
      { householdId: household.id, userId: user.id },
      input.label,
      input.token,
    );
  } catch (error) {
    if (error instanceof SimplefinError)
      throw new HttpError(
        error.code === "setup_required" ? 503 : 400,
        error.message,
      );
    throw error;
  }
});
