export function createReplayAdapter(options?: {
  store?: any;
  file?: string | null;
  speed?: number;
  sessionsDir?: string | null;
}): {
  start(): Promise<void> | void;
  stop(): void;
  pause(): Record<string, any>;
  resume(): Record<string, any>;
  setSpeed(speed: number): Record<string, any>;
  getStatus(): Record<string, any>;
};
