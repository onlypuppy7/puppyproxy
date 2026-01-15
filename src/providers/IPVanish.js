import { SocksProxyAgent } from 'socks-proxy-agent';
import { IPVANISH_HOSTS } from '../constants.js'; // Moved big list to constants
import scrambled from 'puppyscrambled'; // For Math.shuffleArray

export default class IPVanish {
    constructor(config) {
        this.config = config;
        this.hosts = [...IPVANISH_HOSTS];
        this.hostUsage = {};
    }

    getHost(url) {
        if (!this.hostUsage[url]) {
            this.hostUsage[url] = scrambled.shuffleArray(JSON.parse(JSON.stringify(this.hosts)));
        }
        const takenHost = this.hostUsage[url].shift();
        this.hostUsage[url].push(takenHost);
        return takenHost;
    }

    getAgent(url) {
        const conf = this.config.ipvanish;
        if (!conf || !conf.use) return null;

        if (conf.reducedmode && !(url.includes("googleapis") || url.includes("/game/"))) {
            return null;
        }

        const creds = `${conf.creds.username}:${conf.creds.password}`;
        const socksProxy = `socks5://${creds}@${this.getHost(url)}:1080`;
        
        const agent = new SocksProxyAgent(socksProxy);
        agent.USINGSCRAPED = socksProxy;
        return agent;
    }
}