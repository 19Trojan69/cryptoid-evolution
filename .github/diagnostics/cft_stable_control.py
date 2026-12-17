#!/usr/bin/env python3
"""Runner-only frozen-binary A/B diagnostic. No command runs during import."""
import argparse,base64,hashlib,json,os,pathlib,platform,re,shutil,stat,subprocess,sys,urllib.parse,urllib.request,zipfile
HERE=pathlib.Path(__file__).resolve().parent

def load(p): return json.loads(pathlib.Path(p).read_text())
def digest(data): return hashlib.sha256(data).hexdigest()
def filehash(p):
 h=hashlib.sha256()
 with pathlib.Path(p).open('rb') as f:
  for b in iter(lambda:f.read(1024*1024),b''):h.update(b)
 return h.hexdigest()
def write(p,d):
 p=pathlib.Path(p);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2)+'\n')
def git(root,*args): return subprocess.check_output(['git',*args],cwd=root)
def rootpath(): return pathlib.Path.cwd().resolve()
def config(): return load(HERE/'cft-stable-control-binding.json')
def arm():
 value=os.environ['CONTROL_ARM'];assert value in ['pinned','stable'];return value
def outdir(root): return root/'diagnostic-results'
def source_checks(root,binding):
 expected= binding['patchedHelperSha256'] if arm()=='stable' else binding['baseHelperSha256']
 assert filehash(root/binding['helperPath'])==expected
 for path,value in binding['unchangedSourceHashes'].items():assert filehash(root/path)==value,path
 assert os.environ['CRYPTOID_BROWSER_ENGINE']=='chromium'
 assert os.environ['CRYPTOID_BROWSER_PROFILE']=='portrait'
 assert os.environ['CRYPTOID_BROWSER_NETWORK']=='testnet'
 assert os.environ['CRYPTOID_BROWSER_GALAXY_TRACE']=='1'
 assert 'CRYPTOID_BROWSER_ADMIN_SCENES_TRACE' not in os.environ
 assert json.loads((root/'frontend/package.json').read_text())['devDependencies']['playwright']=='1.65.2'

def prepare():
 root=rootpath();b=config();out=outdir(root);out.mkdir()
 assert git(root,'rev-parse','HEAD').decode().strip()==b['candidateCommit']
 assert git(root,'rev-parse','HEAD^{tree}').decode().strip()==b['candidateTree']
 assert git(root,'status','--porcelain','--untracked-files=no').decode().strip()==''
 assert filehash(root/b['helperPath'])==b['baseHelperSha256']
 tools=HERE.parents[1]
 assert filehash(tools/'.github/workflows/cryptoid-localization.yml')==b['guardedMandatoryWorkflowSha256']
 assert filehash(tools/'vercel.json')==b['guardedVercelSha256']
 assert load(tools/'vercel.json')['git']['deploymentEnabled'][b['diagnosticBranch']] is False
 patch=HERE/'cft-stable-launch.patch';assert filehash(patch)==b['launcherPatchSha256']
 if arm()=='stable':
  subprocess.run(['git','apply','--check',str(patch)],cwd=root,check=True)
  subprocess.run(['git','apply',str(patch)],cwd=root,check=True)
 changed=git(root,'diff','--name-only').decode().splitlines()
 assert changed==([b['helperPath']] if arm()=='stable' else [])
 source_checks(root,b);diff=git(root,'diff','--no-ext-diff');(out/'launcher-only.diff').write_bytes(diff)
 write(out/'candidate-control-binding.json',{'diagnosticOnly':True,'releaseAcceptance':False,'arm':arm(),
  'candidateCommit':b['candidateCommit'],'candidateTreeBeforeLauncherDelta':b['candidateTree'],
  'diagnosticRunCommit':os.environ['GITHUB_SHA'],'reportSourceCommitRemainsActualDiagnosticRun':True,
  'sourceDelta':changed,'sourceDeltaSha256':digest(diff),'controlBinding':b,
  'nativeRootCauseEstablished':False,'doesNotReplaceFailedRuns':True,
  'externalObserverAdded':False,'gdbAdded':False,'adminObserverAdded':False,
  'traceEnvironmentComparedWithRegularD859':'unchanged: Galaxy native tracing1, no Admin tracing',
  'strictLimits':{'qualifiedNativeFrames':2,'callbackBudget':32,'lifecycleMs':180000}})

