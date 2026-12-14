/** Pictures in answers load live from their web link each time; nothing is saved, and when they cannot load the answer says so. */
import { requireRTL } from '../harness/nativeBoundary';

beforeEach(() => { require('../../src/atlasTools/offGridState').useOffGrid.setState({ on: false }); });

it('loads a web picture live, and says so with a link when it cannot load', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { MarkdownText } = require('../../src/components/MarkdownText');
  const md = 'A heart:\n\n![Diagram of the heart](https://upload.wikimedia.org/heart.png)\n\nBy Someone, CC BY-SA 4.0.';
  const r = rtl.render(React.createElement(MarkdownText, null, md));
  const { Image } = require('react-native');
  const img = r.UNSAFE_getByType(Image);
  expect(img.props.source.uri).toBe('https://upload.wikimedia.org/heart.png');
  rtl.act(() => { img.props.onError(); });
  expect(r.getByTestId('live-picture-missing')).toBeTruthy();
  expect(r.getByText(/could not load just now/)).toBeTruthy();
  expect(r.getByText('Open the picture')).toBeTruthy();
});

it('does not fetch while off-grid mode is on, and never loads a non-web address', () => {
  const rtl = requireRTL();
  const React = require('react');
  const { MarkdownText } = require('../../src/components/MarkdownText');
  require('../../src/atlasTools/offGridState').useOffGrid.setState({ on: true });
  const off = rtl.render(React.createElement(MarkdownText, null, '![Map](https://upload.wikimedia.org/map.png)'));
  expect(off.getByText(/off-grid mode is on/)).toBeTruthy();
  require('../../src/atlasTools/offGridState').useOffGrid.setState({ on: false });
  const plain = rtl.render(React.createElement(MarkdownText, null, '![Plain](http://example.com/a.png)'));
  expect(plain.getByText(/not at a secure web address/)).toBeTruthy();
  const { Image } = require('react-native');
  const file = rtl.render(React.createElement(MarkdownText, null, '![Secret](file:///data/user/0/notes.png)'));
  expect(file.UNSAFE_queryAllByType(Image)).toHaveLength(0);
});

it('asks the model for a picture only when it helps and find_image is on', () => {
  const { pictureNote } = require('../../src/study/images');
  expect(pictureNote('what does a mitochondrion look like?', ['find_image'])).toMatch(/find_image/);
  expect(pictureNote('explain how a jet engine works', ['find_image'])).toMatch(/live/);
  expect(pictureNote('what does a mitochondrion look like?', [])).toBe('');
  expect(pictureNote('what does a mitochondrion look like?', ['find_image'], true)).toBe('');
  expect(pictureNote('what is 2 + 2', ['find_image'])).toBe('');
});
