'''What the other steps share. The model is AP-BWE (MIT): github.com/yxlu-0102/AP-BWE, its 12kto48k weights.'''
import sys,json,subprocess,os,numpy as np,torch,scipy.signal as ss
W=os.environ['MEND_WORK'].rstrip('/')+'/'; R=W+'AP-BWE-main'; sys.path.insert(0,R); os.environ.setdefault('MPLBACKEND','Agg')
from env import AttrDict
from models.model import APNet_BWE_Model
import torchaudio.functional as aF
SR=44100
dev='mps' if torch.backends.mps.is_available() else 'cpu'
nets={}
def model(lo):
    if lo not in nets:
        d=f'{W}ckpt/{lo}kto48k'; h=AttrDict(json.load(open(d+'/config.json'))); n=APNet_BWE_Model(h); n.load_state_dict(torch.load(f'{d}/g_{lo}kto48k',map_location='cpu',weights_only=True)['generator']); nets[lo]=(n.to(dev).eval(),h)
    return nets[lo]
def read(f):
    return np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).copy()
@torch.no_grad()
def widen(y,lo=12):
    net,h=model(lo); WIN=torch.hann_window(h.win_size)
    x=torch.from_numpy(np.ascontiguousarray(y)).float()[None]; a=aF.resample(aF.resample(aF.resample(x,SR,48000,lowpass_filter_width=64),48000,lo*1000),lo*1000,48000)
    S=torch.stft(a,h.n_fft,h.hop_size,h.win_size,WIN,center=True,pad_mode='reflect',return_complex=True)
    m,p,_=net(torch.log(S.abs()+1e-4).to(dev),S.angle().to(dev)); G=torch.polar(torch.exp(m.cpu()),p.cpu())
    g=torch.istft(G,h.n_fft,h.hop_size,h.win_size,WIN,center=True); g=aF.resample(g,48000,SR,lowpass_filter_width=64)[0].numpy()
    return np.pad(g,(0,max(0,len(y)-len(g))))[:len(y)]

good=np.load(W+'good.npy'); w0=np.fft.rfftfreq(1024,1/SR); mid=(w0>300)&(w0<3000)
def spec(y):
    f=np.lib.stride_tricks.sliding_window_view(y,1024)[::512]*np.hanning(1024).astype(np.float32); P=np.abs(np.fft.rfft(f))**2; e=P[:,3:80].sum(1); return P[e>np.percentile(e,90)/300].mean(0)
def fir(db,n=1025): return ss.firwin2(n,np.r_[w0[:-1],SR/2],10**(np.r_[db[:-1],db[-1]]/20),fs=SR)
conv=lambda y,f:np.convolve(y,f,'same').astype(np.float32)
def loss(y):
    "how far this stretch is from his normal voice, by frequency (dB, smoothed)"
    p=spec(y); d=10*np.log10(p/p[mid].mean()/good); return np.convolve(np.pad(d,6,'edge'),np.ones(13)/13,'valid')
def plan(d):
    below=(w0>3500)&(d<-9); fc=float(w0[np.argmax(below)]); kind='hard' if fc>6500 else 'fade'
    return kind,(7000. if kind=='hard' else max(4300.,min(fc,5900.)))
def xo(fc,wide=600):
    lp=np.clip((fc+wide/2-w0)/wide,0,1); lp=np.sin(lp*np.pi/2)**2; return lp
def raw(y,d,kind,fc):
    "the voice with its fade undone, and the model's idea of what belongs above"
    if kind=='fade':
        lift=np.clip(-d,0,16); lift[w0<3500]=0; lift[w0>6300]=lift[(w0<=6300)][-1]; m=conv(y,fir(lift))
    else: m=y
    lo=12 if kind=='hard' or fc>=4900 else 8
    return m,widen(m,lo),lo
def join(m,g,fc,eq):
    lp=xo(fc); f=lambda a:ss.firwin2(1025,np.r_[w0[:-1],SR/2],np.r_[a[:-1],a[-1]],fs=SR)
    top=(1-lp)*10**(eq/20); top[w0>16000]=0; return conv(m,f(lp))+conv(g,f(top))
