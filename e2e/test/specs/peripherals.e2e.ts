import { expect } from '@wdio/globals';
import { switchToNative, switchToWebView } from '../helpers/context';
import {
  adb,
  APP_ID,
  collapseStatusBar,
  focusedWindow,
  grantPermission,
  listCacheFiles,
  pendingAlarmCount,
  pressBack,
  readCacheFile,
  resetRuntimePermissions,
} from '../helpers/device';
import { byTestId, tap } from '../helpers/ionic';
import {
  answerPermission,
  deviceLocalTime,
  setAirplaneMode,
  setEmulatorLocation,
  shootAndConfirm,
} from '../helpers/native';
import { signUpFreshUser } from '../helpers/session';
import { waitForVisible } from '../helpers/visibility';
import { skipOnUnsupportedWebView } from '../helpers/webview';
import EventDetailPage from '../pageobjects/eventdetail.page';
import EventFormPage from '../pageobjects/eventform.page';
import EventsPage from '../pageobjects/events.page';
import ProfilePage from '../pageobjects/profile.page';

/**
 * Peripherals, local reminders, share and .ics export on a real Android runtime.
 * One fresh user per run; tests run in order and share the session. The order is deliberate:
 * the notification permission is answered while saving the first events, before anything else
 * could have granted it.
 */
const START = '2035-06-15T10:00:00';
const END = '2035-06-15T12:00:00';
const SANTIAGO = { latitude: -33.4489, longitude: -70.6693 };

async function createEvent(title: string, extra: { start?: string; end?: string; location?: string } = {}) {
  await EventsPage.openNewEventForm();
  await EventFormPage.waitForOpen();
  await EventFormPage.fill({ title, start: extra.start ?? START, end: extra.end ?? END, location: extra.location });
}

