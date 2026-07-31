import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import {
  Platform,
  findNodeHandle,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { TV, tvScale } from '@/src/theme/tv';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { TvFocusablePressable } from './TvFocusablePressable';

type Props = TextInputProps & {
  label?: string;
  containerStyle?: ViewStyle;
  /** Next focus target native id for D-pad down navigation. */
  nextFocusDown?: number;
  nextFocusUp?: number;
  nextFocusLeft?: number;
  nextFocusRight?: number;
  hasTVPreferredFocus?: boolean;
};

export type TvFocusTextInputHandle = {
  focus: () => void;
  blur: () => void;
  getNativeHandle: () => number | null;
};

/** Focusable text field for TV login — follows app appearance (dark default). */
export const TvFocusTextInput = forwardRef<TvFocusTextInputHandle, Props>(function TvFocusTextInput(
  {
    label,
    containerStyle,
    style,
    onFocus,
    onBlur,
    nextFocusDown,
    nextFocusUp,
    nextFocusLeft,
    nextFocusRight,
    hasTVPreferredFocus,
    ...props
  },
  ref,
) {
  const { colors: c } = useAppAppearance();
  const inputRef = useRef<TextInput>(null);
  const wrapperRef = useRef<View>(null);
  const [focused, setFocused] = useState(false);

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    blur: () => inputRef.current?.blur(),
    getNativeHandle: () => findNodeHandle(wrapperRef.current),
  }));

  const activateEditor = useCallback(() => {
    inputRef.current?.blur();
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  return (
    <View style={containerStyle}>
      {label ? <Text style={[styles.label, { color: c.textMuted }]}>{label}</Text> : null}
      <TvFocusablePressable
        ref={wrapperRef}
        focusable
        hasTVPreferredFocus={hasTVPreferredFocus}
        nextFocusDown={nextFocusDown}
        nextFocusUp={nextFocusUp}
        nextFocusLeft={nextFocusLeft}
        nextFocusRight={nextFocusRight}
        showFocusRing={false}
        onPress={activateEditor}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          if (!inputRef.current?.isFocused()) setFocused(false);
        }}
        style={[styles.inputWrap, focused && styles.inputWrapFocused]}
      >
        <TextInput
          ref={inputRef}
          {...props}
          showSoftInputOnFocus
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            styles.input,
            Platform.isTV && styles.inputTv,
            {
              backgroundColor: c.inputBg,
              borderColor: c.inputBorder,
              color: c.text,
            },
            style,
          ]}
          placeholderTextColor={c.textMuted}
        />
      </TvFocusablePressable>
    </View>
  );
});

const styles = StyleSheet.create({
  label: {
    fontSize: tvScale(14),
    fontWeight: '600',
    marginBottom: 8,
    marginTop: 12,
    padding: 0,
  },
  inputWrap: {
    borderRadius: 14,
    borderWidth: TV.focusBorderWidth,
    borderColor: 'transparent',
  },
  inputWrapFocused: {
    borderColor: TV.focusColor,
    shadowColor: TV.focusColor,
    shadowOpacity: 0.55,
    shadowRadius: TV.focusShadowRadius,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    fontSize: 16,
    fontWeight: '500',
    minHeight: 48,
  },
  inputTv: {
    borderWidth: 2,
    fontSize: tvScale(18),
    minHeight: TV.inputMinHeight,
    paddingVertical: 16,
  },
});
