from pathlib import Path
import array,base64,datetime,gzip,hashlib,io,json,math,subprocess,sys,tarfile

ROOT=Path('/vercel/block11/audio')
SOURCE=ROOT/'original.mp3'
SHA='9211327ce50e6e4ac068e584bf13673952685e2a403e412b78e4b4532ab367a6'
PCM_SHA='d3bedd9a8ef9974cc7a5d05bc79c2cd5686f96ab7f90361327816e827cc7095f'
EXPECTED_FRAMES=8793600
assert SOURCE.is_file() and not SOURCE.is_symlink()
original=SOURCE.read_bytes()
assert len(original)==3940569 and hashlib.sha256(original).hexdigest()==SHA
for name in ['identity.json','source.f32','source-probe.json','source-native-continuity.json','.intake-transfer']:
 assert not(ROOT/name).exists(),name
probe_args=['/usr/bin/ffprobe','-v','error','-show_format','-show_streams','-of','json',str(SOURCE)]
probe_raw=subprocess.check_output(probe_args);probe=json.loads(probe_raw)
audio=[s for s in probe['streams'] if s['codec_type']=='audio'];assert len(audio)==1
assert int(audio[0]['sample_rate'])==48000 and audio[0]['channels']==2
(ROOT/'source-probe.json').write_bytes(probe_raw)
decode_args=['/usr/bin/ffmpeg','-v','error','-i',str(SOURCE),'-map','0:a:0','-f','f32le','-acodec','pcm_f32le','-ar','48000','-ac','2','pipe:1']
proc=subprocess.Popen(decode_args,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
h=hashlib.sha256();total=0;peak=0.;square=0.;values=0;tail=b'';clipped=0
with(ROOT/'source.f32').open('xb') as output:
 while True:
  chunk=proc.stdout.read(262144)
  if not chunk:break
  output.write(chunk);h.update(chunk);total+=len(chunk);tail=(tail+chunk)[-7680:]
  block=array.array('f');block.frombytes(chunk)
  if sys.byteorder!='little':block.byteswap()
  for value in block:
   assert math.isfinite(value)
   square+=float(value)*value;peak=max(peak,abs(value));clipped+=abs(value)>=1
  values+=len(block)
stderr=proc.stderr.read();exit_code=proc.wait();assert exit_code==0,stderr.decode()
assert total==70348800 and total//8==EXPECTED_FRAMES and h.hexdigest()==PCM_SHA
assert values==total//4 and len(tail)==7680
t=array.array('f');t.frombytes(tail)
if sys.byteorder!='little':t.byteswap()
tail_ms=sum(float(v)*v for v in t)/len(t)
identity={'schemaVersion':1,'block':11,'sourcePath':str(SOURCE),'sourceFilename':SOURCE.name,'originalFilename':'Block 11 - Level 49-50 - Slates 144-149.mp3','libraryFileId':'libfile_fde3_f-fca9006e29188191a1539e9136e1667a_e76b4b11a1a88191b2113517a34693a1','sha256':SHA,'bytes':len(original),'sampleRate':48000,'channels':2,'decodedFrames':EXPECTED_FRAMES,'decodedFloat32leBytes':total,'decodedFloat32leSha256':h.hexdigest(),'durationSeconds':EXPECTED_FRAMES/48000}
(ROOT/'identity.json').write_text(json.dumps(identity,indent=2)+'\n')
report={'schemaVersion':1,'block':11,'passed':True,'recordedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'sourceSha256':SHA,'sourceBytes':len(original),'decodedFloat32leSha256':h.hexdigest(),'decodedFrames':EXPECTED_FRAMES,'decodedSeconds':EXPECTED_FRAMES/48000,'sampleRate':48000,'channels':2,'sourceAndPcmIdenticalToLocalIntake':True,'sourceBeginningAndEndRetained':True,'decodedFiniteValues':values,'peakAbs':peak,'rmsDbfs':10*math.log10(square/values),'clippedFloatValues':clipped,'last20ms':{'frames':960,'peakAbs':max(abs(v) for v in t),'rmsDbfs':10*math.log10(tail_ms),'float32leSha256':hashlib.sha256(tail).hexdigest()},'probeSha256':hashlib.sha256(probe_raw).hexdigest(),'identitySha256':hashlib.sha256((ROOT/'identity.json').read_bytes()).hexdigest(),'decodeArguments':decode_args,'probeArguments':probe_args,'ffmpegVersion':subprocess.check_output(['/usr/bin/ffmpeg','-version'],text=True).splitlines()[0],'recipeSha256':hashlib.sha256(sys.argv[1].encode()).hexdigest(),'asrExecuted':False,'renderExecuted':False,'speechMusicOrHearingClassificationClaim':False,'decodedSourceCache':'source.f32'}
(ROOT/'source-native-continuity.json').write_text(json.dumps(report,indent=2)+'\n')
buf=io.BytesIO()
with tarfile.open(fileobj=buf,mode='w') as tar:
 for name in ['identity.json','source-probe.json','source-native-continuity.json']:
  raw=(ROOT/name).read_bytes();info=tarfile.TarInfo(name);info.size=len(raw);info.mtime=0;info.mode=0o600;tar.addfile(info,io.BytesIO(raw))
tar_raw=buf.getvalue();packed=gzip.compress(tar_raw,mtime=0);dest=ROOT/'.intake-transfer';dest.mkdir();parts=[]
for index,start in enumerate(range(0,len(packed),900)):
 b=packed[start:start+900];(dest/f'part-{index:03}.bin').write_bytes(b);parts.append({'index':index,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()})
summary={'tarBytes':len(tar_raw),'tarSha256':hashlib.sha256(tar_raw).hexdigest(),'gzipBytes':len(packed),'gzipSha256':hashlib.sha256(packed).hexdigest(),'parts':parts,'files':[{'name':name,'bytes':(ROOT/name).stat().st_size,'sha256':hashlib.sha256((ROOT/name).read_bytes()).hexdigest()} for name in ['identity.json','source-probe.json','source-native-continuity.json']]}
(dest/'summary.json').write_text(json.dumps(summary,separators=(',',':'))+'\n')
print(json.dumps({'passed':True,'sourceSha256':SHA,'decodedFrames':EXPECTED_FRAMES,'decodedSeconds':183.2,'pcmSha256':h.hexdigest(),'reportSha256':hashlib.sha256((ROOT/'source-native-continuity.json').read_bytes()).hexdigest(),'asrExecuted':False,'renderExecuted':False,'transferParts':len(parts)}))
