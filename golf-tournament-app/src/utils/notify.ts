import { Alert, Platform } from 'react-native';

// react-native-web's Alert does nothing, so on the web these use the browser's own dialogs

export const showAlert = (title: string, message?: string) => {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
};

export const confirmAction = (message: string, onConfirm: () => void, confirmLabel = 'OK') => {
  if (Platform.OS === 'web') {
    if (window.confirm(message)) onConfirm();
  } else {
    Alert.alert('Confirm', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: confirmLabel, onPress: onConfirm },
    ]);
  }
};
