import { SocksProxyAgent } from 'socks-proxy-agent';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';

export function createBasicAgent(proxyUrl) {
    if (!proxyUrl) return null;

    let proxy = null;
    
    if (proxyUrl.startsWith("socks")) proxy = new SocksProxyAgent(proxyUrl);
    else if (proxyUrl.startsWith("https")) proxy = new HttpsProxyAgent(proxyUrl);
    else if (proxyUrl.startsWith("http")) proxy = new HttpProxyAgent(proxyUrl);

    proxy.USINGSCRAPED = proxyUrl;

    return proxy;
}