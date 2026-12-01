import { SocksProxyAgent } from 'socks-proxy-agent';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import scrambled from 'puppyscrambled';

export function getOriginKey(url = '') {
    if (!url) return '';
    try {
        return new URL(url).origin;
    } catch {
        return url;
    }
}

export function selectHostWithCooldown(hostUsage, hosts, cooldowns, url = '') {
    if (!hosts || hosts.length === 0) return null;

    const key = getOriginKey(url);
    if (!hostUsage[key]) {
        hostUsage[key] = scrambled.shuffleArray(JSON.parse(JSON.stringify(hosts)));
    }

    const list = hostUsage[key];
    const now = Date.now();
    let bestHost = null;
    let bestExpiry = Infinity;

    for (let i = 0; i < list.length; i++) {
        const candidate = list.shift();
        list.push(candidate);
        const expiry = cooldowns?.get(candidate) || 0;
        if (expiry <= now) {
            return candidate;
        }
        if (expiry < bestExpiry) {
            bestExpiry = expiry;
            bestHost = candidate;
        }
    }

    return bestHost;
}

export function createBasicAgent(proxyUrl) {
    if (!proxyUrl) return null;

    let proxy = null;
    
    if (proxyUrl.startsWith("socks")) proxy = new SocksProxyAgent(proxyUrl);
    else if (proxyUrl.startsWith("https")) proxy = new HttpsProxyAgent(proxyUrl);
    else if (proxyUrl.startsWith("http")) proxy = new HttpProxyAgent(proxyUrl);

    if (!proxy) return null;
    proxy.USINGSCRAPED = proxyUrl;

    return proxy;
}