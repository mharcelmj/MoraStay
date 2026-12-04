interface UserAvatarProps {
  name: string;
  avatarUrl?: string | null;
  role?: 'admin' | 'tenant';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px] rounded-lg',
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-10 w-10 text-sm rounded-xl',
  lg: 'h-12 w-12 text-base rounded-xl',
  xl: 'h-20 w-20 text-2xl rounded-2xl',
};

export function UserAvatar({
  name,
  avatarUrl,
  role = 'tenant',
  size = 'md',
  className = '',
}: UserAvatarProps) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const sizeCls = SIZE_CLASSES[size];

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`shrink-0 object-cover ring-2 ring-white/25 ${sizeCls} ${className}`}
      />
    );
  }

  const bgCls =
    role === 'admin'
      ? 'bg-crimson-700 text-white'
      : 'bg-crimson-100 text-crimson-800';

  return (
    <div
      className={`flex shrink-0 items-center justify-center font-display font-extrabold ${bgCls} ${sizeCls} ${className}`}
      aria-label={name}
    >
      {initials || 'CS'}
    </div>
  );
}
