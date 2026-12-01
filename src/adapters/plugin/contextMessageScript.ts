// 플러그인 컨텍스트 안에서 도는 MessageEvent, MessagePort, MessageChannel, BroadcastChannel(contextGlobalsScript.ts 의 함수 안에 이어 붙는 글자 조각).
// 원본: 원본 iframe 의 전역(브라우저 내장). AGENTS.md 플러그인 절(플러그인이 쓰는 전역 가운데 네트워크·파일·화면과 상관없는 것)
// 순수 계산이다: 메시지는 이 컨텍스트 안에서만 오간다(서버 쪽 함수는 구조 복제 call('clone') 뿐이다). 규격(HTML 의 Web messaging, Channel messaging)을 따른다.
//  - 원본 iframe 은 sandbox 속성에 allow-same-origin 이 없어 출처가 불투명하다(factory.ts:814-816). 그래서 BroadcastChannel 은 같은 iframe(같은 플러그인) 안의 채널끼리만 이어진다. 여기도 같다.
//  - 메시지는 보낸 뒤 매크로 작업(타이머 0)으로 전달된다. 포트는 start() 나 onmessage 지정 전에는 받은 메시지를 쌓아 둔다.
//  - 보내는 값은 구조 복제다. transfer 에 든 ArrayBuffer 는 복제한 뒤 떼어 낸다. 복제할 수 없는 값은 DataCloneError 다.
// 채우지 못한 것: 메시지 값 안에 든 MessagePort 는 복제하지 못한다(구조 복제는 그것을 빈 객체로 만든다). 포트를 보내려면 transfer 목록에 넣어야 하고, 받는 쪽은 event.ports 로 받는다.
//   transfer 에 든 포트는 새 객체가 아니라 같은 객체가 넘어간다(보낸 쪽의 포트가 쓸 수 없게 되지 않는다).
//   MessageEvent 의 source 는 항상 null 이고 origin 은 빈 글자다.
//
// 이 조각은 contextGlobalsScript.ts 에서 정의한 이름을 쓴다:
//   def, tagOf, G, Event, EventTarget, call, rApply, aPush, objectDefineProperty, mapGet, mapSet, mapDelete, abTransfer, abByteLength, isObjectLike, isInstanceOf, DOMException, objectFreeze
// 규칙: 메서드는 잡아 둔 것을 rApply 로 부른다. for...of, 배열 전개, 배열 구조 분해, Array.from 을 쓰지 않는다. 서술자는 { __proto__: null, ... } 로 쓴다.
export const CONTEXT_MESSAGE_SCRIPT: string = String.raw`
    // ---------- MessageEvent ----------
    const mevState = new WeakMap();
    class MessageEvent extends Event {
        constructor(type, init) {
            if (arguments.length === 0) throw new TypeError("Failed to construct 'MessageEvent': 1 argument required, but only 0 present.");
            super(type, init);
            const i = init === undefined || init === null ? {} : Object(init);
            let ports = [];
            if (i.ports !== undefined && i.ports !== null) ports = iterToArray(i.ports);
            wmSet(mevState, this, {
                data: i.data === undefined ? null : i.data,
                origin: i.origin === undefined ? "" : String(i.origin),
                lastEventId: i.lastEventId === undefined ? "" : String(i.lastEventId),
                source: i.source === undefined ? null : i.source,
                ports: objectFreeze(ports),
            });
        }
        get data() { return wmGet(mevState, this).data; }
        get origin() { return wmGet(mevState, this).origin; }
        get lastEventId() { return wmGet(mevState, this).lastEventId; }
        get source() { return wmGet(mevState, this).source; }
        get ports() { return wmGet(mevState, this).ports; }
    }
    tagOf(MessageEvent, "MessageEvent");
    def("MessageEvent", MessageEvent);

    // postMessage 의 두 번째 인자(transfer 목록이나 { transfer })에서 transfer 목록을 뽑는다
    const transferListOf = (method, className, transfer) => {
        if (transfer === undefined || transfer === null) return [];
        if (isObjectLike(transfer) && typeof transfer[SymbolIterator] === "function") return iterToArray(transfer);
        if (isObjectLike(transfer)) {
            const list = transfer.transfer;
            return list === undefined || list === null ? [] : iterToArray(list);
        }
        throw new TypeError("Failed to execute '" + method + "' on '" + className + "': Value at index 1 cannot be converted to a sequence.");
    };
    // 값을 복제하고 transfer 에 든 ArrayBuffer 를 떼어 낸다. ports 는 transfer 에 든 포트다.
    const cloneForPost = (className, message, transferList) => {
        const ports = [], buffers = [];
        for (let i = 0; i < transferList.length; i++) {
            const item = transferList[i];
            if (isObjectLike(item) && wmHas(portState, item)) {
                for (let j = 0; j < ports.length; j++) {
                    if (ports[j] === item) throw new DOMException("Port at index " + i + " is a duplicate of an earlier port.", "DataCloneError");
                }
                aPush(ports, item);
                continue;
            }
            let isBuffer = true;
            try { abByteLength(item); } catch (_) { isBuffer = false; }
            if (!isBuffer) throw new DOMException("Value not transferable", "DataCloneError");
            for (let j = 0; j < buffers.length; j++) {
                if (buffers[j] === item) throw new DOMException("ArrayBuffer at index " + i + " is a duplicate of an earlier ArrayBuffer.", "DataCloneError");
            }
            aPush(buffers, item);
        }
        const data = call("clone", { value: message }).value;
        for (let i = 0; i < buffers.length; i++) rApply(abTransfer, buffers[i], []);
        return { data, ports };
    };

    // ---------- MessagePort, MessageChannel ----------
    const portState = new WeakMap();
    const portOf = (self) => {
        const st = isObjectLike(self) ? wmGet(portState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    let allowPort = false;
    // 쌓인 메시지 하나를 매크로 작업으로 전달하도록 예약한다
    const schedulePortDelivery = (port) => {
        G.setTimeout(() => {
            const st = wmGet(portState, port);
            if (!st.started || st.queue.length === 0) return;
            const item = st.queue.shift();
            port.dispatchEvent(new MessageEvent("message", { data: item.data, ports: item.ports }));
            // 받는 쪽도 닫혔고 쌓인 것이 없으면 끝난다
            if (st.peerClosed && st.queue.length === 0) st.closed = true;
        }, 0);
    };
    class MessagePort extends EventTarget {
        constructor() {
            if (!allowPort) throw new TypeError("Illegal constructor");
            super();
            wmSet(portState, this, { peer: null, queue: [], started: false, closed: false, peerClosed: false, onmessage: null, onmessageerror: null, hooked: false });
        }
        postMessage(message, transfer) {
            if (arguments.length === 0) throw new TypeError("Failed to execute 'postMessage' on 'MessagePort': 1 argument required, but only 0 present.");
            const st = portOf(this);
            const list = transferListOf("postMessage", "MessagePort", transfer);
            const sent = cloneForPost("MessagePort", message, list);
            for (let i = 0; i < sent.ports.length; i++) {
                if (sent.ports[i] === this || sent.ports[i] === st.peer) throw new DOMException("Port at index " + i + " contains the source port.", "DataCloneError");
            }
            if (st.closed || st.peer === null) return;
            const target = wmGet(portState, st.peer);
            if (target.closed) return;
            aPush(target.queue, { data: sent.data, ports: sent.ports });
            if (target.started) schedulePortDelivery(st.peer);
        }
        start() {
            const st = portOf(this);
            if (st.started) return;
            st.started = true;
            for (let i = 0; i < st.queue.length; i++) schedulePortDelivery(this);
        }
        close() {
            const st = portOf(this);
            if (st.closed) return;
            st.closed = true;
            if (st.peer !== null) {
                const peer = wmGet(portState, st.peer);
                peer.peerClosed = true;
                if (peer.queue.length === 0) peer.closed = true;
            }
        }
        get onmessage() { return portOf(this).onmessage; }
        set onmessage(fn) { setPortHandler(this, "onmessage", "message", fn); }
        get onmessageerror() { return portOf(this).onmessageerror; }
        set onmessageerror(fn) { setPortHandler(this, "onmessageerror", "messageerror", fn); }
    }
    // onmessage 를 지정하면 포트가 시작된다(규격). onXxx 는 함수가 아니면 null 이 된다.
    const setPortHandler = (port, key, type, fn) => {
        const st = portOf(port);
        st[key] = typeof fn === "function" ? fn : null;
        if (!st.hooked) {
            st.hooked = true;
            port.addEventListener("message", (ev) => { const h = st.onmessage; if (h) rApply(h, port, [ev]); });
            port.addEventListener("messageerror", (ev) => { const h = st.onmessageerror; if (h) rApply(h, port, [ev]); });
        }
        if (type === "message" && st.onmessage !== null) port.start();
    };
    tagOf(MessagePort, "MessagePort");
    def("MessagePort", MessagePort);
    const newPort = () => {
        allowPort = true;
        try { return new MessagePort(); } finally { allowPort = false; }
    };
    const channelState = new WeakMap();
    class MessageChannel {
        constructor() {
            const port1 = newPort(), port2 = newPort();
            wmGet(portState, port1).peer = port2;
            wmGet(portState, port2).peer = port1;
            wmSet(channelState, this, { port1, port2 });
        }
        get port1() { return wmGet(channelState, this).port1; }
        get port2() { return wmGet(channelState, this).port2; }
    }
    tagOf(MessageChannel, "MessageChannel");
    def("MessageChannel", MessageChannel);

    // ---------- BroadcastChannel ----------
    const bcState = new WeakMap();
    const bcOf = (self) => {
        const st = isObjectLike(self) ? wmGet(bcState, self) : undefined;
        if (st === undefined) throw new TypeError("Illegal invocation");
        return st;
    };
    // 이름마다 열려 있는 채널 목록
    const bcRegistry = new Map();
    class BroadcastChannel extends EventTarget {
        constructor(name) {
            if (arguments.length === 0) throw new TypeError("Failed to construct 'BroadcastChannel': 1 argument required, but only 0 present.");
            super();
            const n = String(name);
            wmSet(bcState, this, { name: n, closed: false, onmessage: null, onmessageerror: null, hooked: false });
            let list = mapGet(bcRegistry, n);
            if (list === undefined) { list = []; mapSet(bcRegistry, n, list); }
            aPush(list, this);
        }
        get name() { return bcOf(this).name; }
        postMessage(message) {
            if (arguments.length === 0) throw new TypeError("Failed to execute 'postMessage' on 'BroadcastChannel': 1 argument required, but only 0 present.");
            const st = bcOf(this);
            if (st.closed) throw new DOMException("Failed to execute 'postMessage' on 'BroadcastChannel': Channel is closed", "InvalidStateError");
            // 받는 채널이 없어도 먼저 복제해 본다(규격: 복제할 수 없는 값은 DataCloneError)
            const first = call("clone", { value: message }).value;
            let firstUsed = false;
            const targets = mapGet(bcRegistry, st.name);
            if (targets === undefined) return;
            // 받는 채널마다 따로 복제한다(규격: 보낸 채널을 뺀 같은 이름의 열린 채널)
            const copies = [];
            for (let i = 0; i < targets.length; i++) {
                if (targets[i] === this) continue;
                aPush(copies, { channel: targets[i], data: firstUsed ? call("clone", { value: message }).value : first });
                firstUsed = true;
            }
            for (let i = 0; i < copies.length; i++) {
                const copy = copies[i];
                G.setTimeout(() => {
                    if (bcOf(copy.channel).closed) return;
                    copy.channel.dispatchEvent(new MessageEvent("message", { data: copy.data, origin: "" }));
                }, 0);
            }
        }
        close() {
            const st = bcOf(this);
            if (st.closed) return;
            st.closed = true;
            const list = mapGet(bcRegistry, st.name);
            if (list !== undefined) {
                const kept = [];
                for (let i = 0; i < list.length; i++) if (list[i] !== this) aPush(kept, list[i]);
                if (kept.length === 0) mapDelete(bcRegistry, st.name);
                else mapSet(bcRegistry, st.name, kept);
            }
        }
        get onmessage() { return bcOf(this).onmessage; }
        set onmessage(fn) { setBcHandler(this, "onmessage", fn); }
        get onmessageerror() { return bcOf(this).onmessageerror; }
        set onmessageerror(fn) { setBcHandler(this, "onmessageerror", fn); }
    }
    const setBcHandler = (channel, key, fn) => {
        const st = bcOf(channel);
        st[key] = typeof fn === "function" ? fn : null;
        if (!st.hooked) {
            st.hooked = true;
            channel.addEventListener("message", (ev) => { const h = st.onmessage; if (h) rApply(h, channel, [ev]); });
            channel.addEventListener("messageerror", (ev) => { const h = st.onmessageerror; if (h) rApply(h, channel, [ev]); });
        }
    };
    tagOf(BroadcastChannel, "BroadcastChannel");
    def("BroadcastChannel", BroadcastChannel);
`
