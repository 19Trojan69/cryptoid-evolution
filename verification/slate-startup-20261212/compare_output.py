"""Diagnostic waveform comparison; no source or playback manipulation."""
import json,sys,numpy as np
capture=np.fromfile(sys.argv[1],dtype='<i2').astype(np.float64)/32767
reference=np.fromfile(sys.argv[2],dtype='<f4').astype(np.float64)
sample_rate=int(sys.argv[3]); out_rate=16000
# Match the worklet's box-average decimation, including a non-integral ratio.
phase=0;total=0.;count=0;reduced=[]
for value in reference[:sample_rate*8]:
 total+=value;count+=1;phase+=out_rate
 if phase>=sample_rate:
  phase-=sample_rate;reduced.append(total/count);total=0.;count=0
reference=np.asarray(reduced)
matches=[]
for start in [.2,.8,1.4,2.0]:
 a=round(start*out_rate);template=reference[a:a+round(.4*out_rate)].copy();template-=template.mean()
 n=len(template);fft_length=1<<(len(capture)+n-1).bit_length()
 corr=np.fft.irfft(np.fft.rfft(capture,fft_length)*np.conj(np.fft.rfft(template,fft_length)),fft_length)[:len(capture)-n+1]
 prefix=np.r_[0.,np.cumsum(capture)];energy=np.r_[0.,np.cumsum(capture*capture)]
 variance=energy[n:]-energy[:-n]-(prefix[n:]-prefix[:-n])**2/n
 normalized=corr/np.sqrt(np.maximum(variance,1e-20)*np.sum(template*template))
 best=int(np.argmax(normalized));matches.append({'sourceStartSeconds':start,'capturedStartSeconds':best/out_rate,
  'correlation':float(normalized[best]),'lagSeconds':best/out_rate-start})
coef=np.polyfit([m['sourceStartSeconds'] for m in matches],[m['capturedStartSeconds'] for m in matches],1)
print(json.dumps({'diagnosticOnly':True,'capturedSeconds':len(capture)/out_rate,'sampleRate':sample_rate,
 'outputRate':out_rate,'matches':matches,'estimatedCaptureSecondsPerSourceSecond':float(coef[0]),
 'estimatedSourceDelaySeconds':float(coef[1]),'minimumCorrelation':min(m['correlation'] for m in matches)}))
