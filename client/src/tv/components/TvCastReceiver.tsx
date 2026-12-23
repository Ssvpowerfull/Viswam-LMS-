import { useEffect, useRef, useState } from "react";
import { bindReceiver } from "../lib/ott-receiver";
import { connectRelay, tvDeviceId } from "@/lib/ott-cloud-relay";
import { refreshOttStream } from "@/lib/ott/quota-api";
import { pickDesktopCastUrls } from "@/lib/desktop-cast";
import { requestTvOttStream, resolveTvOttRole } from "../lib/tv-ott";

export function TvCastReceiver() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [title, setTitle] = useState("");
  const [role, setRole] = useState(resolveTvOttRole);

  useEffect(() => {
    const sync = () => setRole(resolveTvOttRole());
    sync();
    window.addEventListener("focus", sync);
    const timer = window.setInterval(sync, 2000);
    return () => {
      window.removeEventListener("focus", sync);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!role || !video) return;
    const relay = connectRelay("tv", tvDeviceId(), "SkillHour TV");
    const receiver = bindReceiver(
      video,
      async (contentId, refresh) => {
        // Casting an already-started view must refresh, never open a new view.
        const fresh = await refreshOttStream(role, contentId);
        const requested = fresh.ok || refresh ? fresh : await requestTvOttStream(role, contentId);
        const payload = requested.ok ? requested.data : null;
        const picked = pickDesktopCastUrls(payload || {});
        if (!picked?.url) throw new Error("Cast media unavailable");
        setTitle(payload?.title || "Casting");
        return picked.url;
      },
      (state) => {
        relay.send(state);
      },
    );
    const off = relay.onMessage((message) => {
      if (typeof message.type === "string" && message.type !== "DEVICES" && message.type !== "FORWARDED") {
        void receiver.run(message as never);
      }
    });
    return () => {
      off();
      receiver.dispose();
      relay.send({ type: "DISCONNECT", deviceId: tvDeviceId() });
      relay.close();
    };
  }, [role]);

  return (
    <div className={title ? "fixed inset-0 z-[80] bg-black" : "hidden"}>
      <video ref={videoRef} className="h-full w-full bg-black" playsInline />
    </div>
  );
}
