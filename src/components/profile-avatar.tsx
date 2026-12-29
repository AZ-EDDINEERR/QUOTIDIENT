export function ProfileAvatar({ url, name, className = "" }: { url: string | null; name: string; className?: string }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "Q";
  return <span className={`profile-avatar ${className}`}>
    {url
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={url} alt={`Photo de ${name}`} />
      : initials}
  </span>;
}
