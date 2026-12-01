import log from 'puppylog';
import id from 'puppyid';
import { originals } from '../constants.js';
import scrambled from 'puppyscrambled';
import { createBasicAgent } from '../utils.js';

export class ProxyRequest {
    constructor(requestClient, url, options = {}) {
        this.client = requestClient;
        this.url = url;
        this.options = options;
        this.newAgent();
        this.successes = 0;
    }

    success() { this.successes++; }
    failure() {
        if (this.options.AGENT) this.client.proxyManager.reportFailure(this.options.AGENT);
        if (this.options.autoNewAgent) this.newAgent();
    }

    newAgent(url = this.url) {
        const agent = this.client.proxyManager.getAgent(url, this.options.preferredAgent);
        this.options.AGENT = agent;
        this.successes = 0;
        return agent;
    }

    async fetchBasic(url = this.url, dataAppend = {}) {
        let req = this.client.fetchBasic(url, {
            ...this.options,
            ...dataAppend,
        });

        return new Promise((resolve, reject) => {
            req.then((response) => {
                if (response.ok) {
                    this.success();
                    resolve(response);
                } else {
                    this.failure();
                    reject(new Error(`Failed to fetchBasic ${url} with status ${response.status}`));
                }
            }).catch((error) => {
                this.failure();
                reject(error);
            });
        });
    };

    async fetch(url = this.url, dataAppend = {}) {
        const retry = async () => {
            try {
                const response = await (this.client.fetchBasic(url, {
                    ...this.options,
                    ...dataAppend
                }));
                if (response.ok) {
                    this.success();
                    return response;
                } else {
                    if (this.options.rejectedCodes && this.options.rejectedCodes.includes(response.status)) {
                        throw new Error(`exit`);
                    }
                    this.failure();
                    throw new Error(`Failed to fetch ${url} status ${response.status}`);
                }
            } catch (error) {
                this.failure();
                throw error;
            }
        };

        let retries = this.options.maxRetries || this.client.maxRetries;
        for (let attempt = 0; attempt < retries; attempt++) {
            try {
                return await retry();
            } catch (error) {
                this.client.config.LOG?.error && log.error(id, `ProxyRequest fetch attempt ${attempt + 1} of ${retries} failed for ${url}: ${error.message}`);
                if (attempt === retries - 1) {
                    throw error;
                }
                if (error.message === "exit") {
                    this.client.config.LOG?.error && log.error(id, `Exiting retries for ${url} due to exit signal`);
                    throw error;
                }
            }
        }
    }

    wsBasic(url = this.url, dataAppend = this.options) {
        return this.client.wsBasic(url, dataAppend);
    }

    ws(url = this.url, dataAppend = this.options, onopen, onmessage, onclose, onerror) {
        return this.client.ws(url, dataAppend, onopen, onmessage, onclose, onerror);
    }
}

export default class RequestClient {
    constructor(proxyManager, config) {
        this.proxyManager = proxyManager;
        this.config = config;
        this.timeoutWs = config.timeoutWs || 7000;
        this.timeoutFetch = config.timeoutFetch || 15000;
        this.maxRetries = config.maxRetries || 15;
    }
    
    fetchBasic (url, options = {}) {
        const fetchOpts = { ...options };
        const agent = fetchOpts.AGENT || this.proxyManager.getAgent(url, fetchOpts.preferredAgent);
        delete fetchOpts.AGENT;
        delete fetchOpts.preferredAgent;

        const timeoutMs = fetchOpts.timeout ?? this.timeoutFetch;
        delete fetchOpts.timeout;

        if (timeoutMs > 0) {
            const timeoutSignal = AbortSignal.timeout(timeoutMs);
            fetchOpts.signal = fetchOpts.signal
                ? (typeof AbortSignal.any === 'function' ? AbortSignal.any([fetchOpts.signal, timeoutSignal]) : fetchOpts.signal)
                : timeoutSignal;
        }

        if (agent) {
            fetchOpts.agent = agent;
        }

        return originals.fetch(url, fetchOpts);
    }

