import { useState } from "react";
import { initials } from "../lib/format";
import "../styles/contact.css";

interface AvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: "sm" | "md" | "lg";
  // Decorative next to a visible name (the default); set alt text otherwise.
  alt?: string;
}

// A round photo, or initials when there's no photo or it fails to load.
export default function Avatar({
  name,
  photoUrl,
  size = "sm",
  alt = "",
}: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null);
  const className = `avatar avatar--${size}`;
  const text = initials(name) || "?";
  if (photoUrl && failed !== photoUrl) {
    return (
      <img
        className={className}
        src={photoUrl}
        alt={alt}
        onError={() => setFailed(photoUrl)}
      />
    );
  }
  return (
    <span
      className={`${className} avatar--initials`}
      aria-hidden={alt ? undefined : true}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
    >
      {text}
    </span>
  );
}
