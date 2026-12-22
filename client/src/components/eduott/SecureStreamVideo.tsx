import { forwardRef, type ComponentProps, type SyntheticEvent } from "react";
import { cn } from "@/lib/utils";
import { noteModuleUsageActivity, noteModuleUsagePlayback } from "@/hooks/use-module-usage-tracker";

type SecureStreamVideoProps = ComponentProps<"video"> & {
  wrapperClassName?: string;
};

/** HTML5 player without browser download / PiP menu items (streaming only). */
export const SecureStreamVideo = forwardRef<HTMLVideoElement, SecureStreamVideoProps>(
  function SecureStreamVideo(
    {
      className,
      wrapperClassName,
      onContextMenu,
      onPlay,
      onPause,
      onEnded,
      onTimeUpdate,
      ...props
    },
    ref,
  ) {
    return (
      <div
        className={cn("relative", wrapperClassName)}
        onContextMenu={(e) => {
          e.preventDefault();

        }}
      >
        <video
          ref={ref}
        onContextMenu={onContextMenu}
          {...props}
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          controls={props.controls ?? true}
          className={cn(
            "mx-auto block w-full max-w-full bg-black object-contain",
            className,
          )}
          onPlay={(event: SyntheticEvent<HTMLVideoElement>) => {
            noteModuleUsagePlayback(true);
            onPlay?.(event);
          }}
          onPause={(event: SyntheticEvent<HTMLVideoElement>) => {
            noteModuleUsagePlayback(false);
            onPause?.(event);
          }}
          onEnded={(event: SyntheticEvent<HTMLVideoElement>) => {
            noteModuleUsagePlayback(false);
            onEnded?.(event);
          }}
          onTimeUpdate={(event: SyntheticEvent<HTMLVideoElement>) => {
            noteModuleUsageActivity();
            onTimeUpdate?.(event);
          }}
        />
      </div>
    );
  },
);
