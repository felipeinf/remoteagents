import type { RuntimeHandler } from "@nodeterm/sdk";
import { ChatStateManager } from "../state/chat-state.js";
import { listDirectory, parseCatTarget, parseCdTarget, readTextFile, resolveDirectory } from "./navigation.js";
import { spawnClaudePrompt } from "./claude-runner.js";
import type { AgentPayload, TelegramMeta } from "../types.js";

export function createAgentHandler(): RuntimeHandler<AgentPayload, unknown, TelegramMeta> {
  const states = new ChatStateManager();
  const activeRuns = new Map<number, { cancel: () => void }>();

  return (request, context) => {
    const session = context.createSession(request);
    const chatId = request.meta?.chatId ?? 0;
    const text = request.payload.text.trim();
    const state = states.get(chatId);

    const out = (data: string) => session.emit({ type: "output", stream: "stdout", data: `${data}\n` });
    const err = (data: string) => session.emit({ type: "output", stream: "stderr", data: `${data}\n` });
    const done = (exitCode = 0) => session.emit({ type: "done", exitCode });

    if (text === "/cancel" || text === "/stop") {
      const run = activeRuns.get(chatId);
      if (!run) {
        out("No active execution.");
        done();
        return session.response();
      }
      run.cancel();
      activeRuns.delete(chatId);
      done(130);
      return session.response();
    }

    // cd — works in any mode
    const cdTarget = parseCdTarget(text);
    if (cdTarget !== null) {
      resolveDirectory(cdTarget, state.cwd, state.previousCwd)
        .then((newCwd) => {
          states.setCwd(chatId, newCwd);
          out(newCwd);
          done();
        })
        .catch((error: unknown) => {
          err(error instanceof Error ? error.message : String(error));
          done(1);
        });
      return session.response();
    }

    // pwd — works in any mode
    if (text === "pwd") {
      out(state.cwd);
      done();
      return session.response();
    }

    // ls — works in any mode
    if (text === "ls" || text === "ls -a") {
      listDirectory(state.cwd, text === "ls -a")
        .then((listing) => {
          out(listing);
          done();
        })
        .catch((error: unknown) => {
          err(error instanceof Error ? error.message : String(error));
          done(1);
        });
      return session.response();
    }

    // cat <file> — works in any mode
    const catTarget = parseCatTarget(text);
    if (catTarget !== null) {
      readTextFile(catTarget, state.cwd)
        .then((contents) => {
          out(contents || "(empty)");
          done();
        })
        .catch((error: unknown) => {
          err(error instanceof Error ? error.message : String(error));
          done(1);
        });
      return session.response();
    }

    // /exit /done — leave claude mode
    if (text === "/exit" || text === "/done") {
      if (state.mode === "claude") {
        states.setMode(chatId, "navigation");
        out(`Navigation mode. In: ${state.cwd}`);
      } else {
        out("Not in a Claude session.");
      }
      done();
      return session.response();
    }

    // /new — fresh claude session (only in claude mode)
    if (text === "/new" && state.mode === "claude") {
      states.setMode(chatId, "claude", true);
      out(`New Claude session. In: ${state.cwd}`);
      done();
      return session.response();
    }

    // /claude [new] — enter claude mode
    if (text === "/claude" || text.startsWith("/claude ")) {
      const isNew = text === "/claude new";
      states.setMode(chatId, "claude", isNew);
      const s = states.get(chatId);
      const label = isNew
        ? "New Claude session"
        : s.claudeSessionId
          ? "Resuming Claude session"
          : "Claude session";
      out(`${label} in: ${state.cwd}\nSend prompts · /exit to navigate · /new for fresh session`);
      done();
      return session.response();
    }

    // claude mode — forward prompt
    if (state.mode === "claude") {
      out("thinking…");
      const run = spawnClaudePrompt(text, state, session, (sessionId) => {
        activeRuns.delete(chatId);
        if (sessionId) states.setClaudeSessionId(chatId, sessionId);
      });
      activeRuns.set(chatId, run);
      return session.response();
    }

    // navigation mode — unknown input
    out(`Navigation mode · cd <path> · pwd · ls · cat <file> · /claude\nIn: ${state.cwd}`);
    done();
    return session.response();
  };
}
