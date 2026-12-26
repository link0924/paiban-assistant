import { getAvatarColors } from '../data/colors';

interface AvatarProps {
  name: string;
  size?: number;
  className?: string;
}

function getInitial(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  const chars = [...trimmed];
  if (/^[a-zA-Z]/.test(chars[0])) {
    return chars.slice(0, 2).join('').toUpperCase();
  }
  return chars[0].toUpperCase();
}

/** 根据姓名生成的彩色首字头像，颜色稳定、不依赖后端 */
export function Avatar({ name, size = 28, className = '' }: AvatarProps) {
  const { bg, fg } = getAvatarColors(name);
  return (
    <span
      className={`avatar ${className}`}
      style={{
        width: size,
        height: size,
        background: bg,
        color: fg,
        fontSize: Math.max(10, Math.round(size * 0.4)),
      }}
      aria-hidden="true"
    >
      {getInitial(name)}
    </span>
  );
}
