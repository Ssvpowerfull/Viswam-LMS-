import { forwardRef, useCallback, useImperativeHandle, useRef } from 'react';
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
import { TvFocusablePressable } from './TvFocusablePressable';
import { TV, tvScale } from '@/src/theme/tv';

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

/** Focusable text field for TV login — visible glow ring and 10-foot sizing. */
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
  const inputRef = useRef<TextInput>(null);
  const wrapperRef = useRef<View>(null);
  const focusedRef = useRef(false);

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    blur: () => inputRef.current?.blur(),
    getNativeHandle: () => findNodeHandle(wrapperRef.current),
  }));

  const handlePress = useCallback(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <View style={containerStyle}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TvFocusablePressable
        ref={wrapperRef}
        focusable
        hasTVPreferredFocus={hasTVPreferredFocus}
        nextFocusDown={nextFocusDown}
        nextFocusUp={nextFocusUp}
        nextFocusLeft={nextFocusLeft}
        nextFocusRight={nextFocusRight}
        onPress={handlePress}
        onFocus={(event) => {
          focusedRef.current = true;
          inputRef.current?.focus();
          onFocus?.(event);
        }}
        onBlur={(event) => {
          focusedRef.current = false;
          onBlur?.(event);
        }}
        style={styles.inputWrap}
      >
        <TextInput
          ref={inputRef}
          {...props}
          style={[styles.input, Platform.isTV && styles.inputTv, style]}
          placeholderTextColor="rgba(255,255,255,0.35)"
        />
      </TvFocusablePressable>
    </View>
  );
});

const styles = StyleSheet.create({
  label: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: tvScale(14),
    fontWeight: '600',
    marginBottom: 8,
    marginTop: 12,
    padding: 0,
  },
  inputWrap: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  input: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 14 : 12,
    color: '#fff',
    fontSize: 16,
    minHeight: 48,
  },
  inputTv: {
    fontSize: tvScale(18),
    minHeight: TV.inputMinHeight,
    paddingVertical: 16,
  },
});
