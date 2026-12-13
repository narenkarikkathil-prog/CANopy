import React from 'react';

interface CanopyLogoProps {
  size?: number;
  className?: string;
}

export const CanopyLogo: React.FC<CanopyLogoProps> = ({ size = 88, className }) => {
  return (
    <div
      className={className}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        backgroundColor: '#2A2420',
        boxShadow: '0 6px 14px rgba(0, 0, 0, 0.18)',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M7 21 C7 13, 13 8, 25 8 C25 16, 20 21, 12 21 Z"
          fill="#BC9A70"
        />
        <circle cx="16" cy="18" r="3" fill="#FFFFFF" />
        <line
          x1="16"
          y1="18"
          x2="21.5"
          y2="12.5"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};
