// src/request.js

//
import fetch from 'node-fetch';
import WebSocket from 'ws';
//
import log from 'puppylog';
import ipvanish from './proxies/ipvanish.js';
import scraper from './proxies/scraper.js';
import config, { loadConfig } from '#config';
//
import id from 'puppyid';
//

const maxRetriesGlobal = 15; //no bueno

const timeoutTimeWs = 7e3; //no bueno
const timeoutTimeFetch = 15e3; //no bueno

export function getAgent(url, preferredAgent) {
    let agents = {
        ipvanish: ipvanish.getAgent(url),
        scraper: scraper.getAgent(url),
        none: null
    };

    let use = (
        agents[preferredAgent] && preferredAgent || 
        agents.ipvanish && "ipvanish" || 
        agents.scraper && "scraper" || 
        null
    );

    if (preferredAgent == "none") use = null;

    // console.log(preferredAgent, use, !!agents[preferredAgent], !!agents.ipvanish, !!agents.scraper)

    if (use) {
        config.LOG.connect && log.magenta(id, "attempting to connect to "+url+" via "+use+": "+agents[use].USINGSCRAPED);
    } else if (
        preferredAgent !== "none" &&
        (config.ipvanish.use || config.scraper.use)
    ) {
        log.error(id, "error!! wanted proxy but none returned for connect to " + url, preferredAgent);
        throw new Error("error!! wanted proxy but none returned for connect to " + url + " " + preferredAgent);
    } else {
        config.LOG.connectNoProxy && log.muted(id, "attempting to connect to " + url + " with no proxy");
    };

    return use ? agents[use] : null;
};