def installer():
 root=rootpath();b=config();out=outdir(root)/'installer-state';out.mkdir()
 changed=git(root,'diff','--name-only').decode().splitlines();diff=git(root,'diff','--no-ext-diff')
 (out/'post-install-tracked.diff').write_bytes(diff);locks=[]
 for path,name in [('frontend/yarn.lock','yarn.lock'),('backend/package-lock.json','backend-package-lock.json')]:
  before=git(root,'show',b['candidateCommit']+':'+path);after=(root/path).read_bytes()
  (out/('baseline-'+name)).write_bytes(before);(out/('installed-'+name)).write_bytes(after)
  locks.append({'path':path,'baselineSha256':digest(before),'installedSha256':digest(after),'changed':before!=after})
 npm=(root/'frontend/package-lock.json').read_bytes();(out/'npm-generated-package-lock.json').write_bytes(npm)
 state={'diagnosticOnly':True,'releaseAcceptance':False,'capturedBeforeGuardAssertions':True,
  'arm':arm(),'actualTrackedChanges':changed,'locks':locks,'npmGeneratedLockSha256':digest(npm),
  'restoredOrHiddenInstallerChanges':False,'trackedDiffSha256':digest(diff)}
 write(out/'post-install-state.json',state)
 allowed={'frontend/yarn.lock'}|({b['helperPath']} if arm()=='stable' else set())
 assert set(changed)<=allowed and locks[1]['changed'] is False
 source_checks(root,b)
 lock=json.loads(npm)
 for name in ['playwright','playwright-core']:
  entry=lock['packages']['node_modules/'+name];assert entry['version']=='1.65.2'
  installed=load(root/'frontend/node_modules'/name/'package.json');assert installed['version']=='1.65.2'
 write(out/'installer-verified.json',{'passed':True,'arm':arm(),'playwright':'1.65.2','playwrightCore':'1.65.2',
  'sourceUnchangedApartFromDeclaredLauncherAndInstallerYarn':True})

def node_options(root):
 code="""import fs from 'node:fs';import {createHash} from 'node:crypto';import {chromium} from 'playwright';
import {browserLaunchOptions,browserDistributions} from './scripts/localization-browser-aggregate.mjs';
const bytes=fs.readFileSync('node_modules/playwright-core/browsers.json');
console.log(JSON.stringify({defaultExecutable:chromium.executablePath(),options:browserLaunchOptions('chromium'),
 distribution:browserDistributions.chromium,pins:JSON.parse(bytes),pinsSha256:createHash('sha256').update(bytes).digest('hex'),
 playwright:JSON.parse(fs.readFileSync('node_modules/playwright/package.json')).version,
 playwrightCore:JSON.parse(fs.readFileSync('node_modules/playwright-core/package.json')).version}));"""
 return json.loads(subprocess.check_output(['node','--experimental-strip-types','--input-type=module','-e',code],cwd=root/'frontend'))
def identity(path,version):
 p=pathlib.Path(path).resolve();assert p.is_file()
 with p.open('rb') as f:assert f.read(4)==b'\x7fELF'
 actual=subprocess.check_output([str(p),'--version'],stderr=subprocess.STDOUT,text=True).strip()
 assert re.search(r'(?<![0-9.])'+re.escape(version)+r'(?![0-9.])',actual),actual
 notes=subprocess.check_output(['readelf','-n',str(p)],text=True);match=re.search(r'Build ID:\s*([a-f0-9]+)',notes,re.I);assert match
 return {'path':str(p),'bytes':p.stat().st_size,'sha256':filehash(p),'versionOutput':actual,
  'elfBuildId':match[1],'elfMagic':'7f454c46','versionObservedBeforeBrowserLaunch':True}
