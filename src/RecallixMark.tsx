import React from 'react';
import Svg, { Path } from 'react-native-svg';

export const brandBackground = '#163F35';

export function RecallixMark({ size = 30 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="20 24 70 68" accessible={false}>
      <Path
        d="M39 31 L70 31 C75.5 31 80 35.5 80 41 L80 52"
        stroke="#88BDA2"
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Path
        d="M68 44 L34 44 C30 44 27 47 27 51 L27 70 C27 74 30 77 34 77 L45 77 M37 55 L50 55 M37 64 L44 64 M75 67 C75 73.075 70.075 78 64 78 C57.925 78 53 73.075 53 67 C53 60.925 57.925 56 64 56 C70.075 56 75 60.925 75 67 Z M72 75 L82 85"
        stroke="#F7F4E8"
        strokeWidth={5.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
