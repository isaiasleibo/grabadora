import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { esNativo } from './grabadora.js';

/** Vibraciones cortas. En el navegador no hacen nada. */
export const tacto = {
  bien: () => esNativo && Haptics.notification({ type: NotificationType.Success }).catch(() => {}),
  mal: () => esNativo && Haptics.notification({ type: NotificationType.Error }).catch(() => {}),
  toque: () => esNativo && Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {}),
};
