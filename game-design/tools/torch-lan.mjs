// LAN service for this one game. Run with Node 20+ from any directory.
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { BlockList } from 'node:net'
import { serveTorch } from './torch-files.mjs'

const addresses = Object.values(networkInterfaces())
  .flat()
  .filter(
    (ip) =>
      ip.family === 'IPv4' &&
      !ip.internal &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(ip.address)
  )
const nic = addresses.find((ip) => ip.address === process.argv[2]) || addresses[0]
if (!nic) throw Error('请先连接局域网')
const subnet = new BlockList()
subnet.addSubnet(nic.address, Number(nic.cidr.split('/')[1]))
const port = Number(process.argv[3] || 4184)
const server = createServer((req, res) => {
  if (!subnet.check(req.socket.remoteAddress)) return res.writeHead(403).end()
  return serveTorch(req, res, req.url.split('?')[0].slice(1))
})
server.listen(port, nic.address, () => console.log(`携炬远征  http://${nic.address}:${port}/`))