describe('Peripherals', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    // Every scenario below expects to see each permission dialog for the first time.
    collapseStatusBar(); // a shade left open by an aborted run would cover the permission dialogs
    resetRuntimePermissions();
    await driver.activateApp(APP_ID);
    await switchToWebView();
    await signUpFreshUser('peripherals');
    await setEmulatorLocation(SANTIAGO.latitude, SANTIAGO.longitude);
  });

  // Never leave the shade open for the next test or spec, whatever happened.
  afterEach(() => {
    collapseStatusBar();
  });

  describe('Local reminders', () => {
    it('saves the event and explains the problem when the notification permission is denied', async () => {
      await createEvent('Recordatorio denegado');
      await EventFormPage.save();

      const prompt = await answerPermission('deny');
      expect(prompt.toLowerCase()).toContain('notification');
      await switchToWebView();

      await EventsPage.waitForOpen();
      await EventsPage.waitForEvent('Recordatorio denegado');
      await waitForVisible('[data-testid="event-reminder-toast"]', { timeout: 10000 });
      expect(await (await $('[data-testid="event-reminder-toast"]')).getProperty('message')).toContain(
        'no diste permiso para notificaciones',
      );
      expect(pendingAlarmCount()).toBe(0);
    });

    it('schedules the reminder once the permission is granted', async () => {
      await createEvent('Recordatorio programado');
      await EventFormPage.save();

      await answerPermission('allow');
      await switchToWebView();

      await EventsPage.waitForOpen();
      await EventsPage.waitForEvent('Recordatorio programado');
      await browser.waitUntil(async () => pendingAlarmCount() === 1, {
        timeout: 10000,
        timeoutMsg: `Expected 1 pending alarm, found ${pendingAlarmCount()}`,
      });
    });

    it('reschedules (does not duplicate) the reminder when the event is edited', async () => {
      await EventsPage.openEvent('Recordatorio programado');
      await EventDetailPage.waitForOpen();
      await EventDetailPage.edit();
      await EventFormPage.waitForOpen();
      await EventFormPage.fill({ title: 'Recordatorio editado', start: '2035-06-16T10:00:00', end: '2035-06-16T11:00:00' });
      await EventFormPage.save();
      // The form was opened from the detail, so saving returns there.
      await EventDetailPage.waitForOpen();
      expect(await EventDetailPage.text('title')).toBe('Recordatorio editado');
      expect(pendingAlarmCount()).toBe(1);
    });

    it('cancels the reminder when the event is deleted', async () => {
      await EventDetailPage.delete(true);
      await EventsPage.waitForOpen();
      await EventsPage.waitForEventGone('Recordatorio editado');
      await browser.waitUntil(async () => pendingAlarmCount() === 0, {
        timeout: 10000,
        timeoutMsg: `Expected 0 pending alarms, found ${pendingAlarmCount()}`,
      });
    });

    it('delivers the notification and opens the event when it is tapped', async function () {
      this.timeout(420000); // waits for a real alarm

      // 1 minute of notice for an event starting in 3 minutes: the reminder fires in ~2 minutes.
      await EventsPage.openProfileTab();
      await ProfilePage.waitForOpen();
      await ProfilePage.update('QA Peripherals', 1);
      expect(await ProfilePage.successMessage()).toMatch(/guard/i);
      await tap('tab-events');
      await EventsPage.waitForOpen();

      const start = await deviceLocalTime(3);
      const end = await deviceLocalTime(63);
      await createEvent('Aviso inminente', { start, end });
      await EventFormPage.save();
      await EventsPage.waitForOpen();
      await EventsPage.waitForEvent('Aviso inminente');
      expect(pendingAlarmCount()).toBe(1);

      // Wait for the system to post it (dumpsys is the source of truth) and only then open the shade.
      // Opening it beforehand made the result depend on where the notification landed while the shade
      // was animating: heads-up view, shade, or neither (BUG-028).
      await browser.waitUntil(async () => adb('shell', 'dumpsys', 'notification', '--noredact').includes('Aviso inminente'), {
        timeout: 240000,
        interval: 3000,
        timeoutMsg: 'The reminder notification was never posted',
      });
      await switchToNative();
      await driver.openNotifications();
      const title = 'android=new UiSelector().textContains("Aviso inminente")';
      const body = 'android=new UiSelector().textContains("Comienza en 1 minuto")';
      // $$ because the title can match twice (shade row and expanded content): any visible match will do.
      await browser.waitUntil(async () => (await $$(title)).length > 0 && (await $$(body)).length > 0, {
        timeout: 30000,
        interval: 1000,
        timeoutMsg: 'Reminder "Aviso inminente / Comienza en 1 minuto" is not in the notification shade',
      });
      await (await $$(title))[0].click();
      await switchToWebView();
      await browser.waitUntil(
        async () => /^\/app\/events\/[0-9a-f-]{36}$/.test(await browser.execute(() => window.location.pathname)),
        { timeout: 20000, timeoutMsg: 'Tapping the notification did not open the event detail' },
      );
      await EventDetailPage.waitForOpen();
      expect(await EventDetailPage.text('title')).toBe('Aviso inminente');
    });
  });

  describe('GPS and reverse geocoding', () => {
    before(async () => {
      // Saving future events schedules reminders; their permission dialog is covered above, not here.
      grantPermission('android.permission.POST_NOTIFICATIONS');
      await switchToWebView();
      // The previous scenario ends on an event detail (opened from the notification).
      await tap('tab-events');
      await EventsPage.waitForOpen();
    });

    it('shows a clear message and keeps the form usable when the location permission is denied', async () => {
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await EventFormPage.useMyLocation();

      const prompt = await answerPermission('deny');
      expect(prompt.toLowerCase()).toContain('location');
      await switchToWebView();

      expect(await EventFormPage.locationError()).toBe('No se otorgó el permiso de ubicación.');
      expect(await EventFormPage.coordinates()).toBe('Sin coordenadas');
      // The rest of the form still works: this event is saved without coordinates.
      await EventFormPage.fill({ title: 'Evento sin GPS', start: START, end: END });
      await EventFormPage.save();
      await EventsPage.waitForOpen();
      await EventsPage.waitForEvent('Evento sin GPS');
    });

    it('fills the coordinates and the place name from the emulator GPS', async () => {
      await setEmulatorLocation(SANTIAGO.latitude, SANTIAGO.longitude);
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await EventFormPage.useMyLocation();

      await answerPermission('allow', { accuracy: 'precise' });
      await switchToWebView();

      // The first status is "obtenida. Buscando la dirección…"; wait for the final one.
      const status = await EventFormPage.waitForLocationStatus(/dirección encontrada|se usaron las coordenadas/);
      expect(await EventFormPage.coordinates()).toBe('-33.44890, -70.66930');
      const place = await EventFormPage.locationValue();
      expect(place.length).toBeGreaterThan(0);
      console.log(`Geocoding status: "${status}" -> place: "${place}"`);
      if (/dirección encontrada/.test(status)) expect(place).not.toMatch(/^-?\d+\.\d+, -?\d+\.\d+$/);

      await EventFormPage.fill({ title: 'Evento con GPS', start: START, end: END });
      await EventFormPage.save();
      await EventsPage.waitForOpen();
    });

    it('shows the saved coordinates and an OpenStreetMap link in the detail', async () => {
      await EventsPage.openEvent('Evento con GPS');
      await EventDetailPage.waitForOpen();
      expect(await EventDetailPage.coordinates()).toBe('-33.44890, -70.66930');
      const href = await EventDetailPage.mapLinkHref();
      expect(href).toBe(
        'https://www.openstreetmap.org/?mlat=-33.448900&mlon=-70.669300#map=17/-33.448900/-70.669300',
      );
    });

    it('opens the map link outside the app (system browser)', async () => {
      await tap('event-detail-map-link');
      await switchToNative();
      await browser.waitUntil(async () => (await driver.getCurrentPackage()) !== APP_ID, {
        timeout: 15000,
        timeoutMsg: `The map link did not leave the app (still ${await driver.getCurrentPackage()})`,
      });
      console.log(`Map link opened in: ${await driver.getCurrentPackage()}`);
      await driver.activateApp(APP_ID);
      await switchToWebView();
      await EventDetailPage.waitForOpen();
    });

    it('falls back to "lat, lng" as the place when there is no connection to look the address up', async () => {
      await EventDetailPage.goBack();
      await EventsPage.waitForOpen();
      await setEmulatorLocation(-29.9027, -71.2519); // La Serena: a point the geocoder has never seen
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await setAirplaneMode(true);
      try {
        await EventFormPage.useMyLocation();
        await EventFormPage.waitForLocationStatus(/No se encontró la dirección/);
        expect(await EventFormPage.coordinates()).toBe('-29.90270, -71.25190');
        expect(await EventFormPage.locationValue()).toBe('-29.90270, -71.25190');
      } finally {
        await setAirplaneMode(false);
      }
    });

    it('does not overwrite a place name the user typed by hand', async () => {
      await EventFormPage.fill({ location: 'Mi lugar escrito a mano' });
      await setEmulatorLocation(SANTIAGO.latitude, SANTIAGO.longitude);
      await EventFormPage.useMyLocation();
      await EventFormPage.waitForLocationStatus(/Ubicación obtenida/);
      expect(await EventFormPage.coordinates()).toBe('-33.44890, -70.66930');
      expect(await EventFormPage.locationValue()).toBe('Mi lugar escrito a mano');
    });
  });

  describe('Share and calendar export', () => {
    before(async () => {
      // Leave the unsaved form from the previous scenario and open an event with data.
      await switchToWebView();
      await EventFormPage.fill({ title: 'Evento para compartir, con; símbolos', start: START, end: END });
      await EventFormPage.save();
      await EventsPage.waitForOpen();
      await EventsPage.openEvent('Evento para compartir, con; símbolos');
      await EventDetailPage.waitForOpen();
    });

    it('opens the system share sheet', async () => {
      await EventDetailPage.share();
      await browser.waitUntil(() => /ChooserActivity|intentresolver|ResolverActivity/.test(focusedWindow()), {
        timeout: 15000,
        timeoutMsg: `The share sheet did not open (focus: ${focusedWindow()})`,
      });
      pressBack();
      await switchToWebView();
      await EventDetailPage.waitForOpen();
    });

    it('writes a valid RFC 5545 file to the cache and offers it to the calendar apps', async () => {
      await EventDetailPage.exportIcs();
      await browser.waitUntil(() => /ChooserActivity|intentresolver|ResolverActivity/.test(focusedWindow()), {
        timeout: 15000,
        timeoutMsg: `The share sheet did not open for the .ics file (focus: ${focusedWindow()})`,
      });
      const files = listCacheFiles().filter((name) => name.endsWith('.ics'));
      expect(files).toEqual(['evento-para-compartir-con-simbolos.ics']);
      const ics = readCacheFile(files[0]);
      expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
      expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
      expect(ics).toContain('SUMMARY:Evento para compartir\\, con\\; símbolos\r\n');
      expect(ics).toMatch(/DTSTART:20350615T\d{6}Z\r\n/);
      expect(ics).toContain('BEGIN:VEVENT\r\n');
      // The form still carried the GPS fix of the previous scenario.
      expect(ics).toContain('GEO:-33.4489;-70.6693\r\n');
      expect(ics).toContain('LOCATION:Mi lugar escrito a mano\r\n');
      pressBack();
      await switchToWebView();
    });
  });

  describe('Camera and event photo', () => {
    before(async () => {
      grantPermission('android.permission.POST_NOTIFICATIONS');
      await switchToWebView();
      // Back to the list from whatever the previous scenario left open.
      await tap('tab-events');
      await EventsPage.waitForOpen();
    });

    it('explains the problem and offers a retry when the camera permission is denied', async () => {
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await EventFormPage.takePhoto();

      const prompt = await answerPermission('deny');
      expect(prompt.toLowerCase()).toMatch(/picture|photo/);
      await switchToWebView();

      expect(await EventFormPage.photoError()).toBe('No se otorgó el permiso de cámara.');
      expect(await EventFormPage.hasPhotoPreview()).toBe(false);
    });

    it('takes a photo with the emulator camera and shows the preview', async () => {
      await EventFormPage.takePhoto();
      await answerPermission('allow');
      await shootAndConfirm();

      expect(await EventFormPage.hasPhotoPreview()).toBe(true);
      expect(await EventFormPage.photoStatus()).toContain('Foto lista');
      const size = await browser.execute(function () {
        var img = document.querySelector(
          '.ion-page:not(.ion-page-hidden) [data-testid="event-photo-preview"]',
        ) as HTMLImageElement;
        return { w: img.naturalWidth, h: img.naturalHeight };
      });
      console.log(`Captured photo: ${size.w}x${size.h}`);
      expect(size.w).toBeGreaterThan(0);
      expect(Math.max(size.w, size.h)).toBeLessThanOrEqual(1280); // resized by the plugin, not full resolution
    });

    it('uploads the photo on save and shows it in the detail through a signed URL', async () => {
      await EventFormPage.fill({ title: 'Evento con foto', start: START, end: END });
      await EventFormPage.save();
      await EventsPage.waitForOpen();
      await EventsPage.openEvent('Evento con foto');
      await EventDetailPage.waitForOpen();

      expect(await EventDetailPage.hasPhoto()).toBe(true);
      const loaded = await browser.execute(function () {
        var img = document.querySelector(
          '.ion-page:not(.ion-page-hidden) [data-testid="event-detail-photo"]',
        ) as HTMLImageElement;
        return { complete: img.complete, w: img.naturalWidth, src: img.src.split('?')[0] };
      });
      expect(loaded.complete && loaded.w > 0).toBe(true);
      expect(loaded.src).toMatch(/\/storage\/v1\/object\/sign\/event-images\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);
    });

    it('shows the thumbnail in the list', async () => {
      await EventDetailPage.goBack();
      await EventsPage.waitForOpen();
      const { id } = await EventsPage.waitForEvent('Evento con foto');
      await waitForVisible(byTestId(`event-item-thumb-${id}`), { timeout: 20000 });
    });

    it('disables the photo controls with an explanation while offline', async () => {
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await setAirplaneMode(true);
      try {
        await browser.waitUntil(() => EventFormPage.isDisabled('event-photo-camera'), {
          timeout: 15000,
          timeoutMsg: 'The camera button stayed enabled while offline',
        });
        expect(await EventFormPage.isDisabled('event-photo-gallery')).toBe(true);
        expect(await EventFormPage.photoStatus()).toContain('Sin conexión');
      } finally {
        await setAirplaneMode(false);
      }
      await browser.waitUntil(async () => !(await EventFormPage.isDisabled('event-photo-camera')), {
        timeout: 15000,
        timeoutMsg: 'The camera button stayed disabled after reconnecting',
      });
    });
  });
});
