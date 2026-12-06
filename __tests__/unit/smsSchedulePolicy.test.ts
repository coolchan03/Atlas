import {parseSmsSchedule,validSmsNumber} from '../../src/schedule/smsPolicy';
it('accepts explicit local dates only and rejects rolled-over dates',()=>{
  const now=new Date(2026,11,1,9).getTime();
  expect(parseSmsSchedule('2026-12-02 14:30',now)).toBe(new Date(2026,11,2,14,30).getTime());
  expect(parseSmsSchedule('2026-12-32 14:30',now)).toBeNull();
  expect(parseSmsSchedule('2026-12-01 08:30',now)).toBeNull();
});
it('requires explicit international numbers',()=>{
  expect(validSmsNumber('+15551234567')).toBe(true);
  expect(validSmsNumber('5551234567')).toBe(false);
  expect(validSmsNumber('+1;2')).toBe(false);
});
