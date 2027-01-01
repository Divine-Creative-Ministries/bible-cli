'''Step 4. The repair itself, scored on healthy chapters it never learned from. Writes adj.json.'''
from teach import *
nets2={}
def topnet(k):
    if k not in nets2: n=Net(NI[k]); n.load_state_dict(torch.load(f'{W}top-{k}.pt',weights_only=True)); nets2[k]=n.eval()
    return nets2[k]
CEN=np.array([(a+b)/2 for a,b in zip(OUT,OUT[1:])])
def shaped(m,g,kind,adj=None,hush=None):
    "the model's fine detail, at the loudness his own voice would have in each band and moment"
    x,ref=feats(m,kind)
    with torch.no_grad(): want=topnet(kind)(torch.tensor(x)[None])[0].numpy().T*20+ref
    if adj is not None: want=want+adj
    if hush is not None:
        # between words, as quiet as the rest of this chapter
        v=lv(m,[100,4000])[:,0]; live=v>v.max()-75; q=live&(v<np.percentile(v[live],95)-32)
        if q.sum()>20: wp=np.median(want[q],0); want=want+np.clip(hush-wp,-30,8)*np.clip((wp+16-want)/12,0,1)
    F=np.fft.rfft(np.lib.stride_tricks.sliding_window_view(np.pad(g,(NF//2,NF)),NF)[::HP]*WN); have=np.stack([10*np.log10((np.abs(F[:,(wf>=a)&(wf<b)])**2).mean(1)+1e-7) for a,b in zip(OUT,OUT[1:])],1)
    k=min(len(want),len(have)); gain=np.clip(want[:k]-have[:k],-40,30); full=np.stack([np.interp(wf,CEN,r) for r in gain]); G=F[:k]*10**(full/20)
    y=np.zeros(k*HP+NF,np.float32); nrm=np.zeros_like(y); fr=np.fft.irfft(G,NF).astype(np.float32)*WN
    for i in range(k): y[i*HP:i*HP+NF]+=fr[i]; nrm[i*HP:i*HP+NF]+=WN**2
    y=y/np.maximum(nrm,1e-3); return np.pad(y[NF//2:],(0,len(g)))[:len(g)].astype(np.float32),want
def repair(y,adj=None):
    d=np.minimum(loss(y),0); d[w0<3300]=0; kind,fc=plan(d); m,g,lo=raw(y,d,kind,fc); g,_=shaped(m,g,kind,adj and np.array(adj[kind])); return join(m,g,fc,np.zeros(513)),kind,fc
if __name__=='__main__':
    K=json.load(open(W+'keep.json')); names=[x[:-4] for x in open(W+'hays.txt').read().split() if x[:-4] not in K]
    rng=np.random.default_rng(7); test=[names[i] for i in rng.permutation(len(names))[:26]][12:]; learn=[names[i] for i in np.random.default_rng(7).permutation(len(names))[:12]]
    C=np.load(W+'curves.npz'); BB=[(5000,6500),(6500,8000),(8000,10000),(10000,12500),(12500,15500)]
    F=lambda z:np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(z,1024)[::512]*np.hanning(1024).astype(np.float32)))**2; lev=lambda P,a,b:10*np.log10(P[:,(w0>=a)&(w0<b)].mean(1)+1e-7)
    adj={}
    for kind in('fade','hard'):
        # average loudness in each band, set on chapters used for nothing else
        r=np.random.default_rng(3); dif=[]
        for n in learn:
            y=read(f'{W}hays/{n}.mp3')[SR*10:SR*40]; h=conv(y,fir(np.maximum(C[kind][r.integers(len(C[kind]))],-75))); x,_,_=repair(h); A,R=lv(y,OUT),lv(x,OUT); k=min(len(A),len(R)); e=lv(y,[100,4000])[:k,0]; s=e>np.percentile(e,90)-30
            dif.append([10*np.log10((10**(A[:k][s][:,i]/10)).mean()/(10**(R[:k][s][:,i]/10)).mean()) for i in range(len(OUT)-1)])
        a=np.clip(np.median(dif,0),-3,6); adj[kind]=a.tolist(); print(kind,'level adjust',a.round(1))
        res=[]
        for n in test:
            y=read(f'{W}hays/{n}.mp3')[SR*10:SR*45]; h=conv(y,fir(np.maximum(C[kind][r.integers(len(C[kind]))],-75))); x,_,_=repair(h,adj); A,H,R=F(y),F(h),F(x); e=A[:,3:80].sum(1); s=e>np.percentile(e,90)/1000; A,H,R=A[s],H[s],R[s]
            res.append([[np.sqrt(np.mean((lev(A,*b)-lev(X,*b))**2)),np.mean(lev(X,*b)-lev(A,*b)),np.corrcoef(lev(A,*b),lev(X,*b))[0,1]] for X in(H,R) for b in BB])
        q=np.mean(res,0).reshape(2,len(BB),3); print(kind)
        for t,x in zip(('damaged','repaired'),q): print(f'   {t:9}','off by dB',x[:,0].round(1),'level',x[:,1].round(1),'follows',x[:,2].round(2))
    json.dump(adj,open(W+'adj.json','w'))
