"""Generate redistributable local synthetic French MP3s; requires espeak-ng and ffmpeg."""
import json, pathlib, subprocess, shutil, concurrent.futures, tempfile, os
root=pathlib.Path(__file__).resolve().parents[1]/'public'
catalog=json.loads((root/'catalog.json').read_text())
if not shutil.which('espeak-ng') or not shutil.which('ffmpeg'):
    raise SystemExit('Install espeak-ng and ffmpeg before building audio.')
out=root/'audio';out.mkdir(exist_ok=True)
def synth(item):
    k,phrase=item; target=out/(k+'.mp3')
    if target.exists() and target.stat().st_size>100:return k
    with tempfile.TemporaryDirectory() as tmp:
        wav=pathlib.Path(tmp)/'voice.wav'; mp3=pathlib.Path(tmp)/'voice.mp3'
        subprocess.run(['espeak-ng','-v','fr-fr','-s','145','-w',str(wav),'--stdin'],input=phrase.encode(),check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(wav),'-b:a','32k',str(mp3)],check=True)
        shutil.copyfile(mp3,target)
    return k
with concurrent.futures.ThreadPoolExecutor(max_workers=min(4,os.cpu_count() or 1)) as pool:
    keys=list(pool.map(synth,catalog['audio'].items()))
(root/'audio-index.json').write_text(json.dumps(keys))
print(f'{len(keys)} audio files generated.')
