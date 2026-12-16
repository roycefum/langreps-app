import Svg, { Path, Polyline } from "react-native-svg";

import { colors } from "@/constants/styles";

// A clock with a counter-clockwise arrow round it (Feather "rotate-ccw" plus
// clock hands): the usual "history" icon, for a list's past quizzes. An icon
// needs no translation, so it reads the same in every language.
export function ClockHistoryIcon({ size = 22, color = colors.tertiary }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Polyline points="1 4 1 10 7 10" />
      <Path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
      <Polyline points="12 7 12 12 15 14" />
    </Svg>
  );
}
