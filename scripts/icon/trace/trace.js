const potrace=require('potrace');
potrace.trace('markg.png',{threshold:135,turdSize:20,optTolerance:1,alphaMax:1,color:'#000'},(e,svg)=>{if(e)throw e;require('fs').writeFileSync('mark.svg',svg);console.log(svg.length)});
