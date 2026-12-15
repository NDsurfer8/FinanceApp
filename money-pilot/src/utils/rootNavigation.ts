// The app's navigator, reachable from outside any one screen: for a toast
// whose button is tapped after the screen that showed it has closed.
import { createNavigationContainerRef } from "@react-navigation/native";

export const rootNavigation = createNavigationContainerRef<any>();

/** Opens a screen of the main stack, if the app is ready for it. */
export const openScreen = (name: string, params?: object) => {
  if (rootNavigation.isReady()) rootNavigation.navigate(name, params);
};
