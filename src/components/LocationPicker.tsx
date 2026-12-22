import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { locateOutline } from 'ionicons/icons';
import { useEffect, useRef, useState } from 'react';

import { reverseGeocode } from '../services/geocodingService';
import { formatCoordinates, getCurrentCoordinates, LocationError } from '../services/geolocationService';

export interface PickedCoordinates {
  latitude: number;
  longitude: number;
}

interface LocationPickerProps {
  value: PickedCoordinates | null;
  onChange: (coords: PickedCoordinates | null) => void;
  /** Called with the place name resolved from the coordinates (or "lat, lng" as a fallback). */
  onPlaceName: (name: string) => void;
}

/** "Usar mi ubicación": GPS fix + reverse geocoding, with announced progress and errors. */
const LocationPicker: React.FC<LocationPickerProps> = ({ value, onChange, onPlaceName }) => {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const handleUse = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus('Obteniendo ubicación…');
    try {
      const coords = await getCurrentCoordinates();
      if (!mounted.current) return;
      onChange({ latitude: coords.latitude, longitude: coords.longitude });
      setStatus('Ubicación obtenida. Buscando la dirección…');

      const place = await reverseGeocode(coords.latitude, coords.longitude);
      if (!mounted.current) return;
      onPlaceName(place.name);
      setStatus(
        place.source === 'fallback'
          ? 'Ubicación obtenida. No se encontró la dirección: se usaron las coordenadas como lugar.'
          : 'Ubicación obtenida y dirección encontrada.',
      );
    } catch (e) {
      if (!mounted.current) return;
      setStatus('');
      setError(e instanceof LocationError ? e.message : 'No se pudo obtener tu ubicación.');
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const handleClear = () => {
    onChange(null);
    setError(null);
    setStatus('Ubicación quitada.');
  };

  return (
    <div className="form-field location-picker" role="group" aria-labelledby="event-gps-label">
      <span className="event-datetime-label" id="event-gps-label">
        Ubicación GPS
      </span>
      <p className="location-coordinates" id="event-coordinates" data-testid="event-coordinates">
        {value ? formatCoordinates(value.latitude, value.longitude) : 'Sin coordenadas'}
      </p>
      <div className="location-actions">
        <IonButton
          id="event-use-location"
          data-testid="event-use-location"
          type="button"
          fill="outline"
          disabled={busy}
          aria-busy={busy}
          onClick={() => void handleUse()}
        >
          {busy ? (
            <IonSpinner name="crescent" className="button-spinner" aria-hidden="true" />
          ) : (
            <IonIcon slot="start" icon={locateOutline} aria-hidden="true" />
          )}
          Usar mi ubicación
        </IonButton>
        {value && (
          <IonButton
            id="event-clear-location"
            data-testid="event-clear-location"
            type="button"
            fill="clear"
            disabled={busy}
            onClick={handleClear}
          >
            Quitar ubicación
          </IonButton>
        )}
      </div>
      {/* Live region: present before its text changes so screen readers announce each step. */}
      <p
        className="form-hint"
        id="event-location-status"
        data-testid="event-location-status"
        role="status"
        aria-live="polite"
      >
        {status}
      </p>
      {error && (
        <p className="form-error" role="alert" id="event-location-error" data-testid="event-location-error">
          {error}
        </p>
      )}
    </div>
  );
};

export default LocationPicker;
