import { swapDeviceWords } from '../../../web/vite-plugins/deviceWordsCore';

describe('the device word swap', () => {
  it('uses computer for phone wording in the Windows build', () => {
    const out = swapDeviceWords('This phone and your phone stay on the phone. A phone and every phone work. Phone\'s apps on phones.', 'computer');
    expect(out).toBe('This computer and your computer stay on the computer. A computer and every computer work. Computer\'s apps on computers.');
  });

  it('uses device for phone wording in the web build', () => {
    expect(swapDeviceWords('Your phone and the phone', 'device')).toBe('Your device and the device');
  });

  it('leaves code identifiers and other words alone', () => {
    expect(swapDeviceWords('const phone = phoneCall(); // smartphone, Phone Assistant', 'computer')).toBeNull();
  });
});
