'''Step 1. Fetch every chapter and write down how loud each part of the sound is, moment by moment.
   listen.py hays names.txt   (names.txt: one file name a line)'''
import sys,subprocess,json,numpy as np
import os
W=os.environ['MEND_WORK'].rstrip('/')+'/'   # where the recordings and everything made from them go
from concurrent.futures import ProcessPoolExecutor
os.environ['OMP_NUM_THREADS']='1'
who,names=sys.argv[1],open(sys.argv[2]).read().split(); D=f'{W}{who}'; os.makedirs(D,exist_ok=True); os.makedirs(D+'-n',exist_ok=True)
SR=44100;N=2048;H=1024
def one(n):
    o=f'{D}-n/{n}.npy'
    if os.path.exists(o): return n,'kept'
    f=f'{D}/{n}'
    if not os.path.exists(f):
        r=subprocess.run(['curl','-sSLf','--retry','4','-o',f+'.p',f'https://audio.biblecli.org/{who}/{n}'],capture_output=True,text=True)
        if r.returncode: return n,'FAIL '+r.stderr[:100]
        os.rename(f+'.p',f)
    y=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout,np.float32)
    fr=np.lib.stride_tricks.sliding_window_view(y,N)[::H]*np.hanning(N).astype(np.float32); P=np.abs(np.fft.rfft(fr))**2/N; w=np.fft.rfftfreq(N,1/SR)
    B=[(80,300),(300,1000),(1000,2500),(2500,4000),(4000,5500),(5500,6500),(6500,7500),(7500,9000),(9000,11000),(11000,13000),(13000,15500),(15500,20000)]
    np.save(o,np.stack([10*np.log10(P[:,(w>=a)&(w<b)].mean(1)+1e-14) for a,b in B],1).astype(np.float32)); return n,'ok'
if __name__=='__main__':
    bad=0
    with ProcessPoolExecutor(8) as ex:
        for i,(n,r) in enumerate(ex.map(one,names)):
            if r.startswith('FAIL'): bad+=1; print(n,r,flush=True)
            if i%200==0: print(i,n,r,flush=True)
    print('done, failed',bad)
