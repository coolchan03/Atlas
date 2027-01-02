import {automaticBackupDue,nextAutomaticBackupAt,type BackupSchedule} from '../../src/atlasTools/automaticBackupPolicy';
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
  expect(nextAutomaticBackupAt({...base,enabled:false},2*day)).toBeNull();
  expect(nextAutomaticBackupAt({...base,uri:'file:///etc'},2*day)).toBeNull();
});
it('gives the next automatic backup time from setup or the last success',()=>{
  expect(nextAutomaticBackupAt(base,2*day)).toBe(8*day);
  expect(nextAutomaticBackupAt({...base,lastSuccess:5*day},6*day)).toBe(12*day);
});
