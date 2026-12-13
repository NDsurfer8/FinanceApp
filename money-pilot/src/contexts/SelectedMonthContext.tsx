import React, { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";
import { useToday } from "../hooks/useToday";

interface SelectedMonthContextType {
  selectedMonth: Date;
  setSelectedMonth: (month: Date) => void;
}

const SelectedMonthContext = createContext<
  SelectedMonthContextType | undefined
>(undefined);

export const useSelectedMonth = () => {
  const context = useContext(SelectedMonthContext);
  if (!context) {
    throw new Error(
      "useSelectedMonth must be used within a SelectedMonthProvider"
    );
  }
  return context;
};

const monthNumber = (date: Date) => date.getFullYear() * 12 + date.getMonth();

interface SelectedMonthProviderProps {
  children: ReactNode;
}

export const SelectedMonthProvider: React.FC<SelectedMonthProviderProps> = ({
  children,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(new Date());

  // When the month turns while the app is open (or in the background), the
  // month on screen follows if it was the current one, so the 1st shows the
  // new month and an entry made then is dated in it. A month picked on
  // purpose (another one) is left where it is.
  const today = useToday();
  const current = useRef(monthNumber(new Date()));
  useEffect(() => {
    const now = monthNumber(new Date());
    if (now === current.current) return;
    const was = current.current;
    current.current = now;
    setSelectedMonth((shown) =>
      monthNumber(shown) === was ? new Date() : shown
    );
  }, [today]);

  return (
    <SelectedMonthContext.Provider value={{ selectedMonth, setSelectedMonth }}>
      {children}
    </SelectedMonthContext.Provider>
  );
};
