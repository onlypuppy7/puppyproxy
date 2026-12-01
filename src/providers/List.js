import fs from 'node:fs';
import { createBasicAgent, selectHostWithCooldown } from '../utils.js';

export default class List {
    constructor(config) {
        this.config = config;
        this.hosts = [];
        this.hostUsage = {};
        this.cooldowns = new Map();
        this.cooldownMs = config.list?.cooldownMs || 7 * 60 * 1000;
        this.loadProxies();
    }

    normalizeProxy(entry, defaultProtocol = 'http') {
        const trimmed = entry.trim();
        if (!trimmed || trimmed.startsWith('#')) return null;

        if (/^(socks[45]?|https?):\/\//i.test(trimmed)) {
            return trimmed;
        }

        const proto = defaultProtocol.replace(/:\/\/$/, '');
        if (!trimmed.includes('@')) {
            const parts = trimmed.split(':');
            if (parts.length === 4) {
                const [host, port, user, pass] = parts;
                return `${proto}://${user}:${pass}@${host}:${port}`;
            }
        }

        return `${proto}://${trimmed}`;
    }

    loadProxies(overrideInput = null) {
        const conf = this.config.list;
        const rawInput = overrideInput ?? conf?.input ?? conf?.proxies ?? conf?.file;
        if (!rawInput) {
            this.hosts = [];
            this.hostUsage = {};
            return;
        }

        const defaultProtocol = conf?.defaultProtocol || 'http';
        let lines = [];

        if (Array.isArray(rawInput)) {
            lines = rawInput.map(String);
        } else if (typeof rawInput === 'string') {
            let content = rawInput;
            const looksLikePath = !rawInput.includes('\n') && !rawInput.includes('\r') && !rawInput.includes(',');
            if (looksLikePath) {
                try {
                    if (fs.existsSync(rawInput) && fs.statSync(rawInput).isFile()) {
                        content = fs.readFileSync(rawInput, 'utf8');
                    }
                } catch (error) {
                    console.error(`Error reading proxy list file ${rawInput}:`, error.message);
                }
            }
            lines = content.split(/[\r\n,]+/);
        }

        const normalized = lines
            .map((line) => this.normalizeProxy(line, defaultProtocol))
            .filter(Boolean);

        this.hosts = [...new Set(normalized)];
        this.hostUsage = {};
    }

    reportFailure(agentOrHost) {
        const host = typeof agentOrHost === 'string' ? agentOrHost : (agentOrHost?._puppyHost || agentOrHost?.USINGSCRAPED);
        if (host) {
            this.cooldowns.set(host, Date.now() + this.cooldownMs);
        }
    }

    getHost(url = '') {
        return selectHostWithCooldown(this.hostUsage, this.hosts, this.cooldowns, url);
    }

    getAgent(url = '') {
        const conf = this.config.list;
        if (!conf || !conf.use || !this.hosts || this.hosts.length === 0) return null;

        if (conf.reducedmode && !(url.includes("googleapis") || url.includes("/game/"))) {
            return null;
        }

        const proxyUrl = this.getHost(url);
        if (!proxyUrl) return null;

        const agent = createBasicAgent(proxyUrl);
        if (!agent) return null;
        agent._puppyProvider = 'list';
        agent._puppyHost = proxyUrl;
        return agent;
    }
}
