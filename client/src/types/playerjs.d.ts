declare module "player.js" {
  export type TimeUpdateData = {
    seconds: number;
    duration: number;
  };

  export class Player {
    constructor(iframe: HTMLIFrameElement);
    play(): void;
    pause(): void;
    getPaused(callback: (paused: boolean) => void): void;
    getDuration(callback: (duration: number) => void): void;
    getCurrentTime(callback: (seconds: number) => void): void;
    setCurrentTime(seconds: number): void;
    on(event: "ready" | "play" | "pause" | "ended", callback: () => void): boolean;
    on(event: "timeupdate", callback: (data: TimeUpdateData) => void): boolean;
    off(event: "ready" | "play" | "pause" | "ended", callback?: () => void): boolean;
    off(event: "timeupdate", callback?: (data: TimeUpdateData) => void): boolean;
  }

  const playerjs: {
    Player: typeof Player;
  };

  export default playerjs;
}
