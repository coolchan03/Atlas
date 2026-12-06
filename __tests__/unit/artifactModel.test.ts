import { appendRevision, artifactFileName, hydrateArtifacts, validateArtifactInput, type Artifact } from '../../src/artifacts/model';

const a:Artifact={id:'a',title:'Draft',format:'markdown',revisions:[{id:'v1',text:'first',createdAt:1}]};
it('creates immutable versions and rejects stale edits',()=>{
  const next=appendRevision(a,'v1',{id:'v2',text:'second',createdAt:2,title:'Draft'});
  expect(a.revisions).toHaveLength(1);
  expect(next.revisions.map(v=>v.text)).toEqual(['first','second']);
  expect(()=>appendRevision(next,'v1',{id:'v3',text:'third',createdAt:3,title:'Draft'})).toThrow(/changed/);
});
it('validates titles, formats, stored data, and filesystem names',()=>{
  expect(()=>validateArtifactInput({title:'',format:'markdown',text:'draft'})).toThrow();
  expect(()=>validateArtifactInput({title:'X',format:'markdown',text:' '})).toThrow();
  expect(hydrateArtifacts([a,a,null,{id:'x',revisions:[]}])).toEqual([a]);
  expect(artifactFileName('../a:b','docx','v1')).toBe('_a_b-v1.docx');
});