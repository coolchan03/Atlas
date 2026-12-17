const {Resvg}=require('@resvg/resvg-js');const fs=require('fs');
const [,,inp,out,w]=process.argv;
const r=new Resvg(fs.readFileSync(inp,'utf8'),{fitTo:{mode:'width',value:+w},background:'rgba(0,0,0,0)'});
fs.writeFileSync(out,r.render().asPng());
