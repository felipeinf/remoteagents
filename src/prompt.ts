import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export async function promptForToken(): Promise<string> {
  const rl = createInterface({ input, output });
  try {
    const token = await rl.question("Telegram bot token: ");
    return token.trim();
  } finally {
    rl.close();
  }
}
