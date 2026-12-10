import * as Haptics from "expo-haptics";

/**
 * Tactile confirmations. These replace "Success" popups: the action simply
 * completes and the phone gives a short tick, so the user is never made to
 * dismiss a dialog for something that worked.
 */

export const successFeedback = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
    () => {}
  );
};

export const warningFeedback = () => {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(
    () => {}
  );
};

export const tapFeedback = () => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};
