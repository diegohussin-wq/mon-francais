"""Compile the upstream French dataclasses into an offline catalog; no AI required."""
import dataclasses, importlib, sys, json, pathlib, hashlib
root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'upstream/backend'))
levels=['A1','A2','B1','B2','C1','C2']
catalog={'version':'2026-12-26','source':'https://github.com/artcc/freelingo','levels':levels,'units':[],'grammar':[],'vocabulary':[],'phrasebook':[]}
for level in levels:
    for module,key,attr in [('curriculum','units','UNITS'),('grammar','grammar','GRAMMAR_TOPICS'),('vocabulary','vocabulary','SETS'),('phrasebook','phrasebook','CATEGORIES')]:
        mod=importlib.import_module('app.data.fr.'+module+'_'+level.lower())
        catalog[key].extend(dataclasses.asdict(obj) for obj in getattr(mod,level+'_'+attr))
catalog['assessment']=[dataclasses.asdict(q) for q in importlib.import_module('app.data.fr.assessment_bank').ASSESSMENT_BANK]
def audio_key(text):
    return hashlib.sha256(text.encode()).hexdigest()[:20]
audio={}
def add(text):
    k=audio_key(text);audio[k]=text;return k
for group in catalog['vocabulary']:
    for word in group['words']:
        word['audio']=add(word['word']);word['exampleAudio']=add(word['example'])
for cat in catalog['phrasebook']:
    for phrase in cat['phrases']:phrase['audio']=add(phrase['text'])
for g in catalog['grammar']:
    for example in g['examples']:example['audio']=add(example['text'])
catalog['audio']=audio
(root/'public/catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print({k:len(catalog[k]) for k in ['units','grammar','vocabulary','phrasebook','assessment','audio']})