def cache_inventory(root):
 result=[]
 for p in sorted(root.rglob('*')):
  if p.is_symlink():result.append({'path':p.relative_to(root).as_posix(),'symlink':os.readlink(p)})
  elif p.is_file():result.append({'path':p.relative_to(root).as_posix(),'bytes':p.stat().st_size,'sha256':filehash(p),'mode':stat.S_IMODE(p.stat().st_mode)})
 return result

def browsers():
 root=rootpath();b=config();official=load(HERE/'cft-stable-official-snapshot.json');out=outdir(root)
 opts=node_options(root);assert opts['playwright']==opts['playwrightCore']=='1.65.2'
 assert opts['pinsSha256']=='38368519e09a8a988fdfdcc5b352d269bee040d4536c1cbd0ede48ffa8dde4a4'
 pin=next(p for p in opts['pins']['browsers'] if p['name']=='chromium')
 assert pin['revision']=='1255' and pin['browserVersion']=='159.0.8154.6'
 old=pathlib.Path(opts['defaultExecutable']).resolve();assert '/chromium-1255/' in str(old)
 old_root=old.parents[1];before=cache_inventory(old_root);write(out/'pinned-1255-cache-before.json',before)
 old_identity=identity(old,'159.0.8154.6');stable_root=pathlib.Path(b['stableRoot'])
 assert stable_root.is_absolute() and not stable_root.exists()
 assert not stable_root.is_relative_to(old_root) and not old_root.is_relative_to(stable_root)
 stable_root.mkdir(mode=0o700)
 # Fetch only small official metadata, then the exact frozen GCS object generation.
 with urllib.request.urlopen(official['gcsMetadataUrl'],timeout=60) as r:
  assert urllib.parse.urlparse(r.geturl()).hostname in ['storage.googleapis.com','www.googleapis.com'];metadata=json.load(r)
 for key in ['bucket','name','generation','size','md5Hash','crc32c']:assert metadata[key]==official['gcsObject'][key],key
 write(out/'official-gcs-object-observed.json',metadata)
 archive=stable_root/'chrome-linux64.zip';sha=hashlib.sha256();md5=hashlib.md5();count=0
 with urllib.request.urlopen(official['frozenGenerationDownloadUrl'],timeout=90) as r,archive.open('wb') as f:
  final=r.geturl();assert urllib.parse.urlparse(final).hostname=='storage.googleapis.com'
  for chunk in iter(lambda:r.read(1024*1024),b''):
   count+=len(chunk);assert count<=int(official['gcsObject']['size']);sha.update(chunk);md5.update(chunk);f.write(chunk)
 actual_md5=base64.b64encode(md5.digest()).decode()
 transfer={'requestedUrl':official['frozenGenerationDownloadUrl'],'resolvedUrl':final,'bytes':count,'sha256':sha.hexdigest(),
  'md5Base64':actual_md5,'officialExpectedBytes':int(official['gcsObject']['size']),'officialExpectedMd5':official['gcsObject']['md5Hash'],
  'generation':metadata['generation'],'sha256KnownBeforeDownload':False,
  'verified':count==int(official['gcsObject']['size']) and actual_md5==official['gcsObject']['md5Hash']}
 write(out/'archive-transfer-readback.json',transfer)
 assert transfer['verified']
 with zipfile.ZipFile(archive) as z:
  assert z.testzip() is None
  for info in z.infolist():
   rel=pathlib.PurePosixPath(info.filename);assert not rel.is_absolute() and '..' not in rel.parts
   mode=info.external_attr>>16;assert not stat.S_ISLNK(mode)
  z.extractall(stable_root)
  for info in z.infolist():
   p=stable_root/info.filename
   if p.is_file():p.chmod((info.external_attr>>16)&0o777 or 0o644)
 stable_identity=identity(b['stableExecutable'],official['stable']['version'])
 cache_after=cache_inventory(old_root);write(out/'pinned-1255-cache-after-download.json',cache_after)
 assert cache_after==before,'Pinned1255cache was modified'
 expected_options={'headless':True,'channel':'chromium','executablePath':b['stableExecutable']} if arm()=='stable' else {'headless':True,'channel':'chromium'}
 expected_label=b['stableDistribution'] if arm()=='stable' else 'chromium-new-headless'
 assert opts['options']==expected_options and opts['distribution']==expected_label
 report={'diagnosticOnly':True,'releaseAcceptance':False,'arm':arm(),'candidateCommit':b['candidateCommit'],
  'actualDiagnosticRunCommit':os.environ['GITHUB_SHA'],'launchOptions':opts['options'],'browserDistribution':opts['distribution'],
  'sourceLaunchBinding':'exact one reviewed helper hunk for Stable; unchanged caller consumes these options without fallback',
  'packageAndBrowserPins':opts,'pinnedBinary':old_identity,'stableBinary':stable_identity,
  'selectedBinary':stable_identity if arm()=='stable' else old_identity,
  'archive':{'canonicalUrl':official['canonicalDownloadUrl'],'requestedUrl':official['frozenGenerationDownloadUrl'],
   'resolvedUrl':final,'bytes':count,'sha256':sha.hexdigest(),'sha256KnownBeforeThisDownload':False,
   'officialMd5Verified':True,'observedMd5Base64':actual_md5,'officialCrc32cMetadata':official['gcsObject']['crc32c'],
   'gcsCrc32cSeparatelyVerified':False,'zipMemberCrcVerified':True,'generation':metadata['generation']},
  'pinned1255CacheUnchanged':True,'fullHarnessRuntimeVersionSeparatelyInstrumented':False,
  'versionMethod':'actual ELF --version plus immutable launch-path/source/hash binding; no extra browser launch or observer'}
 write(out/'browser-identities-before.json',report);write(out/'official-stable-snapshot.json',official)
 environment_receipt(root,old_identity,stable_identity)
 source_checks(root,b)

