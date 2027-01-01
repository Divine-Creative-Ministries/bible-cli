'''Step 6. Do the mended parts now sit like the healthy parts of the same chapter?'''
from mend import *
want=sys.argv[1:] or sorted(by); rows=[]
for n in want:
    y=read(f'{W}hays/{n}.mp3'); x=read(f'{OUTD}/{n}.mp3'); k=min(len(x),len(y)); 
    c=np.correlate(x[SR:SR*3],y[SR+200:SR*3-200],'valid'); off=int(np.argmax(c))-200
    v=lv(y,[100,4000])[:,0]; ok=np.ones(len(v),bool); bad=~ok
    for a,b in by[n]: ok[int((a-.8)*SR/HP):int((b+.8)*SR/HP)]=False; bad[int((a+.3)*SR/HP):int((b-.3)*SR/HP)]=True
    A=lv(x,[6500,9000,13000]); B=lv(y,[6500,9000,13000]); p95=np.percentile(v,95); sp=v>p95-14; qu=v<p95-32; m=min(len(A),len(v)); ok,bad,sp,qu=ok[:m],bad[:m],sp[:m],qu[:m]
    f=lambda P,s:10*np.log10((10**(P[:m][s]/10)).mean(0)) if s.sum()>40 else np.full(2,np.nan); g=lambda P,s:np.median(P[:m][s],0) if s.sum()>40 else np.full(2,np.nan)
    rows.append((n,off,abs(len(x)-len(y))/SR,*(f(B,bad&sp)-f(B,ok&sp)),*(f(A,bad&sp)-f(B,ok&sp)),*(g(A,bad&qu)-g(B,ok&qu))))
R=np.array([r[1:] for r in rows],float); q=lambda c:np.nanpercentile(R[:,c],[5,50,95]).round(1)
print('chapters',len(rows),'| shift in samples, worst',np.abs(R[:,0]).max(),'| length change, worst s',R[:,1].max().round(3))
for t,k in (('fade',0),('hard',1)):
    j=[i for i,r in enumerate(rows) if (max(s[3] for s in S if s[0]==r[0])>6500)==bool(k)]; print(t,len(j),'chapters, 9-13k now',np.nanpercentile(R[j,5],[5,50,95]).round(1),'6.5-9k now',np.nanpercentile(R[j,4],[5,50,95]).round(1)) if j else None
print('while speaking, against healthy speech in the chapter (5th, middle, 95th): 6.5-9k was',q(2),'now',q(4),'| 9-13k was',q(3),'now',q(5)); print('between words: 6.5-9k',q(6),'9-13k',q(7))
for r in sorted(rows,key=lambda r:-np.nan_to_num(abs(r[6])))[:8]: print('  ',r[0],np.round(r[3:9],1))
