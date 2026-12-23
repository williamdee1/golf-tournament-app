import React from 'react';
import { View, TouchableOpacity, StyleSheet, StyleProp, ViewStyle, Modal, ScrollView, TextInput, TextInputProps } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Text from './Text';
import { colors, fonts, radius, stripes } from '../theme';

type IconName = React.ComponentProps<typeof Feather>['name'];

export const Icon = Feather;

// Round 44px button for the green headers, optionally with a label (then it's a pill)
export function HeaderButton({ icon, label, onPress, accessibilityLabel }: {
  icon: IconName;
  label?: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <TouchableOpacity
      style={[styles.headerButton, !!label && styles.headerButtonWithLabel]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      activeOpacity={0.75}
    >
      <Feather name={icon} size={label ? 17 : 20} color={colors.cream} />
      {!!label && <Text style={styles.headerButtonLabel}>{label}</Text>}
    </TouchableOpacity>
  );
}

// The striped green header used at the top of most screens
export function ClubHeader({ onBack, eyebrow, title, meta, right, children, overlap = 0 }: {
  onBack?: () => void;
  eyebrow?: string;
  title: string;
  meta?: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
  // Extra space at the bottom for a card that overlaps the header
  overlap?: number;
}) {
  return (
    <View style={[styles.header, stripes, { paddingBottom: 26 + overlap }]}>
      <View style={styles.headerTopRow}>
        {onBack ? <HeaderButton icon="chevron-left" onPress={onBack} accessibilityLabel="Back" /> : <View />}
        {right}
      </View>
      <View style={styles.headerBody}>
        {!!eyebrow && <Text style={styles.headerEyebrow}>{eyebrow}</Text>}
        <Text style={styles.headerTitle} accessibilityRole="header">{title}</Text>
        <View style={styles.headerRule} />
        {!!meta && <Text style={styles.headerMeta}>{meta}</Text>}
        {children}
      </View>
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {!!action && (
        <TouchableOpacity onPress={onAction} style={styles.sectionAction} accessibilityRole="button" activeOpacity={0.7}>
          <Text style={styles.sectionActionText}>{action}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// `cancel` is the quieter outline used for Cancel in pop-ups
export function Button({ label, onPress, variant = 'primary', disabled, style, icon }: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger' | 'cancel';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
}) {
  const textColor = { primary: colors.cream, secondary: colors.green, quiet: colors.green, danger: colors.danger, cancel: colors.muted }[variant];
  return (
    <TouchableOpacity
      style={[styles.button, styles[`button_${variant}`], disabled && styles.disabled, style]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      activeOpacity={0.8}
    >
      {!!icon && <Feather name={icon} size={17} color={textColor} />}
      <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// Text that does something, e.g. "Rename"
export function LinkButton({ label, onPress, danger, disabled, style }: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity onPress={onPress} disabled={disabled} style={[styles.link, disabled && styles.disabled, style]} accessibilityRole="button" activeOpacity={0.7}>
      <Text style={[styles.linkText, danger && { color: colors.danger }]}>{label}</Text>
    </TouchableOpacity>
  );
}

type OptionsProps<T> = {
  options: { key: T; label: string }[];
  value: T | null;
  onChange: (key: T) => void;
  style?: StyleProp<ViewStyle>;
};

// Switches between a few views of the same thing. `hug` keeps it as narrow as its labels.
export function Segment<T extends string | number>({ options, value, onChange, style, hug }: OptionsProps<T> & { hug?: boolean }) {
  return (
    <View style={[styles.segment, style]}>
      {options.map(option => {
        const selected = option.key === value;
        return (
          <TouchableOpacity
            key={option.key}
            style={[styles.segmentItem, hug && styles.segmentItemHug, selected && styles.segmentItemActive]}
            onPress={() => onChange(option.key)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            activeOpacity={0.8}
          >
            <Text style={[styles.segmentText, selected && styles.selectedText]} numberOfLines={1}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// A choice between a few settings, as separate pills
export function Choices<T extends string | number>({ options, value, onChange, style }: OptionsProps<T>) {
  return (
    <View style={[styles.choices, style]}>
      {options.map(option => {
        const selected = option.key === value;
        return (
          <TouchableOpacity
            key={option.key}
            style={[styles.choice, selected && styles.choiceSelected]}
            onPress={() => onChange(option.key)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            activeOpacity={0.7}
          >
            <Text style={[styles.choiceText, selected && styles.selectedText]} numberOfLines={1}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// A row with a tick box
export function CheckRow({ label, checked, onPress, disabled }: { label: string; checked: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <TouchableOpacity
      style={[styles.checkRow, checked && styles.checkRowSelected]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      activeOpacity={0.7}
    >
      <View style={[styles.checkBox, checked && styles.checkBoxSelected]}>
        {checked && <Feather name="check" size={14} color={colors.cream} />}
      </View>
      <Text style={styles.checkLabel}>{label}</Text>
    </TouchableOpacity>
  );
}

export const FieldLabel = ({ children }: { children: string }) => <Text style={styles.fieldLabel}>{children}</Text>;

export const Field = (props: TextInputProps) => (
  <TextInput placeholderTextColor={colors.placeholder} {...props} style={[styles.field, props.style]} />
);

export const ErrorText = ({ children }: { children?: string }) => (children ? <Text style={styles.errorText}>{children}</Text> : null);

// Something went wrong, with a way to try again
export function ErrorBox({ message, onRetry, retryLabel = 'Try again' }: { message: string; onRetry?: () => void; retryLabel?: string }) {
  return (
    <View style={styles.errorBox}>
      <Text style={styles.errorBoxText}>{message}</Text>
      {!!onRetry && <Button label={retryLabel} onPress={onRetry} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

// A pop-up, or a `sheet` that slides up from the bottom. The buttons stay in view while tall contents scroll.
// `centered` centres the title, with `top` (e.g. a picture) above it.
export function Dialog({ visible, onClose, title, subtitle, children, actions, sheet, centered = sheet, top }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  sheet?: boolean;
  centered?: boolean;
  top?: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.dialogOverlay, sheet && styles.sheetOverlay]}>
        <View style={[styles.dialog, sheet && styles.sheet]}>
          <ScrollView contentContainerStyle={styles.dialogBody} keyboardShouldPersistTaps="handled">
            {top}
            <Text style={[styles.dialogTitle, centered && { textAlign: 'center' }]} accessibilityRole="header">{title}</Text>
            {!!subtitle && <Text style={[styles.dialogSubtitle, centered && { textAlign: 'center' }]}>{subtitle}</Text>}
            {children}
          </ScrollView>
          {!!actions && <View style={styles.dialogActions}>{actions}</View>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.green,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerBody: {
    paddingHorizontal: 4,
    paddingTop: 18,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.creamBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  headerButtonWithLabel: {
    width: 'auto' as any,
    paddingHorizontal: 16,
    gap: 8,
  },
  headerButtonLabel: {
    color: colors.cream,
    fontSize: 14,
    fontWeight: '500',
  },
  headerEyebrow: {
    color: colors.brassLight,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  headerTitle: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 46,
    fontWeight: '600',
    lineHeight: 50,
  },
  headerRule: {
    width: 44,
    height: 1,
    backgroundColor: colors.brassLight,
    marginTop: 12,
    marginBottom: 10,
  },
  headerMeta: {
    color: colors.creamMuted,
    fontSize: 13,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 6,
    marginBottom: 8,
    minHeight: 36,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  sectionAction: {
    minHeight: 36,
    justifyContent: 'center',
    paddingLeft: 12,
  },
  sectionActionText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.brass,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
  },
  button: {
    minHeight: 48,
    borderRadius: radius.pill,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  button_primary: {
    backgroundColor: colors.green,
  },
  button_secondary: {
    borderWidth: 1,
    borderColor: colors.green,
    backgroundColor: 'transparent',
  },
  button_quiet: {
    backgroundColor: colors.greenSoft,
  },
  button_danger: {
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: 'transparent',
  },
  button_cancel: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: 'transparent',
  },
  disabled: {
    opacity: 0.4,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSunk,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemHug: {
    flex: 0,
    flexBasis: 'auto',
    minHeight: 36,
    paddingHorizontal: 14,
  },
  segmentItemActive: {
    backgroundColor: colors.green,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  selectedText: {
    color: colors.cream,
  },
  choices: {
    flexDirection: 'row',
    gap: 8,
  },
  choice: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  choiceSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  choiceText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.hairline,
    marginBottom: 6,
  },
  checkRowSelected: {
    borderColor: colors.green,
    backgroundColor: colors.greenSoft,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  checkLabel: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  fieldLabel: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.muted,
    marginTop: 18,
    marginBottom: 8,
  },
  field: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    minHeight: 48,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.ground,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 10,
  },
  errorBox: {
    marginTop: 18,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    gap: 12,
  },
  errorBoxText: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    width: '90%',
    maxWidth: 420,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  sheetOverlay: {
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    maxWidth: 720,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  dialogBody: {
    padding: 24,
    paddingBottom: 4,
  },
  dialogTitle: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '600',
    color: colors.ink,
  },
  dialogSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 6,
  },
  dialogActions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 24,
  },
});