const request = {
    createSafeWebSocket: function (url, options = {}) {
        const ws = new WebSocket(url, options);

        // console.log(options)

        const browserEvents = ['open', 'message', 'close', 'error'];
        const internalHandlers = {};

        for (const event of browserEvents) {
            ws.on(event, (...args) => {
                if (internalHandlers[event]) {
                    internalHandlers[event](...args);
                }
            });
        }

        let lastSend = null;
        let lastSendTime = 0;

        const proxy = new Proxy(ws, {
            get(target, prop) {
                if (prop === 'send') {
                    return (...args) => {
                        const now = Date.now();
                        const data = args[0];

                        // basic deduplication: same payload within 250ms
                        if (data === lastSend && (now - lastSendTime) < 250) {
                            // log.warning('🛑 Duplicate .send() blocked:', data);
                            return;
                        }

                        lastSend = data;
                        lastSendTime = now;

                        // console.trace('[WS SEND]', data);
                        return target.send(data);
                    };
                }

                if (prop.startsWith('on') && browserEvents.includes(prop.slice(2))) {
                    return internalHandlers[prop.slice(2)] || null;
                }

                return target[prop];
            },
            set(target, prop, value) {
                if (prop.startsWith('on') && browserEvents.includes(prop.slice(2))) {
                    const event = prop.slice(2);

                    if (internalHandlers[event]) {
                        if (typeof target.off === 'function') {
                            target.off(event, internalHandlers[event]);
                        } else if (typeof target.removeEventListener === 'function') {
                            target.removeEventListener(event, internalHandlers[event]);
                        } else if (typeof target.removeListener === 'function') {
                            target.removeListener(event, internalHandlers[event]);
                        }
                    }

                    if (typeof value === 'function') {
                        internalHandlers[event] = value;
                        target.on?.(event, value);
                    } else {
                        internalHandlers[event] = null;
                    }

                    return true;
                }

                target[prop] = value;
                return true;
            }
        });

        return proxy;
    },
    wsBasic: function (url, options = {}) {
        let agent = options.AGENT || getAgent(url, options.preferredAgent);

        delete options.preferredAgent;

        if (agent) {
            Object.assign(options, { agent });
        };

        try {
            const ws = request.createSafeWebSocket(url, options);

            ws.onopen = (e) => {
                console.log("onopen", e);
            };

            ws.onmessage = (e) => {
                console.log("onmessage", e);
            };

            ws.onclose = (e) => {
                console.log("onclose", e);
            };

            ws.onerror = (error) => {
                console.error("🔴 caught error", error.message);
            };

            return ws;
        } catch (error) {
            console.log("error creating ws for", url);

            return request.wsBasic(url, options);
        };
    },
    ws: function (url, options = {}, onopen, onmessage, onclose, onerror) { // ws
        return new Promise(async (resolve, reject) => {
            let attempts = 0;

            let maxRetries = options.maxRetries || maxRetriesGlobal;
            delete options.maxRetries;

            async function retry() {
                attempts++;

                try {
                    let agent = options.AGENT || getAgent(url, options.preferredAgent);

                    let attempt = attempts;

                    delete options.preferredAgent;

                    if (agent) {
                        Object.assign(options, { agent });
                    };

                    const ws = new WebSocket(url, options);
                    
                    ws.destroyCompletely = () => {
                        if (!ws || ws.readyState === undefined) {
                            config.LOG.error && log.warning(id, "WebSocket is not initialized or invalid");
                            return;
                        };
                        if (ws && ws.readyState !== WebSocket.CLOSED && ws.readyState !== WebSocket.CLOSING) {
                            try {
                                ws.onclose = null;
                                ws.onerror = null;
                                ws.onmessage = null;
                                ws.onopen = null;
                                ws.removeAllListeners();
                                config.LOG.minor && log.pink(id, "destroyed websocket", url, attempt);
                            } catch (error) {
                                config.LOG.error && log.error(id, "Error in destroyCompletely", error);
                            };
                        };
                    };

                    let opened = false;
                    let errored = false;
                    let message = false;

                    setTimeout(() => {
                        if (!opened) ws.close();
                    }, timeoutTimeWs);

                    ws.onopen = (event) => {
                        opened = true;
                        try {
                            onopen && onopen(ws, event);
                        } catch (error) {
                            config.LOG.error && log.error(id, "error in onopen", error);
                        };
                        resolve(ws);
                        return;
                    };

                    ws.onerror = (error) => {
                        opened = true; errored = true;

                        ws.destroyCompletely();

                        try {
                            onerror && onerror(ws, error);
                        } catch (error) {
                            config.LOG.error && log.error(id, "error in onerror", error);
                        };

                        if (attempts >= maxRetries) {
                            config.LOG.error && log.error(id, `Failed to connect to ${url} after ${maxRetries} attempts`);
                        } else {
                            config.LOG.error && log.warning(id, `Retrying connect to ${url} (${attempts}/${maxRetries})`);
                            retry();
                        };
                    };

                    ws.onclose = (event) => {
                        try {
                            // console.log(id, "ws closed", url, event.code, event.reason, event.wasClean, "o/e/m", opened, errored, message, (!(opened || message)), (options.requireMessage && !message));
                            onclose && onclose(ws, event);
                            if (!errored) {
                                if (!(opened || message)) {
                                    ws.destroyCompletely();
                                    config.LOG.error && log.warning(id, `WebSocket closed before opening, erroring: ${url}`);
                                    retry();
                                };
                                if (options.requireMessage && !message) { //options.requireMessage && 
                                    ws.destroyCompletely();
                                    config.LOG.error && log.warning(id, `WebSocket closed before doing anything: ${url}`);
                                    retry();
                                };
                            };
                        } catch (error) {
                            config.LOG.error && log.error(id, "error in onclose", error);
                        };
                    };

                    ws.onmessage = (event) => {
                        opened = true; message = true;
                        try {
                            onmessage && onmessage(ws, event);
                        } catch (error) {
                            config.LOG.error && log.error(id, "error in onmessage", error);
                        };
                    };
                    return;
                } catch (error) {
                    if (attempts >= maxRetries) {
                        reject(new Error(`Failed to connect to ${url} after ${maxRetries} attempts: ${error.message}`));
                    };
                };
            };

            retry();
        });
    },
    fetchBasic: function (url, options = {}) {
        let agent = options.AGENT || getAgent(url, options.preferredAgent);
        delete options.preferredAgent;

        if (agent) {
            Object.assign(options, { agent });
        };

        return fetch(url, options);
    },
    fetch: function (url, options = {}) { // http
        return new Promise((resolve, reject) => {
            let attempts = 0;
    
            async function retry() {
                attempts++;
    
                try {
                    let agent = options.AGENT || getAgent(url, options.preferredAgent);
                    delete options.preferredAgent;
    
                    if (agent) {
                        Object.assign(options, { agent });
                    };
    
                    // log.magenta(id, `Attempting to fetch ${url} (Attempt ${attempts}/${maxRetries})`);

                    const controller = new AbortController();
                    const timeout = setTimeout(() => controller.abort(), timeoutTimeFetch);
                    options.signal = controller.signal;
    
                    const response = await fetch(url, options);
                    clearTimeout(timeout);
    
                    if (response.ok) {
                        config.LOG.response && console.log(id, `got ok response ${url}`);
                        resolve(response);
                    } else {
                        config.LOG.error && log.warning(
                            id, `Fetch attempt ${attempts} failed for ${url} with status ${response.status}`
                        );
    
                        if (attempts < maxRetriesGlobal) {
                            retry();
                        } else {
                            reject(new Error(`Failed to fetch ${url} after ${maxRetriesGlobal} attempts`));
                        };
                    };
                } catch (error) {
                    config.LOG.error && log.error(id, `Fetch attempt ${attempts} encountered an error: ${error.message}`);
    
                    if (attempts < maxRetriesGlobal) {
                        retry();
                    } else {
                        reject(new Error(`Failed to fetch ${url} after ${maxRetriesGlobal} attempts: ${error.message}`));
                    };
                };
            };
    
            retry();
        });
    },
    // fetch: function (url, options = {}) { // http
    //     return new Promise((resolve, reject) => {
    //         let attempts = 0;
    
    //         async function retry() {
    //             attempts++;
    
    //             try {
    //                 let agent = getAgent(url, options.preferredAgent);
    //                 delete options.preferredAgent;
    
    //                 if (agent) {
    //                     Object.assign(options, { agent });
    //                 };
    
    //                 // log.magenta(id, `Attempting to fetch ${url} (Attempt ${attempts}/${maxRetries})`);

    //                 const controller = new AbortController();
    //                 const timeout = setTimeout(() => controller.abort(), timeoutTimeFetch);
    //                 options.signal = controller.signal;
    
    //                 const response = await fetch(url, options);
    //                 clearTimeout(timeout);
    
    //                 if (response.ok) {
    //                     config.LOG.response && console.log(id, `got ok response ${url}`);
    //                     resolve(response);
    //                 } else {
    //                     config.LOG.error && log.warning(
    //                         id, `Fetch attempt ${attempts} failed for ${url} with status ${response.status}`
    //                     );
    
    //                     if (attempts < maxRetriesGlobal) {
    //                         retry();
    //                     } else {
    //                         reject(new Error(`Failed to fetch ${url} after ${maxRetriesGlobal} attempts`));
    //                     };
    //                 };
    //             } catch (error) {
    //                 config.LOG.error && log.error(id, `Fetch attempt ${attempts} encountered an error: ${error.message}`);
    
    //                 if (attempts < maxRetriesGlobal) {
    //                     retry();
    //                 } else {
    //                     reject(new Error(`Failed to fetch ${url} after ${maxRetriesGlobal} attempts: ${error.message}`));
    //                 };
    //             };
    //         };
    
    //         retry();
    //     });
    // },
};

