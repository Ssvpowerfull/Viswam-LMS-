export interface HWEvent {
  eventType:
    | 'up'
    | 'down'
    | 'left'
    | 'right'
    | 'select'
    | 'menu'
    | 'playPause'
    | 'rewind'
    | 'fastForward'
    | string;
  tag?: number;
  target?: number;
}
