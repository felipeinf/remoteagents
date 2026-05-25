import { homedir } from "node:os";
import type { ChatMode, ChatState } from "../types.js";

export class ChatStateManager {
  private readonly states = new Map<number, ChatState>();

  get(chatId: number): ChatState {
    let state = this.states.get(chatId);
    if (!state) {
      state = { cwd: homedir(), previousCwd: homedir(), mode: "navigation" };
      this.states.set(chatId, state);
    }
    return state;
  }

  setCwd(chatId: number, newCwd: string): void {
    const state = this.get(chatId);
    state.previousCwd = state.cwd;
    state.cwd = newCwd;
  }

  setMode(chatId: number, mode: ChatMode, clearSession = false): void {
    const state = this.get(chatId);
    state.mode = mode;
    if (clearSession) state.claudeSessionId = undefined;
  }

  setClaudeSessionId(chatId: number, sessionId: string): void {
    this.get(chatId).claudeSessionId = sessionId;
  }
}