export class ProxyRequest {
    constructor(url, options = {}) {
        this.url = url;
        this.options = options;
        this.newAgent();

        this.successes = 0;
    };

    success() {
        this.successes++;
    };

    failure() {
        if (this.options.autoNewAgent) {
            this.newAgent();
        };
    };

    async newAgent() {
        let agent = getAgent(this.url, this.options.preferredAgent);
        this.options.AGENT = agent;
        this.successes = 0;
        return agent;
    };

    async fetch(url = this.url, dataAppend = this.options) {
        Object.assign(this.options.init, dataAppend);

        let req = request.fetch(url, this.options);

        return new Promise((resolve, reject) => {
            req.then((response) => {
                if (response.ok) {
                    this.success();
                    resolve(response);
                } else {
                    this.failure();
                    reject(new Error(`Failed to fetch ${url} with status ${response.status}`));
                };
            }).catch((error) => {
                this.failure();
                reject(error);
            });
        });
    };

    async fetchBasic(url = this.url, init = this.options.init) {
        let req = request.fetchBasic(url, init);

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

    async ws(onopen, onmessage, onclose, onerror) {
        return request.ws(this.url, this.options, onopen, onmessage, onclose, onerror);
    };
};

export default request; 

//test it out
// request.fetch('https://httpbin.org/ip').then(async (response)=>console.log(await response.json()));