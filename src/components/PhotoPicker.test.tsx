import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { PhotoError, pickPhoto } from '../services/eventImageService';

import PhotoPicker from './PhotoPicker';

jest.mock('../services/eventImageService', () => ({
  ...jest.requireActual('../services/eventImageService'),
  pickPhoto: jest.fn(),
  getSignedImageUrl: jest.fn().mockResolvedValue('https://signed/preview.jpg'),
}));

const pick = pickPhoto as jest.Mock;

const baseProps = {
  existingPath: null,
  staged: null,
  removed: false,
  online: true,
  onStage: jest.fn(),
  onRemove: jest.fn(),
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('PhotoPicker', () => {
  it('stages the picked photo and announces it', async () => {
    const photo = { previewUrl: 'blob:x', blob: new Blob(['x']) };
    pick.mockResolvedValue(photo);
    render(<PhotoPicker {...baseProps} />);

    fireEvent.click(screen.getByTestId('event-photo-camera'));

    await waitFor(() => expect(baseProps.onStage).toHaveBeenCalledWith(photo));
    expect(screen.getByTestId('event-photo-status')).toHaveTextContent('Foto lista');
    expect(pick).toHaveBeenCalledWith('camera');
  });

  it('shows the denial message as an alert and stages nothing', async () => {
    pick.mockRejectedValue(new PhotoError('No se otorgó el permiso de cámara.', 'denied'));
    render(<PhotoPicker {...baseProps} />);

    fireEvent.click(screen.getByTestId('event-photo-camera'));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se otorgó el permiso de cámara.');
    expect(baseProps.onStage).not.toHaveBeenCalled();
  });

  it('ignores a cancelled capture silently', async () => {
    pick.mockResolvedValue(null);
    render(<PhotoPicker {...baseProps} />);

    fireEvent.click(screen.getByTestId('event-photo-gallery'));

    await waitFor(() => expect(pick).toHaveBeenCalledWith('gallery'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(baseProps.onStage).not.toHaveBeenCalled();
  });

  it('disables both capture buttons and explains why while offline', () => {
    render(<PhotoPicker {...baseProps} online={false} />);

    expect((screen.getByTestId('event-photo-camera') as HTMLIonButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('event-photo-gallery') as HTMLIonButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('event-photo-status')).toHaveTextContent('Sin conexión');
    expect(screen.getByTestId('event-photo-status')).toHaveAttribute('aria-live', 'polite');
  });

  it('offers to remove a saved photo and shows its signed preview', async () => {
    render(<PhotoPicker {...baseProps} existingPath="u/e.jpg" />);

    expect(await screen.findByTestId('event-photo-preview')).toHaveAttribute('src', 'https://signed/preview.jpg');
    fireEvent.click(screen.getByTestId('event-photo-remove'));
    expect(baseProps.onRemove).toHaveBeenCalled();
  });
});