    async fetch(url, options = {}) {
        let attempts = 0;
        let providerIndex = 0;
        let providerFailures = 0;
        const failuresBeforeFallback = options.failuresBeforeFallback || this.config.failuresBeforeFallback || 3;

        const advanceProvider = () => {
            providerFailures++;
            if (Array.isArray(options.preferredAgent) && providerFailures >= failuresBeforeFallback && providerIndex < options.preferredAgent.length - 1) {
                providerIndex++;
                providerFailures = 0;
                if (this.config.LOG?.error) {
                    log.warning(id, `Falling back to next proxy provider '${options.preferredAgent[providerIndex]}' for ${url}`);
                }
            }
        };

        const retry = async () => {
            attempts++;
            let agent = null;
            try {
                const currentPref = Array.isArray(options.preferredAgent)
                    ? options.preferredAgent.slice(providerIndex)
                    : options.preferredAgent;
                agent = options.AGENT || this.proxyManager.getAgent(url, currentPref);
                const fetchOpts = { ...options, agent: agent || undefined };
                delete fetchOpts.AGENT;
                delete fetchOpts.preferredAgent;
                delete fetchOpts.failuresBeforeFallback;

                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), this.timeoutFetch);
                fetchOpts.signal = controller.signal;

                const response = await originals.fetch(url, fetchOpts);
                clearTimeout(timeout);

                if (response.ok) {
                    if(this.config.LOG?.response) console.log(id, `got ok response ${url}`);
                    return response;
                } else {
                    if(this.config.LOG?.error) log.warning(id, `Fetch attempt ${attempts} failed ${url} status ${response.status}`);
                    advanceProvider();
                    if (attempts < this.maxRetries) return retry();
                    throw new Error(`Failed after ${this.maxRetries} attempts`);
                }
            } catch (error) {
                if (agent) this.proxyManager.reportFailure(agent);
                advanceProvider();
                if(this.config.LOG?.error) log.error(id, `Fetch error ${attempts}: ${error.message}`);
                if (attempts < this.maxRetries) return retry();
                throw error;
            }
        };
        return retry();
    }
    
    wsBasic (url, options = {}) {
        let agent = options.AGENT || this.proxyManager.getAgent(url, options.preferredAgent);

        if (agent) {
            Object.assign(options, { agent });
        };

        try {
            const ws = new originals.WebSocket(url, options);

            setTimeout(() => {
                if (ws.readyState !== originals.WebSocket.OPEN) {
                    console.log("wsBasic timeout, closing ws for", url);
                    ws.close();
                }
            }, this.timeoutWs);

            return ws;
        } catch (error) {
            console.log("error creating ws for", url);

            throw error;
        };
    }

    ws(url, options = {}, onopen, onmessage, onclose, onerror) {
        return new Promise((resolve, reject) => {
            let attempts = 0;
            let providerIndex = 0;
            let providerFailures = 0;
            const failuresBeforeFallback = options.failuresBeforeFallback || this.config.failuresBeforeFallback || 3;

            const advanceProvider = (failedAgent) => {
                if (failedAgent) this.proxyManager.reportFailure(failedAgent);
                providerFailures++;
                if (Array.isArray(options.preferredAgent) && providerFailures >= failuresBeforeFallback && providerIndex < options.preferredAgent.length - 1) {
                    providerIndex++;
                    providerFailures = 0;
                    if (this.config.LOG?.error) {
                        log.warning(id, `Falling back to next proxy provider '${options.preferredAgent[providerIndex]}' for ${url}`);
                    }
                }
            };

            const retry = async () => {
                attempts++;
                let agent = null;

                try {
                    const currentPref = Array.isArray(options.preferredAgent)
                        ? options.preferredAgent.slice(providerIndex)
                        : options.preferredAgent;
                    agent = options.AGENT || this.proxyManager.getAgent(url, currentPref);

                    let attempt = attempts;
                    const wsOpts = { ...options };
                    delete wsOpts.AGENT;
                    delete wsOpts.preferredAgent;
                    delete wsOpts.failuresBeforeFallback;
                    if (agent) wsOpts.agent = agent;

                    const ws = new originals.WebSocket(url, wsOpts);
                    
                    ws.destroyCompletely = () => {
                        if (!ws || ws.readyState === undefined) {
                            this.config.LOG.error && log.warning(id, "WebSocket is not initialized or invalid");
                            return;
                        };
                        if (ws && ws.readyState !== originals.WebSocket.CLOSED && ws.readyState !== originals.WebSocket.CLOSING) {
                            try {
                                ws.onclose = null;
                                ws.onerror = null;
                                ws.onmessage = null;
                                ws.onopen = null;
                                ws.removeAllListeners();
                                this.config.LOG.minor && log.pink(id, "destroyed websocket", url, attempt);
                            } catch (error) {
                                this.config.LOG.error && log.error(id, "Error in destroyCompletely", error);
                            };
                        };
                    };

                    let opened = false;
                    let errored = false;
                    let message = false;

                    const timeoutId = setTimeout(() => {
                        if (!opened) ws.close();
                    }, this.timeoutWs);

                    ws.onopen = (event) => {
                        clearTimeout(timeoutId);
                        opened = true;
                        try {
                            onopen && onopen(ws, event);
                        } catch (error) {
                            this.config.LOG.error && log.error(id, "error in onopen", error);
                        };
                        resolve(ws);
                        return;
                    };

                    ws.onerror = (error) => {
                        clearTimeout(timeoutId);
                        opened = true; errored = true;

                        ws.destroyCompletely();

                        try {
                            onerror && onerror(ws, error);
                        } catch (error) {
                            this.config.LOG.error && log.error(id, "error in onerror", error);
                        };

                        advanceProvider(agent);

                        if (attempts >= this.maxRetries) {
                            this.config.LOG.error && log.error(id, `Failed to connect to ${url} after ${this.maxRetries} attempts`);
                        } else {
                            this.config.LOG.error && log.warning(id, `Retrying connect to ${url} (${attempts}/${this.maxRetries})`);
                            retry();
                        };
                    };

                    ws.onclose = (event) => {
                        clearTimeout(timeoutId);
                        try {
                            // console.log(id, "ws closed", url, event.code, event.reason, event.wasClean, "o/e/m", opened, errored, message, (!(opened || message)), (options.requireMessage && !message));
                            onclose && onclose(ws, event);
                            if (!errored) {
                                if (!(opened || message)) {
                                    ws.destroyCompletely();
                                    this.config.LOG.error && log.warning(id, `WebSocket closed before opening, erroring: ${url}`);
                                    advanceProvider(agent);
                                    retry();
                                } else if (options.requireMessage && !message) { //options.requireMessage && 
                                    ws.destroyCompletely();
                                    this.config.LOG.error && log.warning(id, `WebSocket closed before doing anything: ${url}`);
                                    advanceProvider(agent);
                                    retry();
                                };
                            };
                        } catch (error) {
                            this.config.LOG.error && log.error(id, "error in onclose", error);
                        };
                    };

                    ws.onmessage = (event) => {
                        opened = true; message = true;
                        try {
                            onmessage && onmessage(ws, event);
                        } catch (error) {
                            this.config.LOG.error && log.error(id, "error in onmessage", error);
                        };
                    };
                    return;
                } catch (error) {
                    advanceProvider(agent);
                    if (attempts >= this.maxRetries) {
                        reject(new Error(`Failed to connect to ${url} after ${this.maxRetries} attempts: ${error.message}`));
                    };
                };
            };
            retry();
        });
    }

    createProxyRequest(url, options) {
        return new ProxyRequest(this, url, options);
    }

    //return an array of ProxyRequest objects, one for each proxy
    createProxyRequestPool(url, options = {}) {
        const oldLOG = this.config.LOG;
        this.config.LOG = {}; //suppress logs for this operation
        let currentWithoutNew = 0;
        const withoutNewLimit = 1000;
        const proxyRequests = [];
        const uniqueProxies = [];

        while (currentWithoutNew < withoutNewLimit) {
            const pr = this.createProxyRequest(url, { ...options });
            const proxy = pr.options.AGENT?.USINGSCRAPED;

            if (proxy && !uniqueProxies.includes(proxy)) {
                proxyRequests.push(pr);
                uniqueProxies.push(proxy);
                currentWithoutNew = 0;
            } else currentWithoutNew++;
        }

        this.config.LOG = oldLOG;
        return proxyRequests;
    }
}