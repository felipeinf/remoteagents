import { Telegraf } from "telegraf";
import type { Connector, ConnectorHandler, SessionEvent } from "@nodeterm/sdk";
import type { AgentPayload, TelegramMeta } from "../../types.js";

export class TelegramConnector implements Connector<AgentPayload, unknown, TelegramMeta> {
  readonly name = "telegram";
  private readonly bot: Telegraf;
  private readonly pending = new Set<number>();

  constructor(token: string) {
    this.bot = new Telegraf(token);
  }

  async start(handler: ConnectorHandler<AgentPayload, unknown, TelegramMeta>): Promise<void> {
    this.bot.start(async (ctx) => {
      await ctx.reply(
        "remoteagents connected.\n\n" +
        "Navigate: cd <path>, pwd\n" +
        "Start session: /claude\n" +
        "Resume session: /claude\n" +
        "Fresh session: /claude new\n" +
        "Exit session: /exit"
      );
    });

    this.bot.on("text", async (ctx) => {
      const chatId = ctx.chat.id;
      const text = ctx.message.text.trim();

      if (!text || text === "/start") return;

      if (this.pending.has(chatId) && text !== "/cancel" && text !== "/stop") {
        await ctx.reply("Claude is processing your previous message. Please wait.");
        return;
      }

      await this.dispatch(
        text,
        chatId,
        ctx.message.message_id,
        actorName(ctx),
        handler,
        (msg) => ctx.reply(msg)
      );
    });

    await this.bot.launch();
  }

  async stop(): Promise<void> {
    this.bot.stop();
  }

  private async dispatch(
    text: string,
    chatId: number,
    messageId: number,
    actor: string | undefined,
    handler: ConnectorHandler<AgentPayload, unknown, TelegramMeta>,
    reply: (text: string) => Promise<unknown>
  ): Promise<void> {
    this.pending.add(chatId);

    try {
      const response = await handler({
        id: `${chatId}:${messageId}`,
        source: this.name,
        ...(actor ? { actor: { id: String(chatId), name: actor } } : {}),
        payload: { text },
        meta: { chatId, messageId },
        receivedAt: new Date(),
      });

      if (!response.ok) {
        await reply(`error: ${response.error?.message ?? "unknown error"}`);
        this.pending.delete(chatId);
        return;
      }

      if (!response.session) {
        this.pending.delete(chatId);
        return;
      }

      let queue = Promise.resolve();
      response.session.onEvent((event) => {
        queue = queue.then(async () => {
          try {
            await this.sendEvent(event, reply);
          } finally {
            if (event.type === "done" || event.type === "close") {
              this.pending.delete(chatId);
            }
          }
        });
      });
    } catch (error) {
      await reply(`error: ${error instanceof Error ? error.message : String(error)}`);
      this.pending.delete(chatId);
    }
  }

  private async sendEvent(event: SessionEvent, reply: (text: string) => Promise<unknown>): Promise<void> {
    if (event.type === "output") {
      const text = cleanTerminalOutput(event.data);
      if (!text) return;
      for (const chunk of chunkText(text)) {
        await reply(chunk);
      }
      return;
    }

    if (event.type === "error") {
      await reply(`error: ${event.message}`);
      return;
    }

    if (event.type === "done" && event.exitCode !== 0) {
      await reply(`exited with code ${event.exitCode}`);
    }
  }
}

function cleanTerminalOutput(text: string): string {
  return text
    .replace(/\][\s\S]*?(?:|\\)/g, "")
    .replace(/\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();
}

function chunkText(text: string, maxLength = 3900): string[] {
  if (text.length <= maxLength) return [text];
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += maxLength) {
    chunks.push(text.slice(i, i + maxLength));
  }
  return chunks;
}

function actorName(ctx: { from?: { username?: string; first_name?: string } }): string | undefined {
  return ctx.from?.username ?? ctx.from?.first_name;
}
