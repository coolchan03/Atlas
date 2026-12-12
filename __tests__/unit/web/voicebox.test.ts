/** The Windows cloning voice client: makes a profile, uploads the clearest part of a recording with its words, and speaks. */
import { createClonedVoice, speakAs, voiceboxSupported, wavToChunk, isVoicebox, voiceboxVoiceId, installedVoicebox, loadVoicebox, removeVoicebox } from '../../../web/src/engines/tts/voicebox';
import { decodeWav, encodeWav } from '../../../web/src/engines/tts/voiceReference';

const host = globalThis as { atlasHost?: unknown };
afterEach(() => { delete host.atlasHost; });

/** Three seconds of a quiet tone: the shortest recording the sample rules accept. */
const tone = (seconds: number, rate = 16000): Uint8Array => {
  const samples = new Float32Array(seconds * rate).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / rate));
  return encodeWav({ samples, rate });
};

it('says it is not supported outside the Windows app', async () => {
  expect(voiceboxSupported()).toBe(false);
  await expect(createClonedVoice('Me', tone(4), 'hello')).rejects.toThrow(/needs the Windows app/);
  await expect(speakAs('p1', 'hi')).rejects.toThrow(/needs the Windows app/);
});

it('makes a profile, uploads the sample with what was said, and returns the profile id', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce({ status: 200, json: { id: 'prof-9' } })
    .mockResolvedValueOnce({ status: 200, json: { id: 'sample-1' } });
  host.atlasHost = { voice: { request, start: jest.fn(), stop: jest.fn() } };
  expect(voiceboxSupported()).toBe(true);
  const id = await createClonedVoice(' Me ', tone(20), ' hello there ');
  expect(id).toBe('prof-9');
  expect(request.mock.calls[0][0]).toMatchObject({ method: 'POST', path: '/profiles', body: { name: 'Me', voice_type: 'cloned', language: 'en' } });
  const up = request.mock.calls[1][0];
  expect(up).toMatchObject({ method: 'POST', path: '/profiles/prof-9/samples', upload: { filename: 'sample.wav', fields: { reference_text: 'hello there' } } });
  const sent = Uint8Array.from(Buffer.from(up.upload.base64, 'base64'));
  expect(decodeWav(sent).samples.length / decodeWav(sent).rate).toBeLessThanOrEqual(12.01); // a 20 second recording is cut to its clearest 12
});

it('refuses a missing name or words, and a failed upload says what failed', async () => {
  host.atlasHost = { voice: { request: jest.fn().mockResolvedValueOnce({ status: 200, json: { id: 'p' } }).mockResolvedValueOnce({ status: 400, json: { detail: 'bad audio' } }), start: jest.fn(), stop: jest.fn() } };
  await expect(createClonedVoice('', tone(4), 'x')).rejects.toThrow(/name/);
  await expect(createClonedVoice('Me', tone(4), ' ')).rejects.toThrow(/what is said/);
  await expect(createClonedVoice('Me', tone(4), 'x')).rejects.toThrow(/Uploading the recording failed \(400\): bad audio/);
});

it('speaks and returns the WAV bytes', async () => {
  const request = jest.fn().mockResolvedValue({ status: 200, type: 'audio/wav', base64: Buffer.from('RIFF').toString('base64') });
  host.atlasHost = { voice: { request, start: jest.fn(), stop: jest.fn() } };
  const audio = await speakAs('prof-9', 'Good morning', 'en');
  expect(Buffer.from(audio).toString()).toBe('RIFF');
  expect(request).toHaveBeenCalledWith({ method: 'POST', path: '/generate/stream', body: { profile_id: 'prof-9', text: 'Good morning', language: 'en' } });
});

it('reads 16-bit and float WAVs from the server into mono samples, and refuses anything else', () => {
  const wav = (format: number, bits: number, channels: number, data: Buffer): Uint8Array => {
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
    h.writeUInt16LE(format, 20); h.writeUInt16LE(channels, 22); h.writeUInt32LE(24000, 24); h.writeUInt32LE(24000 * channels * (bits / 8), 28);
    h.writeUInt16LE(channels * (bits / 8), 32); h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
    return Uint8Array.from(Buffer.concat([h, data]));
  };
  const pcm = Buffer.alloc(8); pcm.writeInt16LE(16384, 0); pcm.writeInt16LE(-16384, 2); pcm.writeInt16LE(32767, 4); pcm.writeInt16LE(32767, 6);
  const a = wavToChunk(wav(1, 16, 2, pcm)); // two stereo frames: (0.5, -0.5) mixes to 0, (1, 1) stays about 1
  expect(a.rate).toBe(24000); expect(a.samples).toHaveLength(2);
  expect(a.samples[0]).toBeCloseTo(0, 3); expect(a.samples[1]).toBeCloseTo(1, 2);
  const f = Buffer.alloc(8); f.writeFloatLE(0.25, 0); f.writeFloatLE(-0.5, 4);
  const b = wavToChunk(wav(3, 32, 1, f));
  expect(Array.from(b.samples)).toEqual([0.25, -0.5]);
  expect(() => wavToChunk(wav(1, 8, 1, Buffer.alloc(4)))).toThrow(/cannot play/);
  expect(() => wavToChunk(new Uint8Array(10))).toThrow(/did not return a WAV/);
});

it('lists cloned voices from the server as voices, checks one exists before using it, and deletes one', async () => {
  const request = jest.fn()
    .mockResolvedValueOnce({ status: 200, json: [{ id: 'a', voice_type: 'cloned' }, { id: 'b', voice_type: 'preset' }, { id: 'c' }] })
    .mockResolvedValueOnce({ status: 200, json: {} }).mockResolvedValueOnce({ status: 404, json: { detail: 'Profile not found' } })
    .mockResolvedValueOnce({ status: 200, json: { ok: true } });
  host.atlasHost = { voice: { request, start: jest.fn(), stop: jest.fn() } };
  expect(isVoicebox(voiceboxVoiceId('a'))).toBe(true);
  expect(isVoicebox('kokoro-en')).toBe(false);
  expect((await installedVoicebox()).map((v) => v.id)).toEqual(['voicebox:a', 'voicebox:c']);
  request.mockReset();
  request.mockResolvedValueOnce({ status: 200, json: {} }).mockResolvedValueOnce({ status: 200, json: {} });
  await expect(loadVoicebox('voicebox:a')).resolves.toBeUndefined();
  request.mockReset();
  request.mockResolvedValueOnce({ status: 200, json: {} }).mockResolvedValueOnce({ status: 404, json: { detail: 'Profile not found' } });
  await expect(loadVoicebox('voicebox:gone')).rejects.toThrow(/Finding the voice failed \(404\): Profile not found/);
  request.mockReset(); request.mockResolvedValueOnce({ status: 200, json: {} });
  await removeVoicebox('voicebox:a');
  expect(request).toHaveBeenCalledWith({ method: 'DELETE', path: '/profiles/a' });
});

it('lists nothing when there is no host or the server is down', async () => {
  expect(await installedVoicebox()).toEqual([]);
  host.atlasHost = { voice: { request: jest.fn().mockRejectedValue(new Error('down')), start: jest.fn(), stop: jest.fn() } };
  expect(await installedVoicebox()).toEqual([]);
});
