import React, { useEffect, useRef } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Camera, X } from 'lucide-react-native';
import { Button, IconButton } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

/**
 * The owner's gate scanner: the camera reads the QR on a player's entry pass and hands back what
 * it held ("turfarena:entry:145204"); the server checks it in. Asks for the camera once.
 */
export const PassScanner: React.FC<{ visible: boolean; onClose: () => void; onScanned: (value: string) => void }> = ({ visible, onClose, onScanned }) => {
  useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  // One scan per opening: the camera reports the same code many times a second.
  const handled = useRef(false);
  useEffect(() => { if (visible) handled.current = false; }, [visible]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={styles.page}>
        <View style={styles.header}>
          <Text style={[type.h2, { color: '#F4F7F2', flex: 1 }]}>Scan entry pass</Text>
          <IconButton icon={X} label="Close scanner" onPress={onClose} />
        </View>
        {!permission ? null : !permission.granted ? (
          <View style={styles.ask}>
            <Camera size={36} color="#C6FF3D" />
            <Text style={styles.askText}>
              {permission.canAskAgain
                ? 'Allow the camera to scan players\' passes at the gate.'
                : 'Camera access is off for TurfArena. Turn it on in your phone\'s settings, or type the code instead.'}
            </Text>
            {permission.canAskAgain ? <Button title="Allow camera" onPress={() => void requestPermission()} /> : null}
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }) => {
                if (handled.current || !data) return;
                handled.current = true;
                onScanned(data);
              }}
            />
            <View pointerEvents="none" style={styles.frame} />
            <Text style={styles.hint}>Point at the QR on the player&apos;s pass</Text>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

// Always dark: a camera view reads best on black, whatever the app's theme.
const styles = createStyles(() => ({
  page: { flex: 1, backgroundColor: '#06140E' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.md },
  ask: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg, padding: space.xl },
  askText: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: '#C3D1C8', textAlign: 'center' },
  cameraWrap: { flex: 1, margin: space.lg, borderRadius: radius.xl, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  frame: { width: 240, height: 240, borderRadius: radius.lg, borderWidth: 3, borderColor: colors.primary },
  hint: { position: 'absolute', bottom: space.xl, fontFamily: fonts.bodySemi, fontSize: 14, color: '#F4F7F2', backgroundColor: 'rgba(6,20,14,0.7)', paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, overflow: 'hidden' },
}));
