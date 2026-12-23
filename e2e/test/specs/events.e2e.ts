import { expect } from '@wdio/globals';
import { switchToWebView } from '../helpers/context';
import { grantPermission } from '../helpers/device';
import { setAirplaneMode } from '../helpers/native';
import { signUpFreshUser } from '../helpers/session';
import { skipOnUnsupportedWebView } from '../helpers/webview';
import EventDetailPage from '../pageobjects/eventdetail.page';
import EventFormPage from '../pageobjects/eventform.page';
import EventsPage from '../pageobjects/events.page';

/**
 * Events CRUD + offline-first suite. Tests run in order and share one signed-in session
 * (a fresh user per run, so the list starts empty).
 * Dates are far in the future so every event is "upcoming" regardless of when this runs.
 */
const START = '2035-06-15T10:00:00';
const END = '2035-06-15T12:00:00';

describe('Events', () => {
  before(async function () {
    await skipOnUnsupportedWebView(this);
  });

  before(async () => {
    await switchToWebView();
    // Saving a future event schedules a reminder, which asks for POST_NOTIFICATIONS on Android 13+.
    // That dialog is covered in peripherals.e2e.ts; here it would only hide the CRUD flow (BUG-013).
    grantPermission('android.permission.POST_NOTIFICATIONS');
    await signUpFreshUser('events');
  });

  // Never leave the emulator offline for the next spec, whatever happened.
  after(async () => {
    await setAirplaneMode(false);
  });

  describe('Empty state and validation', () => {
    it('shows the empty state for a new user', async () => {
      await EventsPage.waitForEmpty();
    });

    it('rejects an empty title', async () => {
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await EventFormPage.save();
      expect(await EventFormPage.fieldError('title')).toBe('Ingresa el título del evento.');
    });

    it('rejects a title over 120 characters', async () => {
      await EventFormPage.fill({ title: 'a'.repeat(121) });
      await EventFormPage.save();
      expect(await EventFormPage.fieldError('title')).toBe(
        'El título no puede superar los 120 caracteres.',
      );
    });

    it('rejects an end date before the start', async () => {
      await EventFormPage.fill({ title: 'Validación', start: START, end: '2035-06-15T09:00:00' });
      await EventFormPage.save();
      expect(await EventFormPage.fieldError('end')).toBe(
        'La fecha de término no puede ser anterior al inicio.',
      );
    });
  });

  describe('CRUD online', () => {
    it('creates an event and shows it in the list', async () => {
      await EventFormPage.fill({
        title: 'Charla de Ionic',
        description: 'Introducción a Ionic y Capacitor',
        location: 'Sala 101',
        start: START,
        end: END,
      });
      await EventFormPage.save();
      await EventsPage.waitForOpen();
      await EventsPage.waitForEvent('Charla de Ionic');
      expect(await EventsPage.pendingBadge()).toBeNull();
    });

    it('opens the detail with the saved data', async () => {
      await EventsPage.openEvent('Charla de Ionic');
      await EventDetailPage.waitForOpen();
      expect(await EventDetailPage.text('title')).toBe('Charla de Ionic');
      expect(await EventDetailPage.text('location')).toBe('Sala 101');
      expect(await EventDetailPage.text('description')).toBe('Introducción a Ionic y Capacitor');
    });

    it('edits the event and reflects the change in detail and list', async () => {
      await EventDetailPage.edit();
      await EventFormPage.waitForOpen();
      expect(await EventFormPage.titleValue()).toBe('Charla de Ionic');
      await EventFormPage.fill({ title: 'Charla de Ionic (editada)', location: 'Auditorio' });
      await EventFormPage.save();
      await EventDetailPage.waitForOpen();
      expect(await EventDetailPage.text('title')).toBe('Charla de Ionic (editada)');
      expect(await EventDetailPage.text('location')).toBe('Auditorio');

      await EventDetailPage.goBack();
      await EventsPage.waitForEvent('Charla de Ionic (editada)');
    });

    it('keeps the event when the delete confirmation is cancelled', async () => {
      await EventsPage.openEvent('Charla de Ionic (editada)');
      await EventDetailPage.waitForOpen();
      await EventDetailPage.delete(false);
      expect(await EventDetailPage.text('title')).toBe('Charla de Ionic (editada)');
    });

    it('deletes the event after confirming', async () => {
      await EventDetailPage.delete(true);
      await EventsPage.waitForOpen();
      await EventsPage.waitForEventGone('Charla de Ionic (editada)');
      await EventsPage.waitForEmpty();
    });
  });

  describe('Offline-first', () => {
    it('shows the offline banner when connectivity is lost', async () => {
      await setAirplaneMode(true);
      await EventsPage.waitForOfflineBanner(true);
    });

    it('creates an event offline: it appears at once with a pending badge', async () => {
      await EventsPage.openNewEventForm();
      await EventFormPage.waitForOpen();
      await EventFormPage.fill({ title: 'Evento sin conexión', location: 'Metro', start: START, end: END });
      const startedAt = Date.now();
      await EventFormPage.save();
      await EventsPage.waitForOpen();
      const saveMs = Date.now() - startedAt;
      await EventsPage.waitForEvent('Evento sin conexión');
      await EventsPage.waitForPendingBadge('1 cambio pendiente de sincronizar');
      // Offline-first means the save must not wait for the network. Before BUG-018 it waited ~8 s for a
      // profile request to fail; the budget leaves room for Appium's own polling overhead.
      console.log(`[perf] offline save took ${saveMs} ms`);
      expect(saveMs).toBeLessThan(5000);
    });

    it('syncs automatically on reconnect: the badge and banner disappear', async () => {
      await setAirplaneMode(false);
      await EventsPage.waitForPendingBadge(null, 45000);
      await EventsPage.waitForOfflineBanner(false);
      expect(await EventsPage.titles()).toEqual(['Evento sin conexión']);
    });

    it('keeps the synced event after reloading the app', async () => {
      await browser.refresh();
      await switchToWebView();
      await EventsPage.waitForOpen();
      await EventsPage.waitForEvent('Evento sin conexión');
      expect(await EventsPage.pendingBadge()).toBeNull();
    });
  });
});
