declare module "player.js" {
  export type TimeUpdateData = {
    seconds: number;
    duration: number;
  };

  export class Player {
    constructor(iframe: HTMLIFrameElement);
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
