#!/usr/bin/env python3
"""Independent, bounded host observation. Never reads argv, env, stacks or page data."""
import argparse, collections, datetime, errno, json, os, pathlib, re, signal, subprocess, time

SAMPLE_SECONDS=5
MAX_SAMPLES=550
MAX_BYTES=16*1024*1024
MAX_PROCESSES=64
MAX_THREADS=128
MAX_PROC_SCAN=16384
MAX_READ=16384
PROC=pathlib.Path('/proc')

def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()

def read_text(path,limit=MAX_READ):
    try:
        with open(path,'r',encoding='utf-8',errors='replace') as handle:
            data=handle.read(limit+1)
        return {'available':True,'text':data[:limit],'truncated':len(data)>limit}
    except OSError as error:
        return {'available':False,'errno':error.errno}

def number(value):
    if value=='max':return 'max'
    try:return int(value)
    except ValueError:
        try:return float(value)
        except ValueError:return None

def counters(path):
    raw=read_text(path)
    if not raw['available']:return raw
    lines=raw.pop('text').splitlines()
    if pathlib.Path(path).name=='cpu.max' and lines and len(lines[0].split())==2:
        quota,period=lines[0].split()
        raw['values']={'quotaUsec':number(quota),'periodUsec':number(period)}
        return raw
    if len(lines)==1 and len(lines[0].split())==1:
        raw['value']=number(lines[0].strip())
    else:
        values={}
        for line in lines:
            fields=line.split()
            if len(fields)==2:values[fields[0]]=number(fields[1])
            elif fields and all('=' in x for x in fields[1:]):
                values[fields[0]]={key:number(value) for key,value in (x.split('=',1) for x in fields[1:])}
            elif fields:values['values']=[number(value) for value in fields]
        raw['values']=values
    return raw

def parse_stat(pid,tid=None):
    p=PROC/str(pid)/('stat' if tid is None else 'task/'+str(tid)+'/stat')
    raw=read_text(p)
    if not raw['available']:return None
    text=raw['text'];end=text.rfind(')');fields=text[end+2:].split()
    if end<0 or len(fields)<22:return None
    return {'pid':int(pid),'tid':int(pid if tid is None else tid),'parent':int(fields[1]),
        'executable':text[text.find('(')+1:end][:64], 'state':fields[0],
        'userCpuTicks':int(fields[11]),'systemCpuTicks':int(fields[12]),'numThreads':int(fields[17])}

def wchan(pid,tid=None):
    p=PROC/str(pid)/('wchan' if tid is None else 'task/'+str(tid)+'/wchan')
    raw=read_text(p,256)
    if not raw['available']:return raw
    value=raw.pop('text').strip()
    raw['value']=value if re.fullmatch(r'[A-Za-z0-9_.:-]{0,128}',value) else 'unrecognized'
    return raw

def process_samples(root_pid):
    rows={};numeric=sorted(int(p.name) for p in PROC.iterdir() if p.name.isdecimal())
    for pid in numeric[:MAX_PROC_SCAN]:
        row=parse_stat(pid)
        if row:rows[pid]=row
    def descendant(row):
        seen=set()
        while row and row['pid'] not in seen:
            if row['parent']==root_pid:return True
            seen.add(row['pid']);row=rows.get(row['parent'])
        return False
    selected=[row for row in rows.values() if re.search('chrome|chromium',row['executable'],re.I) and descendant(row)]
    selected.sort(key=lambda row:row['pid'])
    observed=selected[:MAX_PROCESSES];threads=[];task_lists={}
    for row in observed:
        pid=row['pid'];status=read_text(PROC/str(pid)/'status')
        rss=re.search(r'^VmRSS:\s*(\d+)\s+kB$',status.get('text',''),re.M)
        row['residentBytes']=int(rss.group(1))*1024 if rss else None
        row['waitChannel']=wchan(pid)
        try: tids=sorted(int(p.name) for p in (PROC/str(pid)/'task').iterdir() if p.name.isdecimal())
        except OSError:tids=[]
        task_lists[pid]=[tid for tid in tids if tid!=pid]
        main=parse_stat(pid,pid)
        if main:
            main['waitChannel']=wchan(pid,pid);threads.append(main)
    # Include every observed process's main thread before sharing the remaining cap.
    queues={pid:collections.deque(tids) for pid,tids in task_lists.items()}
    while len(threads)<MAX_THREADS and any(queues.values()):
        for pid,queue in queues.items():
            if len(threads)>=MAX_THREADS:break
            if not queue:continue
            tid=queue.popleft();row=parse_stat(pid,tid)
            if row:
                row['waitChannel']=wchan(pid,tid);threads.append(row)
    return {'rootPid':root_pid,'procEntriesSeen':len(numeric),'procScanTruncated':len(numeric)>MAX_PROC_SCAN,
        'processes':observed,'threads':threads,'matchingProcesses':len(selected),
        'processesOmitted':max(0,len(selected)-len(observed)),
        'taskRowsSeen':sum(len(tids)+1 for tids in task_lists.values()),
        'taskRowsOmitted':sum(len(queue) for queue in queues.values()),
        'processLimit':MAX_PROCESSES,'threadLimit':MAX_THREADS}

