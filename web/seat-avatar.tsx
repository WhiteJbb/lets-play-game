import { useState } from "react";
import { UserRound } from "lucide-react";
import "./seat-avatar.css";

// The only shared image identifiers consumed are immutable, same-origin
// capabilities issued by this server; a text field is never an image source.
export function avatarPath(value: unknown): string | undefined {
  return typeof value === "string" &&
    /^\/api\/avatars\/[A-Za-z0-9_-]{32}$/.test(value)
    ? value
    : undefined;
}

export function SeatAvatar({
  avatar,
  preview,
  className = "",
  label,
  playSeat,
}: {
  avatar?: string | null;
  preview?: string;
  className?: string;
  label?: string;
  playSeat?: number;
}) {
  const source = preview?.startsWith("blob:") ? preview : avatarPath(avatar);
  const [failed, setFailed] = useState<string>();
  const picture = !!source && failed !== source;
  return (
    <span
      className={"seatAvatar " + className}
      data-play-seat-avatar={playSeat !== undefined || undefined}
      data-seat-token={playSeat}
      data-avatar-kind={picture ? "photo" : "person"}
      aria-hidden={label ? undefined : true}
      role={label ? "img" : undefined}
      aria-label={label}
    >
      {picture ? (
        <img
          alt=""
          className="seatAvatarPhoto"
          src={source}
          referrerPolicy="no-referrer"
          draggable={false}
          decoding="async"
          onError={() => setFailed(source)}
        />
      ) : (
        <UserRound
          aria-hidden="true"
          className="seatAvatarPerson"
          strokeWidth={1.75}
        />
      )}
    </span>
  );
}
