'''Step 5. Mend every stretch and write the chapters to mended/. Name some chapters to do only those.'''
from score import *
S=json.load(open(W+'shape.json')); adj=json.load(open(W+'adj.json')); OUTD=W+'mended'; os.makedirs(OUTD,exist_ok=True)
by={}
for n,a,b,fc in S: by.setdefault(n,[]).append((a,b))
def edges(y,a,b):
    "the damage starts where the faint hiss at the top stops, and ends where it comes back"
    H=256; s0=max(0,int((a-2.5)*SR)); s1=min(len(y),int((b+2.5)*SR)); z=y[s0:s1]; f=np.lib.stride_tricks.sliding_window_view(np.pad(z,(NF//2,NF)),NF)[::H]*WN; P=np.abs(np.fft.rfft(f))**2
    top=10*np.log10(P[:,(wf>9500)&(wf<13000)].mean(1)+1e-12); t=lambda s:int((s*SR-s0)/H)
    i0,i1=max(0,t(a)),min(len(top)-1,t(b)); c=(i0+i1)//2; q=slice(i0+int(.2*(i1-i0)),i1-int(.2*(i1-i0))+1); lo=np.median(top[q])
    out=np.r_[top[:max(1,i0-int(.6*SR/H))],top[i1+int(.6*SR/H):]]; hiss=np.percentile(out,20) if len(out)>40 else lo+30; bright=top>lo+.6*max(hiss-lo,12)
    # it has to stay: a click or an s that leaks through doesn't count
    n=48; run=np.convolve(bright,np.ones(n),'full'); before=run[:len(bright)]>=.9*n; after=run[n-1:n-1+len(bright)]>=.9*n; lim=int(1.2*SR/H)
    L=[i for i in np.where(before&bright)[0] if i<=i0+lim and i<c]; R=[i for i in np.where(after&bright)[0] if i>=i1-lim and i>c]
    A=L[-1]+2 if L else 0; B=R[0]-2 if R else len(top)-1
    return s0+A*H,min(len(y),s0+B*H),bool(L) or s0==0,bool(R) or s1==len(y)
def healthy(y,n):
    ok=np.ones(len(y),bool)
    for a,b in by[n]: ok[max(0,int((a-.8)*SR)):int((b+.8)*SR)]=False
    return y[ok]
def tone(z,h):
    "what it takes to give this passage the tone and loudness of the rest of its chapter; short ones are trusted less"
    def s(v):
        f=np.lib.stride_tricks.sliding_window_view(v,1024)[::512]*np.hanning(1024).astype(np.float32); P=np.abs(np.fft.rfft(f))**2; e=P[:,3:80].sum(1); return P[e>np.percentile(e,92)/100].mean(0)
    d=10*np.log10(s(h)/s(z)); k=np.array([max(2,int(.12*i)) for i in range(513)]); d=np.array([d[max(0,i-j):i+j+1].mean() for i,j in enumerate(k)]); d[w0<120]=d[(w0>=120)][0]
    t=len(z)/SR; return np.clip(d,-16,8)*t/(t+1.5)
def hushof(y,n):
    "how quiet his top end is between words, where the chapter is healthy"
    P,v=lv(y,OUT),lv(y,[100,4000])[:,0]; ok=np.ones(len(v),bool)
    for a,b in by[n]: ok[int((a-.8)*SR/HP):int((b+.8)*SR/HP)]=False
    q=ok&(v<np.percentile(v,95)-32)&(P.mean(1)>-60)   # -60 is digital silence
    q0=ok&(v<np.percentile(v,95)-32)
    if q0.sum()<80: return None
    return np.median(P[q0],0)
def chapter(n):
    y=read(f'{W}hays/{n}.mp3'); x=y.copy(); log=[]; hush=hushof(y,n); H=healthy(y,n); H=H if len(H)>25*SR else None
    for a,b in by[n]:
        i,j,l,r=edges(y,a,b); 
        if j-i<SR: log.append((n,a,b,'too short after trimming')); continue
        p=int(.75*SR); u,v=max(0,i-p),min(len(y),j+p)
        # the damaged part alone, so nothing healthy sways it; quiet padding for the edges
        seg=np.zeros(v-u,np.float32); seg[i-u:j-u]=y[i:j]; k=min(441,(j-i)//4); ramp=np.linspace(0,1,k,dtype=np.float32); seg[i-u:i-u+k]*=ramp; seg[j-u-k:j-u]*=ramp[::-1]
        d=np.minimum(loss(y[i:j]),0); d[w0<3300]=0; kind,fc=plan(d); m,g,lo=raw(seg,d,kind,fc); g0=g; g,_=shaped(m,g0,kind,np.array(adj[kind]),hush); z=join(m,g,fc,np.zeros(513)); eq=np.zeros(513)
        if H is not None:
            eq=tone(z[i-u:j-u],H)
            # again, allowing for what the tone will do to the hush between words
            if hush is not None: g,_=shaped(m,g0,kind,np.array(adj[kind]),hush-np.interp(CEN,w0,eq)); z=join(m,g,fc,np.zeros(513)); eq=tone(z[i-u:j-u],H)
            z=conv(z,fir(eq))
        mix=np.zeros(v-u,np.float32); mix[i-u:j-u]=1; mix[i-u:i-u+k]=ramp; mix[j-u-k:j-u]=ramp[::-1]; full=x[u:v]*(1-mix)+z*1.0
        x[u:v]=np.where(mix>0,full,x[u:v]); log.append((n,round(i/SR,2),round(j/SR,2),kind,round(fc),bool(l),bool(r),round(float(eq[(w0>300)&(w0<3000)].mean()),1),round(float(eq[(w0>4000)&(w0<7000)].mean()),1),round(float(eq[(w0>9000)&(w0<13000)].mean()),1)))
    return y,x,log
def save(n,x):
    pk=np.abs(x).max(); x=x/pk*.999 if pk>.999 else x
    subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-i',f'{W}hays/{n}.mp3','-map','0:a','-map_metadata','1','-c:a','libmp3lame','-q:a','2','-id3v2_version','3',f'{OUTD}/{n}.mp3'],input=x.astype(np.float32).tobytes(),check=True); return pk
if __name__=='__main__':
    want=sys.argv[1:] or sorted(by); al=[]
    for c,n in enumerate(want):
        y,x,log=chapter(n); pk=save(n,x); al+=log
        if len(want)<6: print(log,'peak',round(float(pk),3))
        elif c%20==0: print(c,n,log[0],flush=True)
    json.dump(al,open(W+('log.json' if not sys.argv[1:] else 'log-some.json'),'w'),default=float)
    if len(want)>6: print('done',len(want),'chapters',len(al),'stretches')
