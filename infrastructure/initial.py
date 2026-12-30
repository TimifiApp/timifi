import json, sys
from pathlib import Path
env = sys.argv[1]
assert env in ('staging','production')
settings = json.loads((Path(__file__).resolve().parent.parent/'server/settings.example.json').read_text())
profile = settings['profiles']['jeweler']
if env == 'production':
    settings['accounts'] = {}
    settings['servers'] = {}
    profile['servers'] = []
    profile['shortcuts'] = []
else:
    settings['accounts']['demo']['store'] = 'تی می فی · آزمایشی'
settings['models']['nava'] = dict(baseUrl='local:nava',model='nava-nano-q8')
profile['speech'] = 'nava'
print(json.dumps(settings, ensure_ascii=False, indent=2))