def finalize():
 root=rootpath();b=config();out=outdir(root);before=load(out/'browser-identities-before.json');source_checks(root,b)
 old=pathlib.Path(before['pinnedBinary']['path']);cache=old.parents[1]
 cache_after=cache_inventory(cache);write(out/'pinned-1255-cache-after-run.json',cache_after)
 assert cache_after==load(out/'pinned-1255-cache-before.json')
 old_after=identity(old,'159.0.8154.6');stable_after=identity(b['stableExecutable'],'159.0.8154.107')
 write(out/'browser-identities-after.json',{'diagnosticOnly':True,'releaseAcceptance':False,'arm':arm(),
  'pinnedBinary':old_after,'stableBinary':stable_after,'selectedBinary':stable_after if arm()=='stable' else old_after})
 selected=before['selectedBinary'];assert filehash(selected['path'])==selected['sha256']
 assert filehash(b['stableExecutable'])==before['stableBinary']['sha256']
 allowed={'frontend/yarn.lock'}|({b['helperPath']} if arm()=='stable' else set())
 changed=git(root,'diff','--name-only').decode().splitlines();assert set(changed)<=allowed
 (out/'final-tracked.diff').write_bytes(git(root,'diff','--no-ext-diff'))
 path=out/'browser/full/results.json';report=load(path) if path.exists() else None
 full=bool(report and report.get('passed') is True and report.get('profileMatrixPassed') is True
  and report.get('expectedCases')==19 and len(report.get('cases',[]))==19
  and len({c['locale'] for c in report['cases']})==19 and all(c['passed'] for c in report['cases'])
  and len(report.get('negativeTests',[]))==6 and all(t['passed'] for t in report['negativeTests']))
 if report:
  assert report['sourceCommit']==os.environ['GITHUB_SHA'] and report['browserDistribution']==before['browserDistribution']
  assert report['all19LanguageMatrixPassed'] is False,'Oneprofile must never claim114case releaseacceptance'
 write(out/'final-readback.json',{'diagnosticOnly':True,'releaseAcceptance':False,'arm':arm(),
  'actualDiagnosticRunCommit':os.environ['GITHUB_SHA'],'candidateCommit':b['candidateCommit'],
  'candidateTreeBeforeLauncherDelta':b['candidateTree'],'diagnosticProfilePassed':full,
  'observedCases':len(report.get('cases',[])) if report else 0,'requiredProfileCases':19,
  'pinned1255CacheUnchanged':True,'selectedBinarySha256Unchanged':True,'sourceDeltaStillBound':True,
  'trackedChanges':changed,'nativeRootCauseEstablished':False,'doesNotReplaceFailedRuns':True,
  'futureReleaseStillRequiresFresh114LocalizationAnd142AudioCases':True})

