export interface PukuContext {
  term?: string;
  episodeId?: string;
  cueId?: string;
}

export interface PukuTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface PukuRequest {
  messages: PukuTurn[];
  context?: PukuContext;
}

export interface PukuReply {
  answer: string;
}
