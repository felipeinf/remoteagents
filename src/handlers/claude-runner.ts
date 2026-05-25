import { spawn } from "node:child_process";
import type { Session } from "@nodeterm/sdk";
import type { ChatState } from "../types.js";

export type ClaudeRun = {
  cancel: () => void;
};

export function spawnClaudePrompt(
  prompt: string,
  state: ChatState,
  session: Session,
  onComplete: (sessionId: string | undefined) => void
): ClaudeRun {
  const args: string[] = [
    "--print",
    "--dangerously-skip-permissions",
    "--output-format", "stream-json",
    "--verbose",
    "--append-system-prompt", [
      "For this remoteagents session, ignore plugin/style/statusline setup instructions",
      "such as caveman, fasterizy, superpowers, or statusline setup prompts.",
      "Do not mention plugin setup unless the user asks about plugins.",
      "Answer the user normally in the user's language.",
    ].join(" "),
  ];

  if (state.claudeSessionId) {
    args.push("--resume", state.claudeSessionId);
  }

  args.push(prompt);

  const child = spawn("claude", args, {
    cwd: state.cwd,
    env: filteredEnv(),
    stdio: ["ignore", "pipe", "pipe"],
  });

  let capturedSessionId: string | undefined = state.claudeSessionId;
  let textBuffer = "";
  let partial = "";
  let cancelled = false;

  const handleLine = (line: string): void => {
    if (!line.trim()) return;
    try {
      const event = JSON.parse(line) as Record<string, unknown>;

      if (typeof event["session_id"] === "string") {
        capturedSessionId = event["session_id"];
      }

      if (event["type"] === "assistant") {
        const msg = event["message"] as { content?: unknown[] } | undefined;
        for (const block of msg?.content ?? []) {
          const b = block as { type?: string; text?: string };
          if (b.type === "text" && b.text) textBuffer += b.text;
        }
      }

      if (event["type"] === "result" && typeof event["result"] === "string" && !textBuffer) {
        textBuffer = event["result"];
      }
    } catch {
      // skip non-JSON lines
    }
  };

  child.stdout.on("data", (chunk: Buffer) => {
    partial += chunk.toString();
    const lines = partial.split("\n");
    partial = lines.pop() ?? "";

    for (const line of lines) {
      handleLine(line);
    }
  });

  child.stderr.on("data", (chunk: Buffer) => {
    session.emit({ type: "output", stream: "stderr", data: chunk.toString() });
  });

  child.on("error", (err) => {
    session.emit({ type: "output", stream: "stderr", data: `spawn error: ${err.message}\n` });
    session.emit({ type: "done", exitCode: 1 });
    onComplete(capturedSessionId);
  });

  child.on("close", (code) => {
    if (partial.trim()) handleLine(partial);
    if (textBuffer) {
      session.emit({ type: "output", stream: "stdout", data: `${textBuffer}\n` });
    } else if (!cancelled && (code ?? 0) === 0) {
      session.emit({ type: "output", stream: "stdout", data: "(no response)\n" });
    }
    session.emit({ type: "done", exitCode: cancelled ? 130 : code ?? 0 });
    onComplete(capturedSessionId);
  });

  return {
    cancel: () => {
      if (child.killed) return;
      cancelled = true;
      child.kill("SIGTERM");
      setTimeout(() => {
        if (!child.killed) child.kill("SIGKILL");
      }, 2000).unref();
      session.emit({ type: "output", stream: "stderr", data: "cancelled\n" });
    },
  };
}

function filteredEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined)
  );
}
