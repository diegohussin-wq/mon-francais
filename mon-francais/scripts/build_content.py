"""Compile the upstream French dataclasses into an offline catalog; no AI required."""
import dataclasses, importlib, sys, json, pathlib, hashlib
root=pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/'upstream/backend'))
levels=['A1','A2','B1','B2','C1','C2']
catalog={'version':'0.2.0','source':'https://github.com/artcc/freelingo','levels':levels,'units':[],'grammar':[],'vocabulary':[],'phrasebook':[]}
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
reference=root/'content/reference-pt.json'
translations=json.loads(reference.read_text(encoding='utf-8')) if reference.exists() else {}
for g in catalog['grammar']:
    for example in g['examples']:
        if g['level'] in ('A1','A2','B1','B2'):
            translated=translations.get(g['slug'],{}).get(example['text'])
            if translated: example['translation']=translated
        example['audio']=add(example['text'])
catalog['lessons']=[]
catalog['audioSegments']={}
for path in (root/'content/a1-a2.json',root/'content/b1-b2.json'):
    if not path.exists(): continue
    lessons=json.loads(path.read_text(encoding='utf-8'))
    for lesson in lessons:
        for example in lesson['examples']: example['audio']=add(example['fr'])
        dialogue=lesson['dialogue']
        for line in dialogue['lines']: line['audio']=add(line['fr'])
        utterances=[line['fr'] for line in dialogue['lines']]
        if utterances:
            text=' '.join(utterances)
            key=audio_key('dialogue-v1:'+json.dumps(utterances,ensure_ascii=False))
            audio[key]=text
            catalog['audioSegments'][key]=utterances
            dialogue['audio']=key
        if lesson['reading']['text']: lesson['reading']['audio']=add(lesson['reading']['text'])
        catalog['lessons'].append(lesson)
catalog['audio']=audio
(root/'public/catalog.json').write_text(json.dumps(catalog,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print({k:len(catalog[k]) for k in ['units','grammar','vocabulary','phrasebook','assessment','lessons','audio']})
