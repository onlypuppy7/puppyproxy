// src/utils.js

import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { SocksProxyAgent } from 'socks-proxy-agent';

export function createAgent(proxy) {
    if (proxy.includes("socks")) {
        return new SocksProxyAgent(proxy);
    };

    if (proxy.startsWith("https://")) {
        return new HttpsProxyAgent(proxy);
    } else {
        return new HttpProxyAgent(proxy);
    };
};