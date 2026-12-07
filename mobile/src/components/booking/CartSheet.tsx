import React from 'react';
import { Text, View } from 'react-native';
import { CreditCard, Trash2 } from 'lucide-react-native';
import { Button, IconButton, Sheet } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees } from '../../utils/format';

export interface CartLine {
  key: string;
  /** "7:00 PM – 8:00 PM" */
  time: string;
  /** "Sat, 5 Dec · Court 1 · Full" */
  detail: string;
  amount: number;
  removeLabel: string;
  onRemove: () => void;
}

/** What the player picked, each with a remove button, offers and the price, and Book. Opened from the booking bar. */
export const CartSheet: React.FC<{
  visible: boolean;
  lines: CartLine[];
  /** What the player pays (after any offer). */
  total: number;
  bookTitle: string;
  busy?: boolean;
  onBook: () => void;
  onClose: () => void;
  /** Shown under the times: offers, coupon code and the price breakdown. */
  children?: React.ReactNode;
}> = ({ visible, lines, total, bookTitle, busy, onBook, onClose, children }) => {
  useTheme();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Your booking"
      subtitle={`${lines.length} time${lines.length === 1 ? '' : 's'} · ${rupees(total)}`}
      footer={<Button title={bookTitle} icon={CreditCard} loading={busy} onPress={onBook} />}
    >
      {lines.map((line) => (
        <View key={line.key} style={styles.row}>
          <View style={styles.bar} />
          <View style={{ flex: 1 }}>
            <Text style={type.h3}>{line.time}</Text>
            <Text style={type.small}>{line.detail}</Text>
          </View>
          <Text style={styles.price}>{rupees(line.amount)}</Text>
          <IconButton icon={Trash2} label={line.removeLabel} color={colors.danger} bg={colors.dangerBg} size={34} onPress={line.onRemove} />
        </View>
      ))}
      {children}
    </Sheet>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, paddingLeft: 0, marginBottom: space.sm, overflow: 'hidden' },
  bar: { width: 4, alignSelf: 'stretch', backgroundColor: colors.accent },
  price: { fontFamily: fonts.display, fontSize: 17, color: colors.ink },
}));
