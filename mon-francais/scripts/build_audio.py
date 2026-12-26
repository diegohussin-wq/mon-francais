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
        segments=catalog.get('audioSegments',{}).get(k)
        if segments:
            # Distinguish speakers with two offline synthetic voice variants.
            import wave
            with wave.open(str(wav),'wb') as combined:
                for i,segment in enumerate(segments):
                    part=pathlib.Path(tmp)/f'part-{i}.wav'
                    voice='fr-fr' if i%2==0 else 'fr-fr+f2'
                    subprocess.run(['espeak-ng','-v',voice,'-s','145','-w',str(part),'--stdin'],input=segment.encode(),check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                    with wave.open(str(part),'rb') as src:
                        if i==0: combined.setparams(src.getparams())
                        combined.writeframes(src.readframes(src.getnframes()))
                        combined.writeframes(bytes(int(src.getframerate()*.3)*src.getsampwidth()*src.getnchannels()))
        else:
            subprocess.run(['espeak-ng','-v','fr-fr','-s','145','-w',str(wav),'--stdin'],input=phrase.encode(),check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        subprocess.run(['ffmpeg','-v','error','-y','-i',str(wav),'-b:a','32k',str(mp3)],check=True)
        shutil.copyfile(mp3,target)
    return k
with concurrent.futures.ThreadPoolExecutor(max_workers=min(4,os.cpu_count() or 1)) as pool:
    keys=list(pool.map(synth,catalog['audio'].items()))
(root/'audio-index.json').write_text(json.dumps(keys))
(root/'audio-sizes.json').write_text(json.dumps({key:(out/(key+'.mp3')).stat().st_size for key in keys}))
print(f'{len(keys)} audio files generated.')
