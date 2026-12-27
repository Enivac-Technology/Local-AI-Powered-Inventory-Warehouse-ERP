"use client";

import React from "react";

interface Props {
  size?: number;
  className?: string;
}

export function EnivacLogoMark({ size = 40, className = "" }: Props) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      className={`shrink-0 ${className}`}
      aria-label="Enivac ERP Logo"
    >
      <defs>
        <linearGradient id="enivacMarkBg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4f46e5" />
          <stop offset="52%" stopColor="#7c3aed" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
        <linearGradient id="enivacCubeTop" x1="16" y1="14" x2="48" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#cffafe" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#enivacMarkBg)" />
      <rect x="1.5" y="1.5" width="61" height="61" rx="14.5" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.5" />
      <path d="M32 13L50 23.2L32 33.4L14 23.2L32 13Z" fill="url(#enivacCubeTop)" />
      <path d="M14 23.2L32 33.4V51.5L14 41.3V23.2Z" fill="#ffffff" fillOpacity="0.24" />
      <path d="M50 23.2L32 33.4V51.5L50 41.3V23.2Z" fill="#ffffff" fillOpacity="0.46" />
      <path
        d="M32 13L50 23.2V41.3L32 51.5L14 41.3V23.2L32 13Z"
        stroke="#ffffff"
        strokeOpacity="0.92"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M32 33.4V51.5" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="32" cy="23.2" r="3.2" fill="#4f46e5" />
      <circle cx="32" cy="23.2" r="1.5" fill="#22d3ee" />
    </svg>
  );
}
