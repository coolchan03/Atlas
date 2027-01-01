/** A failed "Resume coding" tap tells the person what happened instead of failing silently. */
import { installNativeBoundary, requireRTL } from '../../harness/nativeBoundary';

const mockNavigate = jest.fn();
const mockOpenResumedCoding = jest.fn((_id: string, _name: string) => Promise.reject(new Error('Project folder is missing.')));

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: mockNavigate, getParent: () => ({ navigate: mockNavigate }) }),
}));

jest.mock('../../../src/coding/resumeCodingProject', () => ({
  lastCodingProject: () => ({ id: 'p1', name: 'Field notes' }),
  openResumedCoding: (...args: unknown[]) => mockOpenResumedCoding(args[0] as string, args[1] as string),
}));

it('explains why a resume coding tile could not open', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { Alert } = require('react-native');
  const { HomeToolTiles } = require('../../../src/screens/HomeScreen/HomeToolTiles');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockOpenResumedCoding.mockClear();
  const view = rtl.render(React.createElement(HomeToolTiles));
  expect(view.getByText('Resume coding: Field notes')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('home-resume-coding'));
  await rtl.waitFor(() => expect(alert).toHaveBeenCalledWith('Could not resume coding', expect.any(String)));
  expect(mockOpenResumedCoding).toHaveBeenCalledWith('p1', 'Field notes');
  alert.mockRestore();
});
