import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

/**
 * Whether this phone can draw Apple's Liquid Glass: iOS 26 or later, in a
 * build that includes the glass module. Everywhere else the Glass theme is
 * not offered, because see-through cards without real blur do not read as
 * glass.
 */
const native =
  Platform.OS === "ios"
    ? requireOptionalNativeModule<{
        isLiquidGlassAvailable?: boolean;
        isGlassEffectAPIAvailable?: boolean;
      }>("ExpoGlassEffect")
    : null;

export const GLASS_AVAILABLE =
  !!native?.isLiquidGlassAvailable && !!native?.isGlassEffectAPIAvailable;
