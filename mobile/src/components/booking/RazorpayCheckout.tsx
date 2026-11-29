import React, { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { X } from 'lucide-react-native';
import { IconButton } from '../ui';
import { colors, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';

export type RazorpaySuccess = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type Props = {
  visible: boolean;
  options: Record<string, unknown> | null;
  onSuccess: (response: RazorpaySuccess) => void;
  onDismiss: () => void;
  onFailure: (description: string) => void;
};

/**
 * Runs Razorpay's standard web checkout inside a WebView. The native
 * react-native-razorpay SDK is not bundled in Expo Go, while checkout.js
 * works everywhere and keeps the same order/verify flow as the website.
 */
export const RazorpayCheckout: React.FC<Props> = ({ visible, options, onSuccess, onDismiss, onFailure }) => {
  useTheme();
  const settled = useRef(false);

  const html = useMemo(() => {
    if (!options) return '';
    // Escape "<" so option values can never close the script tag.
    const json = JSON.stringify(options).replace(/</g, '\\u003c');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>body{margin:0;font-family:-apple-system,Roboto,sans-serif;background:#06140E;display:flex;align-items:center;justify-content:center;height:100vh;color:#C3D1C8}</style>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script></head>
<body><p id="s">Opening secure payment…</p><script>
(function(){
  function send(m){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  if(!window.Razorpay){ send({type:'error',description:'Could not load the payment gateway. Please check your internet connection.'}); return; }
  var o = ${json};
  o.handler = function(r){ send({type:'success',response:r}); };
  o.modal = { ondismiss: function(){ send({type:'dismiss'}); }, confirm_close: true };
  var rz = new window.Razorpay(o);
  rz.on('payment.failed', function(r){ send({type:'failed',description:(r && r.error && r.error.description) || 'Payment failed. Please try again.'}); });
  rz.open();
  document.getElementById('s').textContent = 'Complete the payment in the Razorpay window.';
})();
</script></body></html>`;
  }, [options]);

  useEffect(() => { if (options) settled.current = false; }, [options]);

  const settle = (fn: () => void) => {
    if (settled.current) return;
    settled.current = true;
    fn();
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    let message: any;
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }
    if (message.type === 'success') settle(() => onSuccess(message.response));
    else if (message.type === 'dismiss') settle(onDismiss);
    else if (message.type === 'failed' || message.type === 'error') settle(() => onFailure(message.description));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => settle(onDismiss)}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
        <View style={styles.header}>
          <Text style={[type.h3, { flex: 1 }]}>Secure payment</Text>
          <IconButton icon={X} label="Cancel payment" onPress={() => settle(onDismiss)} size={36} />
        </View>
        {html ? (
          <WebView
            originWhitelist={['*']}
            source={{ html, baseUrl: 'https://checkout.razorpay.com' }}
            onMessage={handleMessage}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            startInLoadingState
            renderLoading={() => <ActivityIndicator style={StyleSheet.absoluteFill} color={colors.accent} />}
            onShouldStartLoadWithRequest={(request) => {
              // Hand UPI / app intents to the OS so payment apps can open.
              if (/^(https?|about|data|blob):/i.test(request.url)) return true;
              Linking.openURL(request.url).catch(() => undefined);
              return false;
            }}
          />
        ) : null}
      </SafeAreaView>
    </Modal>
  );
};

const styles = createStyles(() => ({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
}));
