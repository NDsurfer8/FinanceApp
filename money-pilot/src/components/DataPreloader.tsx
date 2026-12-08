import React from "react";
import { useData } from "../contexts/DataContext";
import { ScreenSkeleton } from "./ui/Skeleton";

interface DataPreloaderProps {
  children: React.ReactNode;
}

/**
 * Shows a skeleton of the app only until the very first batch of data has
 * arrived. After that the screens always render from memory and refresh in
 * the background, so the user never waits on a spinner again.
 */
export const DataPreloader: React.FC<DataPreloaderProps> = ({ children }) => {
  const { hasLoadedOnce } = useData();

  if (!hasLoadedOnce) {
    return <ScreenSkeleton />;
  }

  return <>{children}</>;
};
