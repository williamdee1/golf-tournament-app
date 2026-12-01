import React from 'react';
import { View, TouchableOpacity, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import Text from './Text';
import { colors, fonts, radius, stripes } from '../theme';

type IconName = React.ComponentProps<typeof Feather>['name'];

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
        <Text style={styles.headerTitle}>{title}</Text>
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
        <TouchableOpacity onPress={onAction} style={styles.sectionAction} activeOpacity={0.7}>
          <Text style={styles.sectionActionText}>{action}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function Button({ label, onPress, variant = 'primary', disabled, style, icon }: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'quiet' | 'danger';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: IconName;
}) {
  const textColor = variant === 'primary' ? colors.cream : variant === 'danger' ? colors.danger : colors.green;
  return (
    <TouchableOpacity
      style={[styles.button, styles[`button_${variant}`], disabled && styles.buttonDisabled, style]}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
    >
      {!!icon && <Feather name={icon} size={17} color={textColor} />}
      <Text style={[styles.buttonText, { color: textColor }]}>{label}</Text>
    </TouchableOpacity>
  );
}

export const Icon = Feather;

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
  buttonDisabled: {
    opacity: 0.4,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
  },
});
