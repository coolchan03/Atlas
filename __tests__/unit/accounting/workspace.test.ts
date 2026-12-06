import { addCompany, addLedgerAccount, companyBook, installBook, installEditedBook, loadAccounting, rememberRules, scopeFor, useAccounting } from '../../../src/accounting/workspace';
import { accountant } from '../../../src/workflows/accountant';
import { advance, answer, newRun } from '../../../src/workflows/engine';

const mockVault = new Map<string, string>();
jest.mock('../../../src/accounting/vault', () => ({
  readVault: async (key: string) => mockVault.get(key) ?? null,
  writeVault: async (key: string, value: string) => { mockVault.set(key, value); },
  removeVault: async (key: string) => { mockVault.delete(key); },
}));
beforeEach(async () => {
  mockVault.clear();
  useAccounting.setState({ companies: [], status: 'idle' });
  await loadAccounting();
});
test('keeps company and account categorization rules isolated, including after hydration', async () => {
  const a = await addCompany('Company A'), b = await addCompany('Company B');
  const first = await addLedgerAccount(a, { name: 'Checking', type: 'BANK', commodity: 'USD' });
  const second = await addLedgerAccount(a, { name: 'Savings', type: 'BANK', commodity: 'USD' });
  const third = await addLedgerAccount(b, { name: 'Checking', type: 'BANK', commodity: 'USD' });
  await rememberRules(scopeFor(a, first).scope, { store: 'Software' });
  expect(scopeFor(a, first).rules).toEqual({ store: 'Software' });
  expect(scopeFor(a, second).rules).toEqual({});
  expect(scopeFor(b, third).rules).toEqual({});
  expect(() => scopeFor(b, first)).toThrow('belonging');
  useAccounting.setState({ companies: [], status: 'idle' });
  await loadAccounting();
  expect(scopeFor(a, first).rules).toEqual({ store: 'Software' });
});
test('scoped statement jobs require review of new suggestions rather than accepting AI confidence', async () => {
  const c = await addCompany('Test company');
  const a = await addLedgerAccount(c, { name: 'Checking', type: 'BANK', commodity: 'USD' });
  const scoped = scopeFor(c, a);
  const ask = jest.fn(async () => '[{"n":1,"category":"Software","sure":true}]');
  const run = await advance(accountant, newRun(accountant, 'test', { text: 'Beginning balance 100.00\n01/02 STORE -10.00\nEnding balance 90.00', year: 2026, ...scoped }), { ask });
  expect(run.waiting?.kind).toBe('ask');
  expect(run.waiting?.questions).toHaveLength(1);
  expect(() => answer(accountant, run, { answers: {}, deps: { ask } })).toThrow('Confirm every');
  const next = await answer(accountant, run, { answers: { '0': 'Software' }, deps: { ask } });
  expect(next.waiting?.kind).toBe('confirm');
  expect(next.ctx.taughtRules).toEqual({ store: 'Software' });
  expect(scopeFor(c, a).rules).toEqual({});
});

function importedBook(description:string,rootId='00000000000000000000000000000001'){
  const bank='00000000000000000000000000000002',expense='00000000000000000000000000000003',currency='CURRENCY:USD';
  return JSON.stringify({format:'xml',rootId,templateRootId:'',accounts:[
    {id:rootId,type:'ROOT',name:'Root',parentId:'',commodity:''},
    {id:bank,type:'BANK',name:'Bank',parentId:rootId,commodity:currency},
    {id:expense,type:'EXPENSE',name:'Expense',parentId:rootId,commodity:currency}
  ],transactions:[{id:'00000000000000000000000000000010',date:'2026-12-01',description,currency,splits:[
    {id:'00000000000000000000000000000011',accountId:bank,value:'-10/1',quantity:'-10/1',memo:'',reconciled:'n'},
    {id:'00000000000000000000000000000012',accountId:expense,value:'10/1',quantity:'10/1',memo:'',reconciled:'n'}
  ]}]});
}
test('a confirmed saved copy replaces only its matching company reporting snapshot',async()=>{
  const c=await addCompany('Company'),manual=await addLedgerAccount(c,{name:'Cash drawer',type:'CASH',commodity:'USD'});
  await installBook(c,importedBook('Original'),'original.gnucash');
  const original=useAccounting.getState().companies.find(x=>x.id===c)!;
  const imported=original.accounts.find(x=>x.imported)!;
  await rememberRules(scopeFor(c,imported.id).scope,{store:'Supplies'});
  await rememberRules(scopeFor(c,manual).scope,{cash:'Sales'});
  const updated=await installEditedBook(c,original.book!,{raw:importedBook('Corrected'),name:'copy.gnucash'});
  expect(updated.transactions[0].description).toBe('Corrected');
  expect((await companyBook(c)).transactions[0].description).toBe('Corrected');
  expect(scopeFor(c,imported.id).rules).toEqual({store:'Supplies'});
  expect(scopeFor(c,manual).rules).toEqual({cash:'Sales'});
  expect(mockVault.has(original.book!.key)).toBe(false);
  const current=useAccounting.getState().companies.find(x=>x.id===c)!.book!;
  await expect(installEditedBook(c,original.book!,{raw:importedBook('Stale'),name:'stale.gnucash'})).rejects.toThrow('company book changed');
  await expect(installEditedBook(c,current,{raw:importedBook('Foreign','00000000000000000000000000000009'),name:'foreign.gnucash'})).rejects.toThrow('company book changed');
  expect((await companyBook(c)).transactions[0].description).toBe('Corrected');
});
