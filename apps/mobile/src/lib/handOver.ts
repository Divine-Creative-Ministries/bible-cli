import { Linking, Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as IntentLauncher from 'expo-intent-launcher';
import type { Provider } from '@bible-cli/study/providers';

/** Opens the app with the message in it where that works. The clipboard always has it too. */
export async function handOver(provider: Provider, text: string): Promise<boolean> {
  await Clipboard.setStringAsync(text);
  const chat = provider.chat;
  if (!chat) return false;
  if (Platform.OS === 'android' && chat.androidPackage) {
    try {
      await IntentLauncher.startActivityAsync('android.intent.action.SEND', { type: 'text/plain', packageName: chat.androidPackage, extra: { 'android.intent.extra.TEXT': text } });
      return true;
    } catch {
      /* not installed: the web version below */
    }
  }
  const url = chat.prefill && text.length <= (chat.max ?? 1000) ? chat.prefill(text) : chat.web;
  if (url) {
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      /* its app isn't here to take the link */
    }
  }
  await Share.share({ message: text });
  return true;
}
