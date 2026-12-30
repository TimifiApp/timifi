import json, sys
from pathlib import Path
env = sys.argv[1]
assert env in ('staging','production')
settings = json.loads((Path(__file__).resolve().parent.parent/'server/settings.example.json').read_text())
if env == 'production':
    # Organizations, connections and accounts are added by the administrator.
    for key in ('organizations', 'accounts', 'servers', 'profiles'):
        settings[key] = {}
settings['models']['nava'] = dict(baseUrl='local:nava',model='nava-nano-q8')
for profile in settings['profiles'].values():
    profile['speech'] = 'nava'
print(json.dumps(settings, ensure_ascii=False, indent=2))
