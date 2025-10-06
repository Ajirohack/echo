import React from 'react';

type IconProps = { size?: number; className?: string; title?: string };

const stroke = 'currentColor';
const fill = 'none';
const sw = 1.75;

export const IconSpeak: React.FC<IconProps> = ({ size = 18, className = '', title }) => {
  const svgProps = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    className,
    ...(title ? {} : { 'aria-hidden': true }),
  };

  return (
    <svg {...svgProps}>
      {title ? <title>{title}</title> : null}
      <path d="M4 10v4a2 2 0 0 0 2 2h3" stroke={stroke} strokeWidth={sw} fill={fill} />
      <rect x="9" y="4" width="6" height="16" rx="3" stroke={stroke} strokeWidth={sw} fill={fill} />
      <path d="M19 8c1.8 2 1.8 6 0 8" stroke={stroke} strokeWidth={sw} fill={fill} />
    </svg>
  );
};

export const IconStream: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M4 12h6" stroke={stroke} strokeWidth={sw} />
    <path d="M10 12c3-6 7-6 10 0" stroke={stroke} strokeWidth={sw} fill={fill} />
    <circle cx="4" cy="12" r="2" stroke={stroke} strokeWidth={sw} fill={fill} />
    <circle cx="20" cy="12" r="2" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconSettings: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <circle cx="12" cy="12" r="3" stroke={stroke} strokeWidth={sw} fill={fill} />
    <path d="M4 12h3M17 12h3M12 4v3M12 17v3" stroke={stroke} strokeWidth={sw} />
    <path d="M7 7l2 2M15 15l2 2M7 17l2-2M15 9l2-2" stroke={stroke} strokeWidth={sw} />
  </svg>
);

export const IconMetrics: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M4 20V4" stroke={stroke} strokeWidth={sw} />
    <rect x="6" y="12" width="3" height="6" stroke={stroke} strokeWidth={sw} fill={fill} />
    <rect x="11" y="9" width="3" height="9" stroke={stroke} strokeWidth={sw} fill={fill} />
    <rect x="16" y="6" width="3" height="12" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconAbout: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <circle cx="12" cy="12" r="9" stroke={stroke} strokeWidth={sw} fill={fill} />
    <path d="M12 8v.01" stroke={stroke} strokeWidth={sw} />
    <path d="M10 11h2v5h2" stroke={stroke} strokeWidth={sw} />
  </svg>
);

export const IconBack: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M7 12l5-5v10z" stroke={stroke} strokeWidth={sw} fill={fill} />
    <path d="M17 12H7" stroke={stroke} strokeWidth={sw} />
  </svg>
);

export const IconPause: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M9 6h2v12H9zM13 6h2v12h-2z" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconPlay: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M8 6l10 6-10 6V6z" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconStop: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <rect x="7" y="7" width="10" height="10" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconReset: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M12 5a7 7 0 1 1-7 7H3l3-3 3 3H7" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconVolume: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M5 10H3v4h2l5 4V6l-5 4z" stroke={stroke} strokeWidth={sw} fill={fill} />
    <path d="M16 9c1.5 1.5 1.5 4.5 0 6" stroke={stroke} strokeWidth={sw} />
  </svg>
);

export const IconRealtime: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M3 12h5l3-5 3 10 3-5h4" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconInfo: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <circle cx="12" cy="12" r="9" stroke={stroke} strokeWidth={sw} fill={fill} />
    <path d="M12 8v.01M10 11h2v5h2" stroke={stroke} strokeWidth={sw} />
  </svg>
);

export const IconChevronDown: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M6 9l6 6 6-6" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export const IconChevronRight: React.FC<IconProps> = ({ size = 18, className = '', title }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    {...(!title && { 'aria-hidden': true })}
  >
    {title ? <title>{title}</title> : null}
    <path d="M9 6l6 6-6 6" stroke={stroke} strokeWidth={sw} fill={fill} />
  </svg>
);

export default {
  IconSpeak,
  IconStream,
  IconSettings,
  IconMetrics,
  IconAbout,
  IconBack,
  IconPause,
  IconPlay,
  IconStop,
  IconReset,
  IconVolume,
  IconRealtime,
  IconInfo,
  IconChevronDown,
  IconChevronRight,
};