def environment_receipt(root,old_identity,stable_identity):
 out=outdir(root);lock=load(root/'frontend/package-lock.json')
 graph=json.dumps(lock['packages'],sort_keys=True,separators=(',',':')).encode()
 versions=json.loads(subprocess.check_output(['node','-p','JSON.stringify(process.versions)'],text=True))
 apt=subprocess.check_output(['dpkg-query','-W','-f=${Package}\t${Version}\n'],text=True)
 apt='\n'.join(sorted(apt.splitlines()))+'\n';(out/'installed-os-packages.txt').write_text(apt)
 fonts=cache_inventory(pathlib.Path('/usr/share/fonts'));write(out/'installed-font-inventory.json',fonts)
 cpu=[]
 for line in pathlib.Path('/proc/cpuinfo').read_text().splitlines():
  if line.startswith(('model name','vendor_id','cpu family','flags')):cpu.append(line.strip())
 data={'nodeVersions':versions,'npmVersion':subprocess.check_output(['npm','--version'],text=True).strip(),
  'osRelease':pathlib.Path('/etc/os-release').read_text(),'kernel':platform.release(),'architecture':platform.machine(),
  'runnerImage':{k:os.environ.get(k) for k in ['ImageOS','ImageVersion','RUNNER_OS','RUNNER_ARCH']},
  'localeEnvironment':{k:os.environ.get(k) for k in ['LANG','LC_ALL','TZ']},
  'cpuModelsAndFlags':sorted(set(cpu)),'logicalCpuCount':os.cpu_count(),
  'devShmCapacityBytes':os.statvfs('/dev/shm').f_frsize*os.statvfs('/dev/shm').f_blocks,
  'resolvedNpmPackageGraphSha256':digest(graph),'rawNpmLockSha256':filehash(root/'frontend/package-lock.json'),
  'installedOsPackageCatalogSha256':digest(apt.encode()),'pinnedCacheInventorySha256':digest(json.dumps(load(out/'pinned-1255-cache-before.json'),sort_keys=True).encode()),'installedFontInventorySha256':digest(json.dumps(fonts,sort_keys=True).encode()),
  'pinnedBinarySha256':old_identity['sha256'],'pinnedElfBuildId':old_identity['elfBuildId'],
  'stableBinarySha256':stable_identity['sha256'],'stableElfBuildId':stable_identity['elfBuildId']}
 write(out/'recorded-environment.json',data)

