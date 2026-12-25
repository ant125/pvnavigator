import "server-only";

import { checkBotId } from "botid/server";

export type BotVerdict = "human" | "bot" | "error";

/**
 * BotID Basic. Only an explicit human verdict passes; a missing or invalid
 * challenge token is classified as a bot by BotID. Errors fail closed.
 * In local development BotID returns a human verdict without a challenge.
 */
export async function verifyHumanRequest(): Promise<BotVerdict> {
  try {
    const verification = await checkBotId({ advancedOptions: { checkLevel: "basic" } });
    return verification.isHuman && !verification.isBot ? "human" : "bot";
  } catch {
    return "error";
  }
}
