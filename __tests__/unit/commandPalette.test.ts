import { cleanCommandRoutes, commandHits, recentCommand, toggleCommandRoute } from '../../src/search/commandPalette';
import { searchEverything, type SearchData } from '../../src/search/searchIndex';

describe('local command palette', () => {
  it('only retains valid unique static screen routes', () => {
    expect(cleanCommandRoutes(['TaskCenter','Chat','TaskCenter',null,'Artifacts'])).toEqual(['TaskCenter','Artifacts']);
    expect(toggleCommandRoute(['TaskCenter'],'TaskCenter')).toEqual([]);
    expect(recentCommand(['TaskCenter','Artifacts'],'Artifacts')).toEqual(['Artifacts','TaskCenter']);
    expect(commandHits('', ['Artifacts'], ['TaskCenter']).slice(0,2).map(h=>h.route)).toEqual(['Artifacts','TaskCenter']);
    expect(commandHits('> learning reliability',[],[]).some(h=>h.route==='LearningReliability')).toBe(true);
  });
  it('never searches a locked project chat or a protected blob', () => {
    const data: SearchData = {
      conversations:[
        {id:'a',title:'Secret',messages:[],projectId:'p'},
        {id:'b',title:'Secret',messages:[],protectedBlob:'locked'},
        {id:'c',title:'Secret',messages:[],projectId:'missing'},
        {id:'d',title:'Secret',messages:[]},
      ],
      projects:[{id:'p',name:'Private',description:'',pinVerifier:'x'}],models:[]
    };
    expect(searchEverything('secret',data).filter(h=>h.kind==='chat').map(h=>h.id)).toEqual(['d']);
  });
});