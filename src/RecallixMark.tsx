import React from 'react';
import Svg, { Path } from 'react-native-svg';

export const brandBackground = '#173C31';

export function RecallixMark({ size = 27 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="24 21 62 66" accessible={false}>
      <Path
        d="M46 31H66C74 31 79 36 79 44V60"
        stroke="#83B79D"
        strokeWidth={5}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M34 77V43H50C59 43 64 47 64 54C64 61 59 65 50 65H34M49 65L64 77"
        stroke="#F4F1DF"
        strokeWidth={7}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
