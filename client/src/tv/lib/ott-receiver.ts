/** Bind only after an authenticated receiver session. The resolver owns entitlement checks. */
type Command =
  | {type:'LOAD_MEDIA';contentId:string;position:number}
  | {type:'SEEK';position:number}
  | {type:'VOLUME';level:number;muted:boolean}
  | {type:'PLAY'|'PAUSE'|'STOP'|'REFRESH_SIGNED_URL'|'GET_STATUS'|'DISCONNECT'|'MUTE'; muted?: boolean};

export function bindReceiver(
  video: HTMLVideoElement,
  resolve: (contentId:string, refresh:boolean) => Promise<string>,
  publish: (state:Record<string,unknown>) => void,
) {
  let current = '';
  let revision = 0;
  let closed = false;
  let generation = 0;
  function report(error = false) {
    if (closed) return;
    publish({type:'STATE',seq:++revision,position:video.currentTime || 0,
      duration:Number.isFinite(video.duration) ? video.duration : 0,
      level:video.volume, muted:video.muted, playing:!video.paused, stopped:video.ended || !current,error});
  }
  const events = ['play','pause','seeked','volumechange','ended','timeupdate'];
  const changed = () => report();
  for (const name of events) video.addEventListener(name,changed);
  async function run(m:Command) {
    if (closed) return;
    try {
      switch (m.type) {
        case 'LOAD_MEDIA': case 'REFRESH_SIGNED_URL': {
          const token = ++generation;
          const refresh = m.type === 'REFRESH_SIGNED_URL';
          const id = m.type === 'LOAD_MEDIA' ? m.contentId : current;
          if (!id) throw Error();
          const url = new URL(await resolve(id,refresh));
          if (closed || generation !== token) return;
          if (url.protocol !== 'https:' || url.username || url.password) throw Error();
          const resume = !refresh || !video.paused;
          const position = m.type === 'LOAD_MEDIA' ? m.position : video.currentTime;
          current = id;
          video.src = url.href;
          video.currentTime = position;
          if (resume) await video.play();
          break;
        }
        case 'PLAY': await video.play(); break;
        case 'PAUSE': video.pause(); break;
        case 'SEEK': video.currentTime = Math.min(m.position,video.duration || Infinity); break;
        case 'VOLUME': video.volume = m.level; video.muted = m.muted; break;
        case 'MUTE': video.muted = (m as {muted?: boolean}).muted === true; break;
        case 'GET_STATUS': break;
        case 'STOP': case 'DISCONNECT': generation++; current = ''; video.pause(); video.removeAttribute('src'); video.load(); break;
      }
      report();
    } catch { report(true); }
  }
  return {run,dispose() {
    closed = true;
    generation++;
    for (const name of events) video.removeEventListener(name,changed);
  }};
}
