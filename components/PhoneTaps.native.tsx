import * as Notifications from 'expo-notifications';
import { type Href, router } from 'expo-router';
import { useEffect } from 'react';

/** A tap on a reminder that rang opens its page, also when the tap is what started the app. */
export function PhoneTaps() {
  const tap = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = tap?.notification.request.content.data?.url;
    if (typeof url !== 'string' || !url.startsWith('/')) return;
    Notifications.clearLastNotificationResponse();
    // Today is under every page already: nothing on top of it for a plain reminder.
    if (url === '/') router.navigate('/');
    else router.push(url as Href);
  }, [tap]);
  return null;
}
