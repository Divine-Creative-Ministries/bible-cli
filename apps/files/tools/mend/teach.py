'''Step 3. Teach a small net how loud each part of the reader's top end is, from what's left below it.
It learns from healthy chapters, damaged on purpose in the ways the real ones are.'''
from voice import *
import random,time
from concurrent.futures import ThreadPoolExecutor
NF,HP=1024,256; WN=np.hanning(NF).astype(np.float32); wf=np.fft.rfftfreq(NF,1/SR)
IN=[0,100,200,300,400,500,650,800,1000,1200,1500,1800,2100,2500,2900,3300,3700,4100,4500,4900,5300,5800,6300,7000]
OUT=[4500,5000,5500,6000,6500,7000,7500,8000,8700,9500,10500,11500,12500,13500,14500,16000]
def lv(y,E):
    f=np.lib.stride_tricks.sliding_window_view(np.pad(y,(NF//2,NF)),NF)[::HP]*WN; P=np.abs(np.fft.rfft(f))**2
    return np.stack([10*np.log10(P[:,(wf>=a)&(wf<b)].mean(1)+1e-7) for a,b in zip(E,E[1:])],1).astype(np.float32)
NI={'fade':21,'hard':23}   # how much of the low end each kind can trust: up to 5.8k, 7k
class Net(torch.nn.Module):
    def __init__(s,n):
        super().__init__(); c=192; s.a=torch.nn.Conv1d(n+1,c,5,padding=2); s.b=torch.nn.ModuleList([torch.nn.Sequential(torch.nn.Conv1d(c,c,5,padding=2*k,dilation=k),torch.nn.GELU(),torch.nn.Conv1d(c,c,1)) for k in(1,2,4,1)]); s.o=torch.nn.Conv1d(c,len(OUT)-1,1)
    def forward(s,x):
        x=s.a(x)
        for b in s.b: x=x+b(torch.nn.functional.gelu(x))
        return s.o(torch.nn.functional.gelu(x))
def feats(m,kind):
    x=lv(m,IN)[:,:NI[kind]]; ref=np.percentile(x[:,2:12].mean(1),85); x=(x-ref)/20; return np.c_[x,np.full(len(x),1.)].T.astype(np.float32),ref
if __name__=='__main__':
    S=[s for s in json.load(open(W+'shape.json')) if s[2]-s[1]>5]; K=json.load(open(W+'keep.json')); names=[x[:-4] for x in open(W+'hays.txt').read().split() if x[:-4] not in K]
    rng=np.random.default_rng(7); pick=[names[i] for i in rng.permutation(len(names))[:176]]; test,learn=pick[12:26],pick[26:]   # the same test chapters as before, never learned from
    def dmg(s): return np.minimum(np.where(w0<3300,0,loss(read(f'{W}hays/{s[0]}.mp3')[int(s[1]*SR):int(s[2]*SR)])),0)
    with ThreadPoolExecutor(8) as ex: D=list(ex.map(dmg,S))
    C={'fade':[],'hard':[]}
    for d in D: C[plan(d)[0]].append(d)
    print({k:len(v) for k,v in C.items()}); np.savez(W+'curves.npz',fade=np.stack(C['fade']),hard=np.stack(C['hard']))
    def pair(a):
        n,kind,i=a; r=random.Random(f'{n}{kind}{i}'); y=read(f'{W}hays/{n}.mp3'); o=r.randrange(5,max(6,len(y)//SR-26)); y=y[o*SR:(o+24)*SR]; d=r.choice(C[kind]); h=conv(y,fir(np.maximum(d,-75))); dd=loss(h)
        if kind=='fade':
            lift=np.clip(-dd,0,16); lift[w0<3500]=0; lift[w0>6300]=lift[(w0<=6300)][-1]; m=conv(h,fir(lift))
        else: m=h
        x,ref=feats(m,kind); return x,((lv(y,OUT)-ref)/20).T
    for kind in('fade','hard'):
        with ThreadPoolExecutor(8) as ex: T=list(ex.map(pair,[(n,kind,i) for n in learn for i in range(3)])); V=list(ex.map(pair,[(n,kind,0) for n in test]))
        X=torch.tensor(np.stack([t[0] for t in T])).to(dev); Y=torch.tensor(np.stack([t[1] for t in T])).to(dev); Xv=torch.tensor(np.stack([t[0] for t in V])).to(dev); Yv=torch.tensor(np.stack([t[1] for t in V])).to(dev)
        net=Net(NI[kind]).to(dev); opt=torch.optim.AdamW(net.parameters(),1e-3,weight_decay=1e-2); N=3000; sch=torch.optim.lr_scheduler.OneCycleLR(opt,2e-3,N); t=time.time()
        for it in range(N):
            j=torch.randint(0,len(X),(24,)); s=int(torch.randint(0,X.shape[2]-300,(1,))); l=(net(X[j,:,s:s+300])-Y[j,:,s:s+300]).abs().mean(); opt.zero_grad(); l.backward(); opt.step(); sch.step()
            if it%1000==999:
                with torch.no_grad(): print(kind,it+1,'learned',round(l.item()*20,2),'dB, unseen chapters',round((net(Xv)-Yv).abs().mean().item()*20,2),'dB',round(time.time()-t),'s',flush=True)
        torch.save(net.state_dict(),f'{W}top-{kind}.pt')
