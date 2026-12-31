#!/usr/bin/env bash
set -euo pipefail
umask 077
work=$(mktemp -d)
cd "$work"
export GIT_TERMINAL_PROMPT=0
export GIT_SSH_COMMAND="ssh -F /dev/null -i /etc/timifi/fetch/identity -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=12 -o StrictHostKeyChecking=yes -o UserKnownHostsFile=/etc/timifi/fetch/known_hosts -o GlobalKnownHostsFile=none -o UpdateHostKeys=no"
git init -q --bare
git fetch -q --no-tags --depth=1 git@github.com:TimifiApp/timifi.git refs/heads/google-jwks
test "$(git cat-file -s FETCH_HEAD:google.json)" -le 32000
git cat-file blob FETCH_HEAD:google.json > current.json
/opt/timifi/node/bin/node --input-type=module <<'JS'
import {readFileSync,writeFileSync,renameSync,chmodSync} from 'node:fs'
import {verify} from 'node:crypto'
const pin=readFileSync('/etc/timifi/google-jwks.pub')
const dest='/var/lib/timifi-jwks/google.json'
function check(data){
 const {payload,signature}=JSON.parse(data)
 if(!verify(null,Buffer.from(payload),pin,Buffer.from(signature,'base64')))throw Error('Bad signature')
 const {source,fetched,expires,keys}=JSON.parse(payload)
 if(source!=='https://www.googleapis.com/oauth2/v3/certs'||!Number.isSafeInteger(fetched)||!Number.isSafeInteger(expires)||
  expires<=Date.now()||fetched>Date.now()+90000||expires<=fetched||expires-fetched>86400000||
  !Array.isArray(keys)||keys.length<1||keys.length>12||!keys.every(k=>k.use==='sig'&&k.alg==='RS256'&&k.kty==='RSA'&&k.e==='AQAB'&&k.n&&k.kid))
 throw Error('Invalid or expired key metadata')
 return fetched
}
const data=readFileSync('current.json','utf8')
const stamp=check(data)
let previous=0
try{previous=check(readFileSync(dest,'utf8'))}catch{}
if(previous<stamp){
 writeFileSync(dest+'.new',data,{mode:0o644})
 chmodSync(dest+'.new',0o644)
 renameSync(dest+'.new',dest)
 console.log('Updated Google public signing keys')
}
JS
