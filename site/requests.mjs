import { createServer } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { chmodSync } from 'node:fs'

process.umask(0o077)
const db = new DatabaseSync(process.env.ORDERS_DB || '/var/lib/timifi-orders/orders.sqlite')
db.exec(`PRAGMA busy_timeout=3000;
CREATE TABLE IF NOT EXISTS requests(
  reference TEXT PRIMARY KEY, name TEXT NOT NULL, organization TEXT NOT NULL,
  phone TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS recent ON requests(created);
CREATE INDEX IF NOT EXISTS caller ON requests(phone,created)`)

if (process.argv[2] === 'list') {
  console.log(JSON.stringify(db.prepare('SELECT * FROM requests ORDER BY created DESC LIMIT 1000').all()))
  db.close()
} else {
  const matching = db.prepare('SELECT reference FROM requests WHERE phone=? AND name=? AND organization=? AND note=? AND created>? LIMIT 1')
  const total = db.prepare('SELECT count(*) AS n FROM requests WHERE created>?')
  const perPhone = db.prepare('SELECT count(*) AS n FROM requests WHERE phone=? AND created>?')
  const save = db.prepare('INSERT INTO requests VALUES(?,?,?,?,?,?)')
  const clean = (s,min,max) => {
    if (typeof s!=='string') throw Error()
    const v=s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').trim()
    if (v.length<min || v.length>max) throw Error()
    return v
  }
  const server = createServer({requestTimeout:10000,headersTimeout:7500},async(req,res)=>{
    function send(code,object={}){
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.end(JSON.stringify(object))
    }
    if (req.method!=='POST'||req.url!=='/orders') return send(404)
    if(req.headers.origin!=='https://timifi.ir' || req.headers['content-type']?.split(';')[0]!=='application/json') return send(403)
    let name,org,phone,note
    try {
      const chunks=[]
      let size=0
      for await (const chunk of req) {
        if ((size+=chunk.length)>8192) return send(413)
        chunks.push(chunk)
      }
      const d=JSON.parse(Buffer.concat(chunks).toString())
      if(d.website || !/^09[0-9]{9}$/.test(d.phone) || typeof d.phone!=='string') return send(400)
      phone=d.phone
      name=clean(d.name,2,80)
      org=clean(d.organization,2,96)
      note=clean(d.note??'',0,600)
    } catch {return send(400)}
    try {
      const now=Date.now()
      const earlier=matching.get(phone,name,org,note,now-86400000)
      if (earlier) return send(200,earlier)
      if(perPhone.get(phone,now-3600000).n>=4 || total.get(now-60000).n>=40 || total.get(now-86400000).n>=1200) return send(429)
      const reference=randomBytes(5).toString('hex').toUpperCase()
      save.run(reference,name,org,phone,note,now)
      return send(201,{reference})
    } catch {return send(503)}
  })
  const socket = process.env.ORDERS_SOCKET || '/run/timifi-orders/requests.sock'
  server.listen(socket,()=>chmodSync(socket,0o660))
}
