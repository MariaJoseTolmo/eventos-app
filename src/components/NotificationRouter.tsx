import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import { eventIdFromNotification } from '../services/reminderService';

/**
 * Opens the event detail when the user taps a reminder. Renders nothing.
 * Capacitor keeps the action of a tap that cold-started the app until a listener is attached,
 * so the listener lives at the app root, inside the router. If the session is gone the
 * AuthGuard sends the user to login instead.
 */
const NotificationRouter: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    let remove: (() => void) | undefined;
    LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
      const eventId = eventIdFromNotification(action.notification.extra);
      if (eventId) navigate(`/app/events/${eventId}`);
    })
      .then((handle) => {
        if (active) remove = () => void handle.remove();
        else void handle.remove();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      remove?.();
    };
  }, [navigate]);

  return null;
};

export default NotificationRouter;
