import {missingTierSubjects} from '../../src/atlasTools/emergencyTiers';
it('does not describe incomplete releases as complete emergency tiers',()=>{
  const packs=['01','02','06'].map(s=>({name:`${s}_Pack.zip`}));
  expect(missingTierSubjects('small',packs)).toEqual([]);
  expect(missingTierSubjects('medium',packs)).toEqual(['03','04']);
  expect(missingTierSubjects('full',packs)).toEqual(['03','04','05','07','08','09','90']);
});
