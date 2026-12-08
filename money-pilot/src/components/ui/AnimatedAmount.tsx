import React, { useEffect, useRef, useState } from "react";
import { type TextProps } from "react-native";
import { Text } from "./Text";

interface AnimatedAmountProps extends TextProps {
  value: number;
  format: (value: number) => string;
}

const DURATION_MS = 450;

/** A figure that rolls to its new value instead of jumping. */
export const AnimatedAmount: React.FC<AnimatedAmountProps> = ({
  value,
  format,
  ...rest
}) => {
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (from === value) return;
    const start = Date.now();
    let frame = 0;

    const step = () => {
      const progress = Math.min((Date.now() - start) / DURATION_MS, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress === 1 ? value : from + (value - from) * eased;
      shownRef.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return <Text {...rest}>{format(shown)}</Text>;
};