def compare(results):
 base=pathlib.Path(results).resolve();binding=config();reports={};missing=[]
 for name in ['pinned','stable']:
  paths=list(base.glob('block05-pinned-vs-cftstable159107-portrait-'+name+'-nonrelease'))
  if len(paths)!=1:missing.append(name+': artifact directory absent/duplicated');continue
  path=paths[0]
  try:
   reports[name]={'environment':load(path/'recorded-environment.json'),'identities':load(path/'browser-identities-before.json'),
    'final':load(path/'final-readback.json'),'profile':load(path/'browser/full/results.json')}
  except Exception as e:missing.append(name+': '+str(e))
 environment_differences=[];font_differences=[];common_fonts=0;common_font_bodies=0;common_stylesheets=0;unshared_fonts={};outcomes={}
 if len(reports)==2:
  a,b=reports['pinned'],reports['stable']
  required={'nodeVersions','npmVersion','osRelease','kernel','architecture','runnerImage','localeEnvironment','cpuModelsAndFlags','logicalCpuCount',
   'devShmCapacityBytes','resolvedNpmPackageGraphSha256','rawNpmLockSha256','installedOsPackageCatalogSha256','installedFontInventorySha256',
   'pinnedCacheInventorySha256','pinnedBinarySha256','pinnedElfBuildId','stableBinarySha256','stableElfBuildId'}
  for name,row in reports.items():
   if not required.issubset(row['environment']):missing.append(name+': required environment fields absent')
  for row in [a,b]:
   assert row['identities']['actualDiagnosticRunCommit']==os.environ['GITHUB_SHA']
   assert row['identities']['candidateCommit']==binding['candidateCommit']
  for key in sorted(set(a['environment'])|set(b['environment'])):
   if a['environment'].get(key)!=b['environment'].get(key):environment_differences.append(key)
  maps={}
  for name,row in reports.items():
   assets={}
   for item in row['profile'].get('originalFontAssets',[]):
    if item.get('url') and item.get('sha256'):
     key=(item.get('kind'),item['url']);assets.setdefault(key,set()).add(item['sha256'])
   maps[name]=assets;outcomes[name]={'diagnosticProfilePassed':row['final']['diagnosticProfilePassed'],
    'observedCases':len(row['profile'].get('cases',[])),
    'passedCases':sum(c['passed'] for c in row['profile'].get('cases',[])),
    'requiredCases':19,'all19LanguageMatrixPassed':False}
  common=set(maps['pinned'])&set(maps['stable']);common_fonts=len(common);common_font_bodies=sum(k[0]=='font' for k in common);common_stylesheets=sum(k[0] in ['stylesheet','css'] for k in common)
  for key in sorted(common,key=str):
   if maps['pinned'][key]!=maps['stable'][key]:font_differences.append({'kind':key[0],'url':key[1],
    'pinned':sorted(maps['pinned'][key]),'stable':sorted(maps['stable'][key])})
  unshared_fonts={name:len(set(values)-common) for name,values in maps.items()}
 comparable=not missing and len(reports)==2 and not environment_differences and not font_differences and common_font_bodies>0
 report={'diagnosticOnly':True,'releaseAcceptance':False,'candidateCommit':binding['candidateCommit'],
  'diagnosticRunCommit':os.environ['GITHUB_SHA'],'recordedSurfaceComparable':comparable,
  'missingReceipts':missing,'environmentDifferenceKeys':environment_differences,
  'commonOriginalAssetUrlsCompared':common_fonts,'commonOriginalFontBodyUrlsCompared':common_font_bodies,'commonOriginalStylesheetUrlsCompared':common_stylesheets,'commonOriginalFontHashDifferences':font_differences,
  'unsharedOriginalFontUrlsDueToPotentialCoverageDifferences':unshared_fonts,'outcomes':outcomes,
  'machineStateIdenticalClaimed':False,'nativeRootCauseEstablished':False,
  'interpretation':'Only interpret an A/B contrast if recorded dependencies,OS/fonts,Node,pinned/stable binaries and shared original font hashes agree. Even then,this is one diagnostic comparison,not causal proof or release acceptance.',
  'futureReleaseRequiresFresh114LocalizationAnd142AudioCases':True}
 write(base/'comparison-readback.json',report)
 if not comparable:raise SystemExit(1)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('command',choices=['prepare','installer','browsers','finalize','compare']);p.add_argument('--results');args=p.parse_args()
 if args.command=='compare':
  assert args.results;compare(args.results)
 else:{'prepare':prepare,'installer':installer,'browsers':browsers,'finalize':finalize}[args.command]()
