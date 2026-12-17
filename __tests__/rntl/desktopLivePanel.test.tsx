import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { LiveCameraPanel } from '../../src/atlasVoice/LiveCameraPanel';

const ext = jest.fn(async (_name: string, req: any) => (req.previewOnly ? { preview: 'data:image/png;base64,P' } : { path: '/atlas/cache/live-frames/s.jpg' }));

describe('video call on Windows', () => {
  beforeEach(() => { (globalThis as any).atlasHost = { ext }; });
  afterEach(() => { delete (globalThis as any).atlasHost; });

  it('lets the person show their screen and shows the preview', async () => {
    const onClose = jest.fn();
    const screen = render(<LiveCameraPanel supportsVision onClose={onClose} />);
    await act(async () => { fireEvent.press(screen.getByTestId('live-source-screen')); });
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.getByTestId('live-status').props.children).toBe('Atlantis sees your screen. Local only.');
    expect(screen.getByTestId('live-preview').props.source).toEqual({ uri: 'data:image/png;base64,P' });
    fireEvent.press(screen.getByTestId('live-camera-off'));
    expect(onClose).toHaveBeenCalled();
  });

  it('asks for a vision model when the loaded one cannot see', () => {
    const screen = render(<LiveCameraPanel supportsVision={false} onClose={jest.fn()} />);
    expect(screen.getByTestId('live-status').props.children).toBe('Choose a vision-capable local model.');
  });
});
