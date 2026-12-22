import React from 'react';
import { View, TouchableOpacity, StyleSheet, StyleProp, ViewStyle, Modal, ScrollView, TextInput, TextInputProps } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Text from './Text';
import { colors, fonts, radius } from '../theme';

type IconName = React.ComponentProps<typeof Feather>['name'];

export const Icon = Feather;

// Button for the green headers: a plain icon, or an outlined button when it has a label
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
      activeOpacity={0.7}
    >
      <Feather name={icon} size={label ? 16 : 22} color={colors.onGreen} />
      {!!label && <Text style={styles.headerButtonLabel}>{label}</Text>}
    </TouchableOpacity>
  );
}

// The green header at the top of a screen. Normally one row; `large` gives the title a line of its own.
export function ClubHeader({ onBack, title, meta, right, children, large }: {
  onBack?: () => void;
  title: string;
  meta?: string;
  right?: React.ReactNode;
  children?: React.ReactNode;
  large?: boolean;
}) {
  const back = onBack ? <HeaderButton icon="chevron-left" onPress={onBack} accessibilityLabel="Back" /> : null;
  if (large) {
    return (
      <View style={styles.header}>
        <View style={styles.headerRow}>
          {back || <View />}
          {right}
        </View>
        <View style={styles.headerLargeBody}>
          <Text style={styles.headerLargeTitle} accessibilityRole="header">{title}</Text>
          {!!meta && <Text style={styles.headerMeta}>{meta}</Text>}
          {children}
        </View>
      </View>
    );
  }
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        {back}
        <View style={styles.headerTitleBlock}>
          <Text style={styles.headerTitle} numberOfLines={2} accessibilityRole="header">{title}</Text>
          {!!meta && <Text style={styles.headerMeta} numberOfLines={1}>{meta}</Text>}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {!!action && (
        <TouchableOpacity onPress={onAction} style={styles.sectionAction} accessibilityRole="button" activeOpacity={0.7}>
          <Text style={styles.linkText}>{action}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function Button({ label, onPress, variant = 'primary', disabled, style, icon }: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
}) {
  const textColor = variant === 'primary' ? colors.onGreen : variant === 'danger' ? colors.danger : colors.green;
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

// Switches between a few views or choices
export function Segment<T extends string | number>({ options, value, onChange, style }: {
  options: { key: T; label: string }[];
  value: T | null;
  onChange: (key: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.segment, style]}>
      {options.map((option, index) => {
        const selected = option.key === value;
        return (
          <TouchableOpacity
            key={option.key}
            style={[styles.segmentItem, index > 0 && styles.segmentDivider, selected && styles.segmentSelected]}
            onPress={() => onChange(option.key)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            activeOpacity={0.8}
          >
            <Text style={[styles.segmentText, selected && styles.segmentTextSelected]} numberOfLines={1}>{option.label}</Text>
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
      style={styles.checkRow}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      activeOpacity={0.7}
    >
      <View style={[styles.checkBox, checked && styles.checkBoxChecked]}>
        {checked && <Feather name="check" size={14} color={colors.onGreen} />}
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
      {!!onRetry && <Button label={retryLabel} variant="secondary" onPress={onRetry} style={{ alignSelf: 'flex-start' }} />}
    </View>
  );
}

// A pop-up. The buttons stay in view while tall contents scroll.
export function Dialog({ visible, onClose, title, subtitle, children, actions, wide }: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.dialogOverlay}>
        <View style={[styles.dialog, wide && { maxWidth: 560 }]}>
          <ScrollView contentContainerStyle={styles.dialogBody} keyboardShouldPersistTaps="handled">
            <Text style={styles.dialogTitle} accessibilityRole="header">{title}</Text>
            {!!subtitle && <Text style={styles.dialogSubtitle}>{subtitle}</Text>}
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
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingRight: 6,
  },
  headerTitleBlock: {
    flex: 1,
    paddingLeft: 2,
  },
  headerTitle: {
    color: colors.onGreen,
    fontSize: 18,
    fontWeight: '600',
    lineHeight: 23,
  },
  headerLargeBody: {
    paddingHorizontal: 8,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerLargeTitle: {
    fontFamily: fonts.title,
    color: colors.onGreen,
    fontSize: 30,
    lineHeight: 38,
  },
  headerMeta: {
    color: colors.onGreenMuted,
    fontSize: 14,
    marginTop: 2,
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
  },
  headerButtonWithLabel: {
    width: 'auto' as any,
    height: 40,
    paddingHorizontal: 14,
    gap: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.onGreenBorder,
  },
  headerButtonLabel: {
    color: colors.onGreen,
    fontSize: 14,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 40,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  sectionAction: {
    minHeight: 40,
    justifyContent: 'center',
    paddingLeft: 12,
  },
  link: {
    minHeight: 44,
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.green,
    textDecorationLine: 'underline',
  },
  button: {
    minHeight: 48,
    borderRadius: radius.control,
    paddingHorizontal: 12,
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
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  button_danger: {
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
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
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  segmentItem: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentDivider: {
    borderLeftWidth: 1,
    borderLeftColor: colors.borderStrong,
  },
  segmentSelected: {
    backgroundColor: colors.green,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  segmentTextSelected: {
    color: colors.onGreen,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxChecked: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  checkLabel: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
    marginTop: 14,
    marginBottom: 6,
  },
  field: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.control,
    minHeight: 48,
    paddingHorizontal: 12,
    fontSize: 16,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 10,
  },
  errorBox: {
    marginTop: 16,
    padding: 14,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.danger,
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
    padding: 16,
  },
  dialog: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    width: '100%',
    maxWidth: 440,
    maxHeight: '92%',
    overflow: 'hidden',
  },
  dialogBody: {
    padding: 20,
  },
  dialogTitle: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 26,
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
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
