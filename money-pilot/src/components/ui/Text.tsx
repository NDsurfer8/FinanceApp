import React from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleSheet,
  type TextProps,
  type TextInputProps,
  type TextStyle,
} from "react-native";
import { resolveFontFamily } from "../../config/fonts";

/**
 * Drop-in replacements for React Native's Text and TextInput that render in
 * the app typeface. Screens keep using `fontWeight` / `fontSize`; the matching
 * font file is chosen here, so typography stays consistent everywhere.
 */

const withAppFont = (style: TextProps["style"], defaultSize: number) => {
  const flat = (StyleSheet.flatten(style) || {}) as TextStyle;

  // Respect an explicitly chosen font (icon fonts, one-off overrides).
  if (flat.fontFamily && flat.fontFamily !== "System") {
    return style;
  }

  return [
    style,
    {
      fontFamily: resolveFontFamily(
        flat.fontWeight,
        flat.fontSize ?? defaultSize
      ),
      // The weight is baked into the font file; a second synthetic bold on
      // top of it would smear the glyphs on Android.
      fontWeight: "normal" as const,
    },
  ];
};

export const Text = ({ style, ...rest }: TextProps) => (
  <RNText {...rest} style={withAppFont(style, 14)} />
);

export const TextInput = React.forwardRef<
  React.ComponentRef<typeof RNTextInput>,
  TextInputProps
>(({ style, ...rest }, ref) => (
  <RNTextInput ref={ref} {...rest} style={withAppFont(style, 16)} />
));
TextInput.displayName = "TextInput";
