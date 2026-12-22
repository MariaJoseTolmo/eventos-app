import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { cameraOutline, imagesOutline } from 'ionicons/icons';
import { useState } from 'react';

import { useSignedImageUrl } from '../hooks/useSignedImageUrl';
import { PhotoError, pickPhoto, type PhotoSource, type PickedPhoto } from '../services/eventImageService';

interface PhotoPickerProps {
  /** Storage path already saved with the event, if any. */
  existingPath: string | null;
  staged: PickedPhoto | null;
  removed: boolean;
  online: boolean;
  onStage: (photo: PickedPhoto) => void;
  onRemove: () => void;
}

/** Take / choose / remove the event photo. Disabled with an explanation while offline. */
const PhotoPicker: React.FC<PhotoPickerProps> = ({ existingPath, staged, removed, online, onStage, onRemove }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const savedUrl = useSignedImageUrl(removed ? null : existingPath);
  const previewUrl = staged?.previewUrl ?? savedUrl;
  const hasPhoto = Boolean(staged) || (Boolean(existingPath) && !removed);

  const handlePick = async (source: PhotoSource) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await pickPhoto(source);
      if (photo) {
        onStage(photo);
        setStatus('Foto lista. Se subirá al guardar el evento.');
      }
    } catch (e) {
      setError(e instanceof PhotoError ? e.message : 'No se pudo obtener la foto.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = () => {
    onRemove();
    setStatus('Foto quitada. El cambio se aplica al guardar el evento.');
  };

  const disabled = busy || !online;

  return (
    <div className="form-field photo-picker" role="group" aria-labelledby="event-photo-label">
      <span className="event-datetime-label" id="event-photo-label">
        Foto del evento
      </span>
      {hasPhoto && previewUrl && (
        <img
          className="event-photo-preview"
          id="event-photo-preview"
          data-testid="event-photo-preview"
          src={previewUrl}
          alt="Foto del evento"
        />
      )}
      {hasPhoto && !previewUrl && <p className="form-hint">Foto guardada (sin vista previa disponible).</p>}
      <div className="location-actions">
        <IonButton
          id="event-photo-camera"
          data-testid="event-photo-camera"
          type="button"
          fill="outline"
          disabled={disabled}
          onClick={() => void handlePick('camera')}
        >
          {busy ? (
            <IonSpinner name="crescent" className="button-spinner" aria-hidden="true" />
          ) : (
            <IonIcon slot="start" icon={cameraOutline} aria-hidden="true" />
          )}
          Tomar foto
        </IonButton>
        <IonButton
          id="event-photo-gallery"
          data-testid="event-photo-gallery"
          type="button"
          fill="outline"
          disabled={disabled}
          onClick={() => void handlePick('gallery')}
        >
          <IonIcon slot="start" icon={imagesOutline} aria-hidden="true" />
          Elegir de la galería
        </IonButton>
        {hasPhoto && (
          <IonButton
            id="event-photo-remove"
            data-testid="event-photo-remove"
            type="button"
            fill="clear"
            color="danger"
            disabled={busy}
            onClick={handleRemove}
          >
            Quitar foto
          </IonButton>
        )}
      </div>
      <div role="status" aria-live="polite" data-testid="event-photo-status" className="form-hint">
        {!online ? 'Sin conexión: podrás agregar o cambiar la foto cuando vuelvas a tener internet.' : status}
      </div>
      {error && (
        <p className="form-error" role="alert" id="event-photo-error" data-testid="event-photo-error">
          {error}
        </p>
      )}
    </div>
  );
};

export default PhotoPicker;
