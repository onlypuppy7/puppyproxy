// src/proxies/ipvanish.js

import { SocksProxyAgent } from 'socks-proxy-agent';
import config from '#config';

const hosts = [
    "syd.socks.ipvanish.com",
    "tor.socks.ipvanish.com",
    "par.socks.ipvanish.com",
    "fra.socks.ipvanish.com",
    "lin.socks.ipvanish.com",
    "nrt.socks.ipvanish.com",
    "ams.socks.ipvanish.com",
    "waw.socks.ipvanish.com",
    "lis.socks.ipvanish.com",
    "sin.socks.ipvanish.com",
    "mad.socks.ipvanish.com",
    "sto.socks.ipvanish.com",
    "lon.socks.ipvanish.com",
    "iad.socks.ipvanish.com",
    "atl.socks.ipvanish.com",
    "chi.socks.ipvanish.com",
    "dal.socks.ipvanish.com",
    "den.socks.ipvanish.com",
    "lax.socks.ipvanish.com",
    "mia.socks.ipvanish.com",
    "nyc.socks.ipvanish.com",
    "phx.socks.ipvanish.com",
    "sea.socks.ipvanish.com"
];

let hostUsage = {};

export function getHost(url) {
    if (!hostUsage[url]) {
        hostUsage[url] = Math.shuffleArray(JSON.parse(JSON.stringify(hosts)));
    };

    const takenHost = hostUsage[url].shift();
    hostUsage[url].push(takenHost);

    return takenHost;
};

export function getAgent(url) {
    if (config.ipvanish.use) {
        if (config.ipvanish.reducedmode && !(
            url.includes("googleapis") || 
            url.includes("/game/")
        )) return null;

        const creds = `${config.ipvanish.creds.username}:${config.ipvanish.creds.password}`;
        const socksProxy = `socks5://${creds}@${getHost(url)}:1080`;

        const agent = new SocksProxyAgent(socksProxy);

        agent.USINGSCRAPED = socksProxy;

        return agent;
    } else return null;
};

export default {
    getHost,
    getAgent
};