import { Network } from '@capacitor/network';

/** Whether the device currently reports connectivity (Capacitor Network; navigator.onLine on web). */
export async function isOnline(): Promise<boolean> {
  const status = await Network.getStatus();
  return status.connected;
}

/** Subscribes to connectivity changes. Resolves to the unsubscribe function. */
export async function onNetworkChange(listener: (connected: boolean) => void): Promise<() => void> {
  const handle = await Network.addListener('networkStatusChange', (status) => listener(status.connected));
  return () => {
    void handle.remove();
  };
}
