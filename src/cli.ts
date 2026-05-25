#!/usr/bin/env node
import { Command } from "commander";
import { startApp } from "./app.js";
import { promptForToken } from "./prompt.js";

const program = new Command();

program
  .name("remoteagents")
  .description("Remote Claude Code sessions via Telegram and other connectors.")
  .version("0.1.0");

program
  .command("start")
  .description("Start the remoteagents server")
  .option("-t, --token <token>", "Telegram bot token")
  .action(async (opts: { token?: string }) => {
    const token = opts.token ?? process.env["TELEGRAM_BOT_TOKEN"] ?? (await promptForToken());
    await startApp({ token });
  });

program.parse();
