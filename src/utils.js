import { SocksProxyAgent } from 'socks-proxy-agent';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';

export function createBasicAgent(proxyUrl) {
    if (!proxyUrl) return null;
    
    if (proxyUrl.startsWith("socks")) return new SocksProxyAgent(proxyUrl);
    if (proxyUrl.startsWith("https")) return new HttpsProxyAgent(proxyUrl);
    if (proxyUrl.startsWith("http")) return new HttpProxyAgent(proxyUrl);
    return null;
}