def cgroup_directory(pid):
    raw=read_text(PROC/str(pid)/'cgroup')
    if not raw['available']:return None,{'available':False,'reason':'child-cgroup-unavailable','errno':raw.get('errno')}
    namespace=next((line[3:] for line in raw['text'].splitlines() if line.startswith('0::')),None)
    if namespace is None:return None,{'available':False,'reason':'unified-cgroup-v2-not-detected'}
    root=pathlib.Path('/sys/fs/cgroup')
    direct=root/namespace.lstrip('/')
    directory=direct if (direct/'memory.current').is_file() else root
    return directory,{'available':(directory/'memory.current').is_file(),'namespacePath':namespace,
        'resolvedPath':str(directory),'scope':'namespace-root-or-shared; job-isolation-not-established',
        'usedNamespaceRootFallback':directory!=direct}

def resource_sample(pid):
    directory,scope=cgroup_directory(pid)
    names=['memory.current','memory.max','memory.events','memory.events.local',
        'memory.pressure','cpu.pressure','io.pressure','cpu.stat','cpu.max','pids.current','pids.max','pids.events']
    return {'cgroupV2':{'scope':scope,'files':{name:counters(directory/name) for name in names} if directory else {}},
        'hostPressure':{name:counters(PROC/'pressure'/name) for name in ['cpu','memory','io']}}

class Recorder:
    def __init__(self,output):
        self.output=output;self.output.mkdir(parents=True,exist_ok=True)
        self.handle=(output/'host-observations.jsonl').open('w',encoding='utf-8')
        self.bytes=0;self.count=0;self.truncated=False
    def add(self,data):
        raw=(json.dumps(data,separators=(',',':'))+'\n').encode()
        if self.bytes+len(raw)>MAX_BYTES:
            self.truncated=True;return False
        self.handle.write(raw.decode());self.handle.flush();self.bytes+=len(raw);return True
    def sample(self,pid,label):
        start=time.monotonic()
        try:
            data={'kind':'sample','label':label,'at':utc(),'monotonicSeconds':start,
                'resources':resource_sample(pid),'browser':process_samples(pid)}
        except Exception as error:
            data={'kind':'sample-unavailable','label':label,'at':utc(),'monotonicSeconds':start,
                'errorType':type(error).__name__}
        data['observerElapsedMs']=round((time.monotonic()-start)*1000,3)
        self.count+=1;return self.add(data)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output-dir',required=True,type=pathlib.Path)
    parser.add_argument('command',nargs=argparse.REMAINDER)
    options=parser.parse_args()
    command=options.command[1:] if options.command[:1]==['--'] else options.command
    if not command:parser.error('A child harness command is required')
    recorder=Recorder(options.output_dir)
    started=time.monotonic();received=[]
    child=subprocess.Popen(command)
    def forward(signum,_frame):
        received.append(signum)
        recorder.add({'kind':'observer-signal','at':utc(),'signal':signum})
        try:child.send_signal(signum)
        except ProcessLookupError:pass
    signal.signal(signal.SIGTERM,forward);signal.signal(signal.SIGINT,forward)
    recorder.add({'kind':'start','at':utc(),'observerPid':os.getpid(),'harnessPid':child.pid,
        'diagnosticOnly':True,'changesVerdict':False,'periodSeconds':SAMPLE_SECONDS,'maxSamples':MAX_SAMPLES,
        'maxBytes':MAX_BYTES,'readPolicy':'cgroup counters, pressure, descendant Chromium stat/status RSS and process/thread wchan only',
        'excluded':['argv','environment','stacks','page-contents','ptrace','perf'],
        'clockTicksPerSecond':os.sysconf('SC_CLK_TCK')})
    recorder.sample(child.pid,'start')
    while True:
        try:
            code=child.wait(timeout=SAMPLE_SECONDS);break
        except subprocess.TimeoutExpired:
            if recorder.count<MAX_SAMPLES and not recorder.truncated:
                recorder.sample(child.pid,'heartbeat')
    if recorder.count<MAX_SAMPLES and not recorder.truncated:recorder.sample(child.pid,'child-exited')
    final={'kind':'finish','at':utc(),'harnessPid':child.pid,'harnessExitCode':code,
        'observerElapsedSeconds':round(time.monotonic()-started,3),'samples':recorder.count,
        'observationLimitReached':recorder.count>=MAX_SAMPLES or recorder.truncated,
        'jsonlBytes':recorder.bytes,'signals':received,'changesVerdict':False}
    recorder.add(final);recorder.handle.close()
    (options.output_dir/'summary.json').write_text(json.dumps(final,indent=2)+'\n')
    # Preserve the harness exit status. The observer never promotes a failure to pass.
    return code if code>=0 else 128-code

if __name__=='__main__':raise SystemExit(main())
