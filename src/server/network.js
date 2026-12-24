'use strict';

const os = require('os');
const { spawn } = require('child_process');
const { generateQRSVG } = require('./qrGenerator');

function scoreInterface(name, ip) {
  const low = name.toLowerCase();
  let score = 0;
  if (low.includes('wi-fi') || low.includes('wifi') || low.includes('wlan')) score += 50;
  else if (low.includes('ethernet') || low.includes('eth')) score += 35;

  if (ip.startsWith('192.168.')) score += 30;
  else if (ip.startsWith('10.')) score += 20;
  else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) score += 10;

  if (
    low.includes('vethernet') ||
    low.includes('wsl') ||
    low.includes('hyper-v') ||
    low.includes('virtual') ||
    low.includes('vmware') ||
    low.includes('vbox') ||
    low.includes('docker') ||
    low.includes('tailscale') ||
    low.includes('zerotier') ||
    low.includes('loopback')
  ) {
    score -= 100;
  }
  return score;
}

function getLanAddresses(port) {
  const nets = os.networkInterfaces();
  const list = [];
  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family === 'IPv4' && !addr.internal) {
        const hostUrl = `http://${addr.address}:${port}`;
        const playUrl = `${hostUrl}/play`;
        list.push({
          name,
          ip: addr.address,
          score: scoreInterface(name, addr.address),
          hostUrl,
          playUrl,
          hostQrSvg: generateQRSVG(hostUrl, 3),
          qrSvg: generateQRSVG(playUrl, 3)
        });
      }
    }
  }
  list.sort((a, b) => b.score - a.score);
  return list;
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

module.exports = {
  getLanAddresses,
  openBrowser
};
