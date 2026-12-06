import {automaticBackupDue,type BackupSchedule} from '../../src/atlasTools/automaticBackupPolicy';
const day=86400000;
const base:BackupSchedule={enabled:true,uri:'content://example/tree/folder',intervalDays:7,configuredAt:day,lastSuccess:0,lastAttempt:0};
it('waits for the interval and retries no more than every fifteen minutes',()=>{
  expect(automaticBackupDue(base,8*day-1)).toBe(false);
  expect(automaticBackupDue(base,8*day)).toBe(true);
  expect(automaticBackupDue({...base,lastAttempt:8*day},8*day+1000)).toBe(false);
  expect(automaticBackupDue({...base,lastSuccess:8*day},9*day)).toBe(false);
});
it('rejects disabled, malformed and non-provider schedules',()=>{
  expect(automaticBackupDue({...base,enabled:false},9*day)).toBe(false);
  expect(automaticBackupDue({...base,uri:'file:///etc'},9*day)).toBe(false);
});
