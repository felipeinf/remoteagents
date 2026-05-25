export type AgentPayload = {
  text: string;
};

export type TelegramMeta = {
  chatId: number;
  messageId: number;
};

export type ChatMode = "navigation" | "claude";

export type ChatState = {
  cwd: string;
  previousCwd: string;
  mode: ChatMode;
  claudeSessionId?: string;
};
