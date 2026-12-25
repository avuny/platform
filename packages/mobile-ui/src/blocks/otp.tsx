import { Label } from '@avuny/mobile-ui/components/label';
import { Text } from '@avuny/mobile-ui/components/text';
import { cn } from '@avuny/mobile-ui/lib/utils';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { activeOtpIndex, applyOtpChange, otpSlots } from './otp-logic';

/**
 * OTP code-entry block (issue #83): the legal host-consumption layer
 * for erp/mobile's sign-up code step, mirroring the books web
 * `OtpField` contract (`packages/ui/src/blocks/form/fields/
 * otp-field.tsx` over `input-otp`; books mobile has no OTP
 * implementation — scaffold only, audited 2026-12-23). Same name and
 * props as web where the platform allows; named divergences:
 *
 * - Controlled `value`/`onChange` instead of react-hook-form
 *   `control`/`name` (mobile-ui has no form-library dependency; the
 *   sign-in block sets the controlled pattern). The host owns the
 *   value, resend/cooldown, locked state and submission.
 * - `onComplete(code)` receives the completed code (web: no args,
 *   form state already updated); a mobile host auto-submitting from
 *   state could read a stale value, so the code is handed over.
 * - Single real input with display-only slots, as books/input-otp:
 *   paste, backspace and one-time-code autofill distribute through
 *   one field instead of per-cell focus juggling. The input is
 *   transparent over the slots; slots carry the visual state.
 * - Slots are `size-11` (web `size-8` is below a mobile touch
 *   target) and always laid out left-to-right: a code is read in
 *   digit order in EN and AR alike (books web leaves physical
 *   corners unhandled in RTL; here the group is pinned `ltr`).
 * - Arabic-Indic digits are normalised to ASCII in `otp-logic`
 *   (books pattern is ASCII-only).
 *
 * `input-otp` stays a named not-mirrored primitive in MIGRATION.md:
 * this block composes the mirror set, no new primitive. Copy arrives
 * via props (required `label`, no English defaults); no i18n, API,
 * auth or navigation knowledge. `length` is required like web — the
 * host passes the contracts `OTP_CODE_LENGTH`, this package does not
 * import auth contracts.
 */
export type OtpFieldProps = {
  /** Already localised. Required, no default. */
  label: string;
  /** Defaults to true — label is accessibility-only, not rendered. */
  labelSrOnly?: boolean;
  value: string;
  onChange: (value: string) => void;
  length: number;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Called with the code when the last slot fills (auto-submit). */
  onComplete?: (code: string) => void;
  /** Already localised. Shown under the slots as the field error. */
  errorMessage?: string | null;
  className?: string;
};

export function OtpField({
  label,
  labelSrOnly = true,
  value,
  onChange,
  length,
  autoFocus = false,
  disabled = false,
  onComplete,
  errorMessage,
  className,
}: OtpFieldProps) {
  const [focused, setFocused] = useState(false);
  const slots = otpSlots(value, length);
  const activeIndex = activeOtpIndex(value, length);
  const invalid = Boolean(errorMessage);

  return (
    <View className={cn('items-center gap-2', disabled && 'opacity-50', className)}>
      {labelSrOnly ? null : <Label>{label}</Label>}
      {/* eslint-disable-next-line no-restricted-syntax -- digit order is always ltr, no class expresses RN direction */}
      <View className="relative" style={{ direction: 'ltr' }}>
        {/* Slots are visual only: the real input carries label and
            value, so assistive tech skips the slot digits on both
            platforms (PR #87 defect 2). */}
        <View
          className="flex-row items-center"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          {slots.map((char, index) => (
            <View
              key={index}
              className={cn(
                'dark:bg-input/30 border-input bg-background size-11 items-center justify-center border-y border-r',
                index === 0 && 'rounded-l-lg border-l',
                index === length - 1 && 'rounded-r-lg',
                focused && !disabled && index === activeIndex && 'border-ring bg-accent/50',
                invalid && 'border-destructive',
              )}>
              <Text className="text-lg">{char}</Text>
            </View>
          ))}
        </View>
        <TextInput
          value={value}
          onChangeText={(raw) => {
            const change = applyOtpChange(value, raw, length);
            onChange(change.value);
            if (change.completed) onComplete?.(change.value);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus={autoFocus}
          editable={!disabled}
          // No maxLength: it would truncate a separator-bearing
          // paste ("123-456") before applyOtpChange strips the
          // separators. The logic cap at `length` digits is the cap
          // (PR #87 defect 1).
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          autoCapitalize="none"
          autoCorrect={false}
          caretHidden
          accessibilityLabel={label}
          accessibilityHint={errorMessage ?? undefined}
          accessibilityState={{ disabled }}
          className="absolute inset-0 opacity-0"
        />
      </View>
      {errorMessage ? (
        <Text
          role="alert"
          accessibilityLiveRegion="assertive"
          className="text-destructive text-sm">
          {errorMessage}
        </Text>
      ) : null}
    </View>
  );
}
