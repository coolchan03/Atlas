import {rankEmbeddingPages,rankEmbeddingRows,type PageRow} from '../../../../src/services/rag/semanticPaging';
const rows=Array.from({length:399},(_,i):PageRow=>({scanId:i+1,chunk_rowid:i+1,doc_id:1,name:'book',content:String(i),position:i,embedding:i===398?[1,0]:[0.1,1]}));
test('reads all bounded pages and returns a match near the end',async()=>{
 const sizes:number[]=[];
 const best=await rankEmbeddingPages({query:[1,0],limit:4,page:(after,n)=>{sizes.push(n);return rows.slice(after,after+n);},stillValid:()=>true,yieldControl:async()=>{}});
 expect(sizes).toEqual([128,128,128,128]);
 expect(best).toEqual(rankEmbeddingRows(rows,[1,0],{limit:4}));
 expect(best[0].position).toBe(398);
});
test('refuses stale or malformed pagination and skips incompatible embeddings',async()=>{
 let valid=true;
 await expect(rankEmbeddingPages({query:[1,0],limit:2,page:(a,n)=>rows.slice(a,a+n),stillValid:()=>valid,yieldControl:async()=>{valid=false;}})).rejects.toThrow('changed');
 await expect(rankEmbeddingPages({query:[1,0],limit:2,page:()=>[{...rows[0],scanId:0}],stillValid:()=>true})).rejects.toThrow('order');
 expect(rankEmbeddingRows([{...rows[0],embedding:[1]},{...rows[1],embedding:[0,0]},rows[398]],[1,0],{limit:3})).toHaveLength(1);
});
