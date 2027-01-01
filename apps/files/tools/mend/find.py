'''Step 2. Find where the top of the sound is missing: two tests that have to agree, so a quiet phrase
with no "s" in it isn't taken for damage. Writes keep.json (where) and shape.json (where, and how).'''
import glob,sys,json,subprocess,numpy as np
import os
W=os.environ['MEND_WORK'].rstrip('/')+'/'   # where the recordings and everything made from them go

D=W+'hays'; HOP=1024/44100; SR=44100

def drops():
    "test one: over three seconds of speech, how steeply the sound falls away"
    W3=int(3/HOP); H=int(.5/HOP); out=[]
    for f in sorted(glob.glob(D+'-n/*.npy')):
        b=np.load(f); sp=10*np.log10((10**(b[:,:5]/10)).mean(1)); on=sp>np.percentile(sp,90)-25; n=os.path.basename(f)[:-8]
        for i in range(0,max(1,len(b)-W3//2),H):
            s=slice(i,i+W3); k=on[s]
            if k.sum()<20: continue
            q=np.percentile(b[s][k],90,axis=0)
            if q[3]-q[5]>24 or q[4]-q[7]>27 or q[7]-q[9]>47:
                t=i*HOP
                if out and out[-1][0]==n and t-out[-1][2]<=6: out[-1][2]=t+3
                else: out.append([n,t,t+3])
    return out

def absent():
    "test two: even the faint hiss above the cut is gone while he's speaking"
    new={}
    for f in sorted(glob.glob(D+'-n/*.npy')):
        b=np.load(f); sp=10*np.log10((10**(b[:,:5]/10)).mean(1)); on=sp>np.percentile(sp,90)-28; top=np.maximum(b[:,8],b[:,9]); n=len(b); Wn=int(1.5/HOP); idx=np.where(on)[0]; v=np.full(n,np.nan)
        for i in range(0,n,8):
            k=idx[(idx>=i-Wn//2)&(idx<i+Wn//2)]
            if len(k)>=12: v[i:i+8]=np.percentile(top[k],85)-np.percentile(sp[k],75)
        hit=np.where(np.nan_to_num(v,nan=0)<-75)[0]
        if not len(hit): continue
        g=[[hit[0],hit[0]]]
        for i in hit[1:]:
            if i-g[-1][1]<=int(1.6/HOP): g[-1][1]=i
            else: g.append([i,i])
        new[os.path.basename(f)[:-8]]=[(float(x*HOP),float(y*HOP)) for x,y in g if (y-x)*HOP>.4]
    return new

# Looked at by eye, along with every other one: these are healthy. The publisher wiped the background between words.
FINE={'BSB_01_Gen_011_H','BSB_09_1Sa_017_H','BSB_18_Job_038_H'}
one,two=drops(),absent()
K={n:[g for g in v if any(o[0]==n and o[1]<g[1] and o[2]>g[0] for o in one)] for n,v in two.items()}; K={n:v for n,v in K.items() if v and n not in FINE}
json.dump(K,open(W+'keep.json','w'))

def spec(y):
    f=np.lib.stride_tricks.sliding_window_view(y,1024)[::512]*np.hanning(1024).astype(np.float32); P=np.abs(np.fft.rfft(f))**2; e=P[:,3:80].sum(1); return P[e>np.percentile(e,90)/300].mean(0)
w=np.fft.rfftfreq(1024,1/SR); mid=(w>300)&(w<3000)
def rd(n,s,d): return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-ss',str(s),'-t',str(d),'-i',f'{D}/{n}.mp3','-ac','1','-ar','44100','-f','f32le','-'],capture_output=True).stdout,np.float32)
names=[os.path.basename(f)[:-8] for f in sorted(glob.glob(D+'-n/*.npy'))]; names=[n for n in names if n not in K]
good=np.mean([(lambda p:p/p[mid].mean())(spec(rd(n,15,40))) for n in np.random.default_rng(0).permutation(names)[:80]],0); np.save(W+'good.npy',good)
out=[]
for n,g in K.items():
    for a,b in g:
        if b-a<1.8: continue
        p=spec(rd(n,a+.2,b-a-.4)); d=10*np.log10(p/p[mid].mean()/good); d=np.convolve(d,np.ones(9)/9,'same'); below=(w>3500)&(d<-9); fc=float(w[np.argmax(below)]) if below.any() else 0
        if 3500<=fc<9000: out.append((n,round(a,2),round(b,2),fc))
json.dump(out,open(W+'shape.json','w')); print(len(out),'stretches in',len({o[0] for o in out}),'chapters,',round(sum(o[2]-o[1] for o in out)/60,1),'minutes')
