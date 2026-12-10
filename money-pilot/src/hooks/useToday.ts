import { useEffect, useState } from "react";
import { AppState } from "react-native";

const keyOf = (date: Date) =>
  `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/**
 * A value that changes when the calendar day does. Anything worked out from
 * "today" lists it as a dependency, so an app left open overnight (or brought
 * back from the background the next day) shows the new day's numbers.
 */
export const useToday = (): string => {
  const [today, setToday] = useState(() => keyOf(new Date()));

  useEffect(() => {
    const check = () => setToday(keyOf(new Date()));
    const timer = setInterval(check, 60 * 1000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);

  return today;
};
