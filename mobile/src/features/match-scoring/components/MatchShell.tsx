import React from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { GlowBackground, IconButton } from '../../../components/ui';
import { colors, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';

/** Full-height frame for a match screen: back button, title and an optional action, then the content. */
export const MatchShell: React.FC<{ onBack: () => void; title?: string; subtitle?: string; right?: React.ReactNode; children: React.ReactNode }> = ({ onBack, title, subtitle, right, children }) => {
  useTheme();
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <GlowBackground height={360} />
      <View style={styles.bar}>
        <IconButton icon={ArrowLeft} label="Go back" onPress={onBack} bg={colors.surfaceHigh} />
        <View style={{ flex: 1 }}>
          {title ? <Text style={type.h3} numberOfLines={1}>{title}</Text> : null}
          {subtitle ? <Text style={type.small} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </SafeAreaView>
  );
};

const styles = createStyles(() => ({
  screen: { flex: 1, backgroundColor: colors.bg },
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.md },
}));
