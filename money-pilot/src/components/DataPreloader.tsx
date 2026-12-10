import React from "react";
import { useData } from "../contexts/DataContext";
import { ScreenSkeleton } from "./ui/Skeleton";

interface DataPreloaderProps {
  children: React.ReactNode;
}

/**
 * Shows shimmering placeholders, shaped like the screens, only until the
 * very first batch of data has arrived. After that the screens always render
 * from memory and refresh in the background, so the user never waits again.
 */
export const DataPreloader: React.FC<DataPreloaderProps> = ({ children }) => {
  const { hasLoadedOnce } = useData();

  if (!hasLoadedOnce) {
    return <ScreenSkeleton />;
  }

  return <>{children}</>;
};
