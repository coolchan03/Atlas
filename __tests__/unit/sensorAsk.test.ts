import {
  buildSensorAskContext, buildSensorAskPrompt, describeSensorAskContext, DEFAULT_SENSOR_QUESTION,
  SENSOR_ASK_SYSTEM,
} from '../../src/sensors/sensorAsk';

const units = { imperial: false, temp: 'c' as const };
const sensors = [
  { type: 5, name: 'Light sensor', stringType: 'android.sensor.light' },
  { type: 6, name: 'Barometer', stringType: 'android.sensor.pressure' },
  { type: 1, name: 'Accelerometer', stringType: 'android.sensor.accelerometer' },
];

describe('sensor ask context', () => {
  it('includes recent readings, GPS, pressure height and battery temperature without coordinates', () => {
    const context = buildSensorAskContext({
      sensors,
      values: { 5: [120], 6: [1011.5], 1: [0.1, 0.2, 9.8] },
      history: {
        5: [[100], [110], [120]],
        6: [[1013.2], [1012.8], [1011.5]],
        1: [[0, 0, 9.8], [0.1, 0, 9.8], [0.1, 0.2, 9.8]],
      },
      fix: { altitude: 120, speed: 5, accuracy: 8 },
      batteryTempC: 31,
      units,
    }, { maxPoints: 3 });

    expect(context.hasData).toBe(true);
    expect(context.sensorCount).toBe(3);
    expect(context.pointCount).toBe(9);
    expect(context.maxPoints).toBe(3);
    expect(context.seconds).toBe(1);
    expect(context.hasGps).toBe(true);
    expect(context.hasBattery).toBe(true);
    expect(context.pressureAltitudeM).not.toBeNull();
    expect(context.text).toContain('Up to 3 recent readings per sensor, one every 0.5 s (about 1 s)');
    expect(context.text).toContain('- Air pressure: latest 1011.5 hPa; last 3 readings: 1013.2, 1012.8, 1011.5 hPa');
    expect(context.text).toContain('- Light: latest 120 lux; last 3 readings: 100, 110, 120 lux');
    expect(context.text).toContain('- Accelerometer: latest 9.8 m/s²; last 3 readings: 0/0/9.8, 0.1/0/9.8, 0.1/0.2/9.8 (x/y/z per reading) m/s²');
    expect(context.text).toContain('- GPS: height 120 m; speed 18 km/h; accuracy ±8 m. Exact coordinates are not included.');
    expect(context.text).toMatch(/Air pressure height estimate: \d+ m above sea level \(rough; from 1011\.5 hPa\)/);
    expect(context.text).toContain('- Battery temperature: 31°C.');
    expect(context.text).not.toMatch(/latitude|longitude|\blat\b|\blon\b/i);

    const summary = describeSensorAskContext(context);
    expect(summary).toContain('3 sensors with up to the last 3 readings each (about 1 s)');
    expect(summary).toContain('GPS height, speed and accuracy');
    expect(summary).toContain('pressure height estimate');
    expect(summary).toContain('battery temperature');
    expect(summary).toContain('Your exact coordinates are not sent.');
  });

  it('shows an honest waiting state when nothing has reported', () => {
    const context = buildSensorAskContext({ sensors: [], values: {}, history: {}, fix: null, batteryTempC: null, units });
    expect(context.hasData).toBe(false);
    expect(context.text).toBe('');
    expect(context.sensorCount).toBe(0);
    expect(describeSensorAskContext(context)).toMatch(/^Waiting for sensor readings/);
  });

  it('uses the person’s units for GPS, temperature and temperature history', () => {
    const context = buildSensorAskContext({
      sensors: [{ type: 13, name: 'Air temperature' }, { type: 6, name: 'Barometer' }],
      values: { 13: [30], 6: [1013.25] },
      history: { 13: [[10], [20], [30]], 6: [[1015], [1013.25]] },
      fix: { altitude: 30, speed: 1, accuracy: 5 },
      batteryTempC: 30,
      units: { imperial: true, temp: 'f' },
    }, { maxPoints: 3 });
    expect(context.text).toMatch(/GPS: height \d+ ft/);
    expect(context.text).toContain('Air temperature: latest 86°F; last 3 readings: 50, 68, 86 °F');
    expect(context.text).toContain('- Battery temperature: 86°F.');
    expect(context.text).toMatch(/Air pressure height estimate: 0 ft above sea level/);
  });

  it('keeps only the newest readings and never exceeds the size cap', () => {
    const many = Array.from({ length: 20 }, (_, i) => [1000 + i]);
    const context = buildSensorAskContext({
      sensors: [{ type: 6, name: 'Barometer' }, { type: 5, name: 'Light sensor' }, { type: 12, name: 'Humidity' }],
      values: { 6: [1019], 5: [300], 12: [55] },
      history: { 6: many, 5: many.map(([v]) => [v]), 12: many.map(([v]) => [v]) },
      fix: null, batteryTempC: null, units,
    });
    expect(context.maxPoints).toBe(10);
    expect(context.pointCount).toBe(30);
    expect(context.text).not.toContain('1000');
    expect(context.text).toContain('1019');

    const small = buildSensorAskContext({
      sensors: [{ type: 6, name: 'Barometer' }, { type: 5, name: 'Light sensor' }, { type: 12, name: 'Humidity' }],
      values: { 6: [1019], 5: [300], 12: [55] },
      history: { 6: many, 5: many.map(([v]) => [v]), 12: many.map(([v]) => [v]) },
      fix: { altitude: 20, speed: 0, accuracy: 4 }, batteryTempC: 25, units,
    }, { maxChars: 500 });
    expect(small.text.length).toBeLessThanOrEqual(500);
    expect(small.hasData).toBe(true);
    expect(small.sensorCount).toBeGreaterThanOrEqual(1);
  });

  it('builds a grounded prompt with the context and the question', () => {
    const custom = buildSensorAskPrompt('Why is pressure dropping?', 'CONTEXT LINE');
    expect(custom.system).toBe(SENSOR_ASK_SYSTEM);
    expect(custom.system).toContain('ONLY from the sensor data');
    expect(custom.system).toContain('Never invent');
    expect(custom.system).toContain('ask a short clarifying question');
    expect(custom.user).toContain('CONTEXT LINE');
    expect(custom.user).toContain('Question: Why is pressure dropping?');
    expect(custom.user).toContain('only the readings above');

    const fallback = buildSensorAskPrompt('   ', 'DATA');
    expect(fallback.user).toContain(`Question: ${DEFAULT_SENSOR_QUESTION}`);
    const empty = buildSensorAskPrompt('Anything?', '');
    expect(empty.user).toContain('No readings are available.');
  });
});
