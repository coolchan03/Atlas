import re,sys,json
src=open('mark.svg').read()
W,H=map(float,re.search(r'viewBox="0 0 (\S+) (\S+)"',src).groups())
d=re.search(r' d="([^"]*)"',src).group(1)
def xform(d,s,tx,ty,prec=2):
    out=[];i=0
    toks=re.findall(r'[MCLZ]|-?\d+(?:\.\d+)?',d)
    nums=[]
    res=[]
    k=0
    for t in toks:
        if t in 'MCLZ': res.append(t);k=0
        else:
            v=float(t)*s+(tx if k%2==0 else ty);k+=1
            res.append(f'{v:.{prec}f}'.rstrip('0').rstrip('.'))
    s=' '.join(res)
    return s
# mark box: in 108 viewport, fit height 60 centred (adaptive safe zone 66 circle)
def fit(box,size,prec):
    s=size/max(W,H)
    tx=(box-W*s)/2; ty=(box-H*s)/2
    return xform(d,s,tx,ty,prec)
json.dump({'w':W,'h':H,'launcher':fit(108,58,2),'unit':fit(100,100,1)},open('paths.json','w'))
print(len(fit(108,58,2)),len(fit(100,100,1)))
