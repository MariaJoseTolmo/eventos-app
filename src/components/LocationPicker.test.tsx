import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { reverseGeocode } from '../services/geocodingService';
import { getCurrentCoordinates, LocationError } from '../services/geolocationService';

import LocationPicker from './LocationPicker';

jest.mock('../services/geolocationService', () => ({
  ...jest.requireActual('../services/geolocationService'),
  getCurrentCoordinates: jest.fn(),
}));
jest.mock('../services/geocodingService', () => ({ reverseGeocode: jest.fn() }));

const coords = getCurrentCoordinates as jest.Mock;
const geocode = reverseGeocode as jest.Mock;

beforeEach(() => jest.resetAllMocks());

describe('LocationPicker', () => {
  it('fills coordinates and place name and announces the result', async () => {
    coords.mockResolvedValue({ latitude: -33.4372, longitude: -70.6506 });
    geocode.mockResolvedValue({ name: 'Plaza de Armas 951, Santiago', source: 'network' });
    const onChange = jest.fn();
    const onPlaceName = jest.fn();
    render(<LocationPicker value={null} onChange={onChange} onPlaceName={onPlaceName} />);

    fireEvent.click(screen.getByTestId('event-use-location'));

    await waitFor(() => expect(onPlaceName).toHaveBeenCalledWith('Plaza de Armas 951, Santiago'));
    expect(onChange).toHaveBeenCalledWith({ latitude: -33.4372, longitude: -70.6506 });
    expect(screen.getByTestId('event-location-status')).toHaveTextContent('Ubicación obtenida y dirección encontrada.');
    expect(screen.getByTestId('event-location-status')).toHaveAttribute('aria-live', 'polite');
  });

  it('tells the user when the address was not found and the coordinates were used', async () => {
    coords.mockResolvedValue({ latitude: 1, longitude: 2 });
    geocode.mockResolvedValue({ name: '1.00000, 2.00000', source: 'fallback' });
    render(<LocationPicker value={null} onChange={jest.fn()} onPlaceName={jest.fn()} />);

    fireEvent.click(screen.getByTestId('event-use-location'));

    await waitFor(() =>
      expect(screen.getByTestId('event-location-status')).toHaveTextContent(/se usaron las coordenadas/),
    );
  });

  it('shows an alert with the denial message and changes nothing', async () => {
    coords.mockRejectedValue(new LocationError('Permiso de ubicación denegado.', 'denied'));
    const onChange = jest.fn();
    render(<LocationPicker value={null} onChange={onChange} onPlaceName={jest.fn()} />);

    fireEvent.click(screen.getByTestId('event-use-location'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Permiso de ubicación denegado.');
    expect(onChange).not.toHaveBeenCalled();
    expect(geocode).not.toHaveBeenCalled();
  });

  it('shows the saved coordinates and lets the user remove them', () => {
    const onChange = jest.fn();
    render(
      <LocationPicker
        value={{ latitude: -33.4372, longitude: -70.6506 }}
        onChange={onChange}
        onPlaceName={jest.fn()}
      />,
    );

    expect(screen.getByTestId('event-coordinates')).toHaveTextContent('-33.43720, -70.65060');
    fireEvent.click(screen.getByTestId('event-clear-location'));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
