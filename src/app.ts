import { createRuntime } from "@nodeterm/sdk";
import { TelegramConnector } from "./connectors/telegram/index.js";
import { createAgentHandler } from "./handlers/index.js";

export type StartAppOptions = {
  token: string;
};

export async function startApp(options: StartAppOptions): Promise<void> {
  const connector = new TelegramConnector(options.token);
  const runtime = createRuntime({
    connectors: [connector],
    handler: createAgentHandler(),
  });

  process.once("SIGINT", async () => {
    await runtime.stop();
    process.exit(0);
  });

  process.once("SIGTERM", async () => {
    await runtime.stop();
    process.exit(0);
  });

  await runtime.start();
  console.log("remoteagents running.");
}
