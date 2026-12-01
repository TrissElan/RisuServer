// 이벤트를 document 에서 잡아(위임) 요소의 동작 표시 속성(data-act ...)대로 서버에 보낸다. 속성의 뜻은 src/view/core/actionAttrs.ts 머리 주석의 표가 유일한 기준이다.
// 하는 일: 이벤트 -> 조건 확인 -> 입력값 모으기(필드, 크기 재기) -> 서버로 보내기 -> 응답의 바뀐 영역 적용. 무엇을 할지 정하는 일은 서버가 한다.
// 문서·창 이벤트, 합성 이벤트(길게 누르기, 보임, 크기 바뀜, 탭), 밀리는 이벤트 합치기도 여기서 한다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var doc = win.document

    // 아래 값들은 src/view/core/actionAttrs.ts 의 ACTION_ATTRS, DOM_EVENTS, NON_BUBBLING_EVENTS, CAPTURE_EVENTS, DOCUMENT_EVENTS, WINDOW_EVENTS, SYNTHETIC_EVENTS, COALESCED_EVENTS,
    // EVENT_FIELDS, ELEMENT_MEASURE_KEYS, WINDOW_MEASURE_KEYS, CLIENT_VERBS, DEFAULT_DELAY.input 과 같다(src/web/protocol.test.ts 가 대조한다).
    var ATTR = { act: 'data-act', args: 'data-args', val: 'data-val', key: 'data-key', self: 'data-self', buttons: 'data-buttons', dragtype: 'data-dragtype', prevent: 'data-prevent', stop: 'data-stop', fields: 'data-fields', measure: 'data-measure', observe: 'data-observe', client: 'data-client', clientArg: 'data-client-arg', delay: 'data-delay', detach: 'data-detach', files: 'data-files', item: 'data-item', morphSkip: 'data-morph-skip' }
    var EVENTS = ['click', 'dblclick', 'contextmenu', 'mousedown', 'mouseup', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave', 'mousemove', 'pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerenter', 'pointerleave', 'input', 'change', 'submit', 'keydown', 'keyup', 'keypress', 'focus', 'blur', 'focusin', 'focusout', 'dragstart', 'dragend', 'dragenter', 'dragover', 'dragleave', 'drop', 'paste', 'cut', 'copy', 'touchstart', 'touchend', 'touchmove', 'touchcancel', 'scroll', 'wheel', 'animationstart', 'animationend', 'transitionend']
    var NON_BUBBLING = ['mouseenter', 'mouseleave', 'pointerenter', 'pointerleave', 'focus', 'blur', 'scroll', 'render', 'longpress', 'visible', 'hidden', 'elresize', 'tap', 'doubletap']
    var CAPTURE = { clickcapture: 'click', submitcapture: 'submit' }
    var DOC_EVENTS = { docclick: 'click', doccontextmenu: 'contextmenu', docmousedown: 'mousedown', docmouseup: 'mouseup', docmousemove: 'mousemove', dockeydown: 'keydown', dockeyup: 'keyup', docpointerdown: 'pointerdown', docpointermove: 'pointermove', docpointerup: 'pointerup', doctouchstart: 'touchstart', doctouchmove: 'touchmove', doctouchend: 'touchend', docscroll: 'scroll', docselectionchange: 'selectionchange', docdragend: 'dragend', docdrop: 'drop', docvisibilitychange: 'visibilitychange', winresize: 'resize', winblur: 'blur', winfocus: 'focus' }
    var WINDOW_EVENTS = ['winresize', 'winblur', 'winfocus']
    var SYNTHETIC = ['render', 'longpress', 'visible', 'hidden', 'elresize', 'tap', 'doubletap']
    var COALESCED = ['pointermove', 'mousemove', 'touchmove', 'scroll', 'wheel', 'dragover', 'docpointermove', 'docmousemove', 'doctouchmove', 'docscroll', 'winresize', 'elresize']
    var FIELDS = ['key', 'ctrlKey', 'shiftKey', 'altKey', 'metaKey', 'clientX', 'clientY', 'pageX', 'pageY', 'button', 'dataTransferTypes', 'buttons', 'pointerId', 'pointerType', 'deltaX', 'deltaY', 'deltaMode', 'detail', 'repeat', 'isComposing', 'code', 'offsetX', 'offsetY', 'touchX', 'touchY', 'dragData', 'selectionStart', 'selectionEnd', 'selectionText']
    var ELEMENT_MEASURE = ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight', 'scrollTop', 'scrollLeft', 'offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'left', 'top', 'right', 'bottom', 'width', 'height']
    var WINDOW_MEASURE = ['innerWidth', 'innerHeight', 'scrollX', 'scrollY']
    var VERBS = ['open-url', 'copy-text', 'drop-effect-files', 'drop-effect', 'drag-set-data', 'pointer-capture', 'pointer-release', 'autosize', 'segmented-indicator', 'scroll-into-view', 'scroll-to', 'select-all', 'set-selection', 'blur', 'click', 'keep-alive-sound', 'focus', 'window-close', 'textarea-highlight', 'textarea-autocomplete', 'textarea-keydown', 'textarea-hide-autocomplete']
    var INPUT_DELAY = 150

    // 아래는 표 밖의 이 파일 안 약속이다.
    // 요소 크기 가운데 getBoundingClientRect 에서 읽는 것
    var RECT_KEYS = ['left', 'top', 'right', 'bottom', 'width', 'height']
    // 요소 위임에서 preventDefault 를 쓸 수 있도록 passive 가 아니게 듣는 이벤트
    var NON_PASSIVE = ['touchstart', 'touchmove', 'wheel']
    // 원본 reference/src/ts/gui/longtouch.ts 의 TIME_MS
    var LONGPRESS_MS = 500
    // 원본 reference/src/lib/Others/HypaV3Modal/utils.ts 의 DOUBLE_TAP_DELAY
    var DOUBLE_TAP_MS = 300

    // ---- 서버와 주고받기 ----

    function reloadOnLostSession(status) {
        if (status === 401 || status === 410) {
            win.location.reload()
            return true
        }
        return false
    }

    function post(url, body) {
        return win.fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(body),
            credentials: 'same-origin',
        }).then(function (res) {
            if (reloadOnLostSession(res.status)) throw new Error('세션이 없다')
            if (!res.ok) throw new Error('요청이 거절됐다: ' + res.status)
            return res.json()
        })
    }

    // 파일 하나를 올린다(본문이 파일 바이트라서 브라우저가 디스크에서 바로 흘려 보낸다).
    function uploadFile(file) {
        return win.fetch('/_/upload', {
            method: 'POST',
            headers: {
                'content-type': file.type || 'application/octet-stream',
                'x-file-name': encodeURIComponent(file.name),
            },
            body: file,
            credentials: 'same-origin',
        }).then(function (res) {
            if (reloadOnLostSession(res.status)) throw new Error('세션이 없다')
            if (!res.ok) throw new Error('올리지 못했다: ' + res.status)
            return res.json()
        })
    }

    // 파일 여러 개를 차례로 올린다. 올린 것의 { uploadId, name, type, size } 목록을 돌려준다.
    function uploadFiles(files) {
        var refs = []
        var chain = Promise.resolve()
        Array.prototype.forEach.call(files, function (file) {
            chain = chain.then(function () {
                return uploadFile(file).then(function (ref) { refs.push(ref) })
            })
        })
        return chain.then(function () { return refs })
    }

    function sendAct(name, args, input, options) {
        var body = { name: name, args: args, input: input }
        if (options && options.detach) body.detach = true
        return post('/_/act', body).then(function (response) {
            if (response && response.sync) R.regions.apply(response.sync)
            return response
        })
    }

    // ---- 속성 읽기 ----

    // 이벤트 이름에 따른 속성 이름 뒤 글자: click 은 없고, 나머지는 '-<이벤트>'
    function suffix(type) {
        return type === 'click' ? '' : '-' + type
    }

    function parseArgs(text) {
        if (text === null) return null
        try { return JSON.parse(text) } catch (e) { return null }
    }

    function isNonBubbling(type) {
        return NON_BUBBLING.indexOf(type) >= 0
    }

    // 이 이벤트 이름의 동작·verb 가 달려 있는지
    function hasEvent(el, type) {
        var s = suffix(type)
        return el.hasAttribute(ATTR.act + s) || el.hasAttribute(ATTR.client + s)
    }

    // ---- 키 조건 ----
    // 'Enter'(modifier 는 따지지 않는다), 'ctrl+Enter'(그 modifier 가 눌려 있다), '^ctrl+alt+x'(modifier 가 정확히 그 조합), '*'(아무 키), 'ctrl++'(키 '+').
    // 쉼표로 나눈 조건 가운데 하나라도 맞으면 참이다. 대소문자를 가리지 않는다. 키가 없는 이벤트는 key 를 ''로 본다.

    var MODIFIERS = ['ctrl', 'shift', 'alt', 'meta']

    function parseCondition(text) {
        var item = text.trim()
        var exact = false
        if (item.charAt(0) === '^') {
            exact = true
            item = item.slice(1)
        }
        if (item === '') return null
        var key
        var modifierText
        if (item === '+') {
            key = '+'
            modifierText = ''
        } else if (item.length >= 2 && item.slice(-2) === '++') {
            key = '+'
            modifierText = item.slice(0, -2)
        } else {
            var index = item.lastIndexOf('+')
            key = index < 0 ? item : item.slice(index + 1)
            modifierText = index < 0 ? '' : item.slice(0, index)
        }
        var modifiers = []
        if (modifierText !== '') {
            var names = modifierText.split('+')
            for (var i = 0; i < names.length; i++) {
                var name = names[i].trim().toLowerCase()
                if (MODIFIERS.indexOf(name) < 0) return null
                modifiers.push(name)
            }
        }
        if (key === '') return null
        return { exact: exact, key: key.toLowerCase(), modifiers: modifiers }
    }

    function isPressed(event, modifier) {
        return !!event[modifier + 'Key']
    }

    function keyMatches(spec, event) {
        // 한글·일본어 등 IME 조합 중 Enter 는 전송이나 preventDefault 를 걸지 않는다.
        if (event.isComposing || event.keyCode === 229) return false
        var items = spec.split(',')
        var eventKey = String(event.key === undefined || event.key === null ? '' : event.key).toLowerCase()
        for (var i = 0; i < items.length; i++) {
            var condition = parseCondition(items[i])
            if (!condition) continue
            if (condition.key !== '*' && condition.key !== eventKey) continue
            var ok = true
            for (var j = 0; j < condition.modifiers.length && ok; j++) {
                if (!isPressed(event, condition.modifiers[j])) ok = false
            }
            if (ok && condition.exact) {
                for (var k = 0; k < MODIFIERS.length && ok; k++) {
                    if (isPressed(event, MODIFIERS[k]) && condition.modifiers.indexOf(MODIFIERS[k]) < 0) ok = false
                }
            }
            if (ok) return true
        }
        return false
    }

    // ---- 조건(data-key, data-self, data-buttons, data-dragtype) ----

    function dragTypesOf(event) {
        return Array.from((event.dataTransfer && event.dataTransfer.types) || [])
    }

    // 조건이 모두 맞으면 참이다. 속성이 없는 조건은 따지지 않는다. 조건을 따질 수 없는 이벤트(buttons 가 없는 이벤트, dataTransfer 가 없는 이벤트)는 맞지 않는 것으로 본다.
    function conditionsMet(el, event, type) {
        var s = suffix(type)
        var keys = el.getAttribute(ATTR.key + s)
        if (keys !== null && !keyMatches(keys, event)) return false
        if (el.hasAttribute(ATTR.self + s) && event.target !== el) return false
        var buttons = el.getAttribute(ATTR.buttons + s)
        if (buttons !== null) {
            var bits = parseInt(buttons, 10)
            if (typeof event.buttons !== 'number' || !(bits > 0) || (event.buttons & bits) === 0) return false
        }
        var dragtype = el.getAttribute(ATTR.dragtype + s)
        if (dragtype !== null) {
            if (!event.dataTransfer || dragTypesOf(event).indexOf(dragtype) < 0) return false
        }
        return true
    }

    // ---- 입력값 ----

    // data-val: self, text, checked, #<id>. 속성이 없으면 null
    function readValue(el, source) {
        if (source === null) return null
        if (source === 'self') return el.value === undefined ? null : el.value
        if (source === 'text') return el.textContent
        if (source === 'checked') return !!el.checked
        if (source.charAt(0) === '#') {
            var target = doc.getElementById(source.slice(1))
            return target && target.value !== undefined ? target.value : null
        }
        return null
    }

    function nullIfUndefined(value) {
        return value === undefined ? null : value
    }

    // 입력칸(selectionStart 를 가진 요소)의 선택 위치. 이벤트 대상이 입력칸이면 그것, 아니면 이 요소의 것.
    function selectionOf(el, event, name) {
        var holder = event.target && typeof event.target[name] === 'number' ? event.target : el
        var value = holder[name]
        return typeof value === 'number' ? value : null
    }

    // 이 이벤트에서 읽는 필드 하나(이름은 FIELDS 안). 이벤트에 없는 값은 null.
    function readField(name, event, el, type) {
        if (name === 'key') return event.key === undefined || event.key === null ? '' : event.key
        if (name === 'dataTransferTypes') return dragTypesOf(event)
        if (name === 'touchX' || name === 'touchY') {
            var touch = event.changedTouches && event.changedTouches[0]
            if (!touch) return null
            return name === 'touchX' ? nullIfUndefined(touch.clientX) : nullIfUndefined(touch.clientY)
        }
        if (name === 'dragData') {
            var dragtype = el.getAttribute(ATTR.dragtype + suffix(type))
            if (dragtype === null || !event.dataTransfer || typeof event.dataTransfer.getData !== 'function') return null
            return event.dataTransfer.getData(dragtype)
        }
        if (name === 'selectionStart' || name === 'selectionEnd') return selectionOf(el, event, name)
        if (name === 'selectionText') {
            var selection = win.getSelection ? win.getSelection() : null
            return selection ? selection.toString() : ''
        }
        return nullIfUndefined(event[name])
    }

    // data-fields: 쉼표로 구분한 이벤트 필드 이름. 정해진 이름(FIELDS)만 읽는다.
    function readFields(el, event, type) {
        var text = el.getAttribute(ATTR.fields + suffix(type))
        if (text === null) return null
        var fields = {}
        text.split(',').forEach(function (raw) {
            var name = raw.trim()
            if (FIELDS.indexOf(name) >= 0) fields[name] = readField(name, event, el, type)
        })
        return fields
    }

    // ---- 크기 재기(data-measure) ----

    function finiteOr0(value) {
        return typeof value === 'number' && isFinite(value) ? value : 0
    }

    function measureElement(target) {
        var rect = target.getBoundingClientRect()
        var out = {}
        ELEMENT_MEASURE.forEach(function (name) {
            out[name] = finiteOr0(RECT_KEYS.indexOf(name) >= 0 ? rect[name] : target[name])
        })
        return out
    }

    function measureWindow() {
        var out = {}
        WINDOW_MEASURE.forEach(function (name) { out[name] = finiteOr0(win[name]) })
        return out
    }

    // 대상 하나: window, self, #<id>. 없는 요소와 모르는 대상은 null.
    function measureTarget(el, token) {
        if (token === 'window') return measureWindow()
        var target = null
        if (token === 'self') target = el
        else if (token.charAt(0) === '#') target = doc.getElementById(token.slice(1))
        return target ? measureElement(target) : null
    }

    function readMeasures(el, type) {
        var text = el.getAttribute(ATTR.measure + suffix(type))
        if (text === null) return null
        var measures = {}
        text.split(',').forEach(function (raw) {
            var token = raw.trim()
            if (token !== '') measures[token] = measureTarget(el, token)
        })
        return measures
    }

    // 이 이벤트가 싣고 온 파일(input type=file 의 change, drop, paste). 없으면 null. 이벤트가 끝나면 못 읽는 것이 있어 바로 복사한다.
    function filesOf(el, event, type) {
        var list = null
        if (type === 'drop' && event.dataTransfer && event.dataTransfer.files) list = event.dataTransfer.files
        else if (type === 'paste' && event.clipboardData && event.clipboardData.files) list = event.clipboardData.files
        else if (type === 'change' && event.target && event.target.nodeName === 'INPUT' && event.target.type === 'file') list = event.target.files
        if (!list || list.length === 0) return null
        var files = Array.prototype.slice.call(list)
        // data-files: 앞에서부터 그 수만큼만 올린다(양의 정수가 아니면 전부).
        var limit = el.getAttribute(ATTR.files + suffix(type))
        if (limit !== null && /^[1-9][0-9]*$/.test(limit.trim())) files = files.slice(0, parseInt(limit, 10))
        return files
    }

    // 서버로 보낼 입력값. { name, args, input } 의 input. 필드와 크기 재기가 없으면 값 그대로, 있으면 { value, fields?, measures? }.
    function collectInput(el, event, type) {
        var value = readValue(el, el.getAttribute(ATTR.val + suffix(type)))
        var fields = readFields(el, event, type)
        var measures = readMeasures(el, type)
        if (fields === null && measures === null) return value
        var input = { value: value }
        if (fields !== null) input.fields = fields
        if (measures !== null) input.measures = measures
        return input
    }

    function isWrapped(input) {
        return input !== null && typeof input === 'object' && !Array.isArray(input)
    }

    // ---- 보내는 순서 ----
    // 글자 입력은 서로 순서를 지켜 하나씩 보낸다. 다른 동작은 먼저 모아 둔 입력을 모두 보낸 뒤에 보낸다(서버가 최신 글을 보고 처리한다).

    var inputChain = Promise.resolve()
    var pending = new Set()
    var debounced = new WeakMap()
    var coalescing = new WeakMap()

    function enqueueInput(run) {
        inputChain = inputChain.then(run).catch(function (e) { win.console.error(e) })
        return inputChain
    }

    function fire(entry) {
        if (!pending.has(entry)) return
        pending.delete(entry)
        win.clearTimeout(entry.timer)
        enqueueInput(entry.run)
    }

    function flushPending() {
        Array.from(pending).forEach(fire)
    }

    // 지연(data-delay, 없으면 input 은 INPUT_DELAY, 나머지는 0)
    function delayOf(el, type) {
        var text = el.getAttribute(ATTR.delay + suffix(type))
        if (text === null) return type === 'input' ? INPUT_DELAY : 0
        return Math.max(0, parseInt(text, 10) || 0)
    }

    function schedule(el, type, name, delay, run) {
        if (delay > 0) {
            // 같은 요소·같은 이벤트·같은 동작의 연달은 이벤트는 마지막 것만 보낸다.
            var bucket = debounced.get(el)
            if (!bucket) {
                bucket = Object.create(null)
                debounced.set(el, bucket)
            }
            var id = type + '|' + name
            var old = bucket[id]
            if (old) {
                win.clearTimeout(old.timer)
                pending.delete(old)
            }
            var entry = { run: run, timer: 0 }
            entry.timer = win.setTimeout(function () { fire(entry) }, delay)
            bucket[id] = entry
            pending.add(entry)
            return
        }
        if (type === 'input') {
            enqueueInput(run)
            return
        }
        flushPending()
        inputChain.then(run).catch(function (e) { win.console.error(e) })
    }

    // 밀리는 이벤트(COALESCED): 같은 요소·같은 이벤트의 앞 요청이 응답을 기다리는 동안 새로 온 것은 마지막 하나만 남겨 응답 뒤에 보낸다.
    function coalesce(el, type, run) {
        return function () {
            var table = coalescing.get(el)
            if (!table) {
                table = Object.create(null)
                coalescing.set(el, table)
            }
            var state = table[type]
            if (!state) {
                state = { busy: false, next: null }
                table[type] = state
            }
            if (state.busy) {
                state.next = run
                return Promise.resolve()
            }
            return startCoalesced(state, run)
        }
    }

    function startCoalesced(state, run) {
        state.busy = true
        var finish = function () {
            state.busy = false
            if (state.next) {
                var next = state.next
                state.next = null
                startCoalesced(state, next).catch(function (e) { win.console.error(e) })
            }
        }
        return Promise.resolve().then(run).then(function () { finish() }, function (e) {
            finish()
            throw e
        })
    }

    // ---- data-client verb ----

    function runVerb(el, event, type) {
        var verb = el.getAttribute(ATTR.client + suffix(type))
        if (verb === null) return
        var arg = el.getAttribute(ATTR.clientArg + suffix(type))
        var fn = R.verbs && Object.prototype.hasOwnProperty.call(R.verbs, verb) ? R.verbs[verb] : null
        if (!fn) {
            win.console.warn('구현되지 않은 data-client verb 이다: ' + verb)
            return
        }
        try {
            fn(el, event, arg, type)
        } catch (e) {
            win.console.error(e)
        }
    }

    // ---- 이벤트 처리 ----

    // 요소 하나에서 이 이벤트를 처리한다. data-stop 이 처리되었으면 true(더 올라가지 않는다).
    function processElement(el, event, type) {
        var s = suffix(type)
        var name = el.getAttribute(ATTR.act + s)
        var hasClient = el.hasAttribute(ATTR.client + s)
        var prevent = el.hasAttribute(ATTR.prevent + s)
        var stop = el.hasAttribute(ATTR.stop + s)
        if (name === null && !hasClient && !prevent && !stop) return false
        if (!conditionsMet(el, event, type)) return false
        if (prevent) event.preventDefault()
        if (hasClient) runVerb(el, event, type)
        if (name !== null) {
            var args = parseArgs(el.getAttribute(ATTR.args + s))
            var input = collectInput(el, event, type)
            var files = filesOf(el, event, type)
            var detach = el.hasAttribute(ATTR.detach + s)
            var target = event.target
            // 채팅 본문 안의 risu-trigger / risu-btn / risu-form 은 실제 대상 요소가 있을 때만 속성과 폼 값을 추출해 보낸다.
            if (type === 'clickcapture' && name === 'lib/ChatScreens/Chat.svelte#runButtonTrigger') {
                var btnEl = target && target.closest ? target.closest('[risu-trigger], [risu-btn]') : null
                if (!btnEl || !el.contains(btnEl)) return stop
                input = {
                    triggerName: btnEl.getAttribute('risu-trigger'),
                    triggerId: btnEl.getAttribute('risu-id'),
                    btnEvent: btnEl.getAttribute('risu-btn'),
                }
            } else if (type === 'submitcapture' && name === 'lib/ChatScreens/Chat.svelte#runFormTrigger') {
                var formEl = target && target.closest ? target.closest('form[risu-form]') : null
                if (!formEl || !el.contains(formEl)) return stop
                event.preventDefault()
                var formDataObj = {}
                if (typeof win.FormData === 'function') {
                    new win.FormData(formEl).forEach(function (v, k) {
                        formDataObj[k] = typeof v === 'string' ? v : (v && v.name ? v.name : '')
                    })
                }
                input = {
                    formEvent: formEl.getAttribute('risu-form'),
                    data: formDataObj,
                }
            }
            var send = function () {
                if (!files) return sendAct(name, args, input, { detach: detach })
                return uploadFiles(files).then(function (refs) {
                    if (target && target.nodeName === 'INPUT' && target.type === 'file') target.value = ''
                    var wrapped = isWrapped(input) ? Object.assign({}, input, { files: refs }) : { value: input, files: refs }
                    return sendAct(name, args, wrapped, { detach: detach })
                })
            }
            schedule(el, type, name, delayOf(el, type), COALESCED.indexOf(type) >= 0 ? coalesce(el, type, send) : send)
        }
        return stop
    }

    function stillThere(el) {
        return doc.documentElement.contains(el)
    }

    // 합성 이벤트에 쓰는 가짜 이벤트(요소에서 읽을 값이 없는 이벤트용)
    function syntheticEvent(type, el) {
        return { type: type, target: el, currentTarget: el, cancelBubble: false, preventDefault: function () {}, stopPropagation: function () {} }
    }

    function fireSynthetic(el, type, source) {
        if (!stillThere(el)) return
        processElement(el, source || syntheticEvent(type, el), type)
    }

    // ---- 문서·창 이벤트(doc*, win*) ----
    // 이 요소가 화면에 있는 동안, 문서 어디에서 그 이벤트가 일어나도 이 요소에 단 동작·verb 를 한다. 요소 위임의 올라가는 처리가 끝난 뒤에 한다.

    var docBySourceType = {}
    Object.keys(DOC_EVENTS).forEach(function (name) {
        if (WINDOW_EVENTS.indexOf(name) >= 0) return
        var type = DOC_EVENTS[name]
        docBySourceType[type] = docBySourceType[type] || []
        docBySourceType[type].push(name)
    })

    function runDocumentListeners(name, event) {
        var s = '-' + name
        var selector = '[' + ATTR.act + s + '],[' + ATTR.client + s + '],[' + ATTR.prevent + s + '],[' + ATTR.stop + s + ']'
        Array.prototype.slice.call(doc.querySelectorAll(selector)).forEach(function (el) {
            if (stillThere(el)) processElement(el, event, name)
        })
    }

    // ---- 길게 누르기(longpress) ----
    // 원본 reference/src/ts/gui/longtouch.ts: 요소 안에서 mousedown 이 일어나면 500ms 를 센다. 그동안 창의 mousemove 나 요소 안의 mouseup 이 오면 그만둔다.

    var presses = []

    function startLongPress(el, event) {
        var press = { el: el, event: event, timer: 0 }
        press.timer = win.setTimeout(function () {
            var index = presses.indexOf(press)
            if (index >= 0) presses.splice(index, 1)
            fireSynthetic(el, 'longpress', event)
        }, LONGPRESS_MS)
        presses.push(press)
    }

    function cancelLongPresses(inside) {
        presses = presses.filter(function (press) {
            if (inside && !(inside === press.el || press.el.contains(inside))) return true
            win.clearTimeout(press.timer)
            return false
        })
    }

    // ---- 탭, 두 번 탭(tap, doubletap) ----
    // 원본 reference/src/lib/Others/HypaV3Modal/utils.ts 의 handleDualAction.

    var tapStates = new WeakMap()

    function dualTap(el, event, type) {
        var hasTap = hasEvent(el, 'tap')
        var hasDouble = hasEvent(el, 'doubletap')
        if (!hasTap && !hasDouble) return
        if ('ontouchend' in win) {
            if (type !== 'touchend') return
            var state = tapStates.get(el)
            if (!state) {
                state = { last: 0, timer: 0 }
                tapStates.set(el, state)
            }
            var now = win.Date.now()
            var length = now - state.last
            if (length < DOUBLE_TAP_MS && length > 0) {
                event.preventDefault()
                win.clearTimeout(state.timer)
                state.last = 0
                fireSynthetic(el, 'doubletap', event)
            } else {
                state.last = now
                state.timer = win.setTimeout(function () {
                    if (state.last === now) fireSynthetic(el, 'tap', event)
                }, DOUBLE_TAP_MS)
            }
        } else if (type === 'click') {
            fireSynthetic(el, event.shiftKey ? 'doubletap' : 'tap', event)
        }
    }

    // 요소 위임으로 올라가는 요소마다 하는, DOM 이벤트에서 만들어지는 합성 이벤트
    function synthesizeFrom(el, event, type) {
        if (type === 'mousedown' && hasEvent(el, 'longpress')) startLongPress(el, event)
        if (type === 'click' || type === 'touchend') dualTap(el, event, type)
    }

    // ---- 이벤트 하나를 처리한다 ----

    // 대상 요소의 조상(자신 포함)을 안쪽부터 모은다.
    function ancestorsOf(node) {
        var list = []
        for (var el = node; el && el.nodeType === 1; el = el.parentElement) list.push(el)
        return list
    }

    // 내려가는 단계(clickcapture, submitcapture): 바깥 요소부터 안쪽 순서로 처리한다. data-stop 이 되었으면 true.
    function captureWalk(event, node, captureType) {
        var list = ancestorsOf(node).reverse()
        for (var i = 0; i < list.length; i++) {
            if (processElement(list[i], event, captureType)) return true
            if (event.cancelBubble) return true
        }
        return false
    }

    // 올라가는 단계. 거품이 이는 이벤트는 target 부터 document 까지 올라가며 요소마다 처리하고, 거품이 없는 이벤트는 target 자신만 처리한다.
    // data-stop 이 되었거나 verb 가 브라우저의 stopPropagation 을 불렀으면 true. data-stop 은 위쪽 요소의 처리를 막을 뿐 브라우저의 stopPropagation 을 부르지 않는다
    // (document 의 capture 단계에서 부르면 target 쪽 다른 듣는 곳까지 막는다).
    function bubbleWalk(event, node, type) {
        if (isNonBubbling(type)) {
            if (node) return processElement(node, event, type)
            return false
        }
        for (var el = node; el && el.nodeType === 1; el = el.parentElement) {
            synthesizeFrom(el, event, type)
            if (processElement(el, event, type)) return true
            // verb 가 브라우저의 stopPropagation 을 불렀으면(예: textarea-keydown 의 Enter) 위쪽 요소는 처리하지 않는다. 원본에서 stopPropagation 이 위쪽 핸들러를 막는 것과 같다.
            if (event.cancelBubble) return true
        }
        return false
    }

    function handle(event, typeOverride) {
        var type = typeOverride || event.type
        if (type === 'input' && event.isComposing) return
        var node = event.target
        if (!node || node.nodeType !== 1) node = node && node.parentElement
        // 길게 누르기는 창의 mousemove 와 요소 안의 mouseup 에서 그만둔다.
        if (type === 'mousemove') cancelLongPresses(null)
        else if (type === 'mouseup') cancelLongPresses(node)
        var stopped = false
        Object.keys(CAPTURE).forEach(function (captureType) {
            if (!stopped && CAPTURE[captureType] === type && node) stopped = captureWalk(event, node, captureType)
        })
        if (!stopped) stopped = bubbleWalk(event, node, type)
        if (!stopped && docBySourceType[type]) {
            docBySourceType[type].forEach(function (name) { runDocumentListeners(name, event) })
        }
    }

    // ---- 보이는지, 크기가 바뀌는지 지켜보기(visible, hidden, elresize) ----

    var watched = new WeakMap()

    function observeOptionsOf(el) {
        var text = el.getAttribute(ATTR.observe + '-visible')
        if (text === null) text = el.getAttribute(ATTR.observe + '-hidden')
        // 속성이 아예 없으면 원본 UI/GUI/LazyPortal.svelte 의 옵션
        if (text === null) return { threshold: 0.5, ratio: 0.5 }
        var parsed = parseArgs(text)
        return parsed !== null && typeof parsed === 'object' ? parsed : {}
    }

    function watchVisibility(el, record) {
        if (record.io || !win.IntersectionObserver) return
        var options = observeOptionsOf(el)
        var wantsHidden = hasEvent(el, 'hidden')
        var keep = options.repeat === true || wantsHidden
        var seen = false
        var observerInit = { threshold: options.threshold === undefined ? 0 : options.threshold }
        if (typeof options.margin === 'string') observerInit.rootMargin = options.margin
        var io = new win.IntersectionObserver(function (entries) {
            var entry = entries[entries.length - 1]
            if (!entry) return
            if (!stillThere(el)) {
                io.disconnect()
                record.io = null
                return
            }
            var visibleNow = typeof options.ratio === 'number' ? entry.intersectionRatio > options.ratio : !!entry.isIntersecting
            if (visibleNow && !seen) {
                seen = true
                if (!keep) {
                    io.disconnect()
                    record.io = null
                }
                fireSynthetic(el, 'visible')
            } else if (!visibleNow && seen) {
                seen = false
                fireSynthetic(el, 'hidden')
            }
        }, observerInit)
        record.io = io
        io.observe(el)
    }

    // 원본 Others/WelcomeRisu.svelte 의 trackOverflow: 요소와 그 자식들의 크기를 지켜본다.
    function watchSize(el, record) {
        if (record.ro || !win.ResizeObserver) return
        var ro = new win.ResizeObserver(function () {
            if (!stillThere(el)) {
                ro.disconnect()
                record.ro = null
                return
            }
            fireSynthetic(el, 'elresize')
        })
        record.ro = ro
        ro.observe(el)
        Array.prototype.forEach.call(el.children, function (child) { ro.observe(child) })
    }

    function watchSelector() {
        var parts = []
        ;['visible', 'hidden', 'elresize'].forEach(function (name) {
            parts.push('[' + ATTR.act + '-' + name + ']', '[' + ATTR.client + '-' + name + ']')
        })
        return parts.join(',')
    }

    var WATCH_SELECTOR = watchSelector()

    function register(el) {
        var record = watched.get(el)
        if (!record) {
            record = { io: null, ro: null }
            watched.set(el, record)
        }
        if (hasEvent(el, 'visible') || hasEvent(el, 'hidden')) watchVisibility(el, record)
        if (hasEvent(el, 'elresize')) watchSize(el, record)
    }

    function scanWatched(root) {
        if (!root || root.nodeType !== 1) return
        if (root.matches(WATCH_SELECTOR)) register(root)
        Array.prototype.forEach.call(root.querySelectorAll(WATCH_SELECTOR), register)
    }

    function installWatchers() {
        scanWatched(doc.documentElement)
        if (!win.MutationObserver) return
        var attributeFilter = []
        ;['visible', 'hidden', 'elresize'].forEach(function (name) {
            attributeFilter.push(ATTR.act + '-' + name, ATTR.client + '-' + name)
        })
        new win.MutationObserver(function (records) {
            records.forEach(function (record) {
                if (record.type === 'attributes') {
                    scanWatched(record.target)
                    return
                }
                Array.prototype.forEach.call(record.addedNodes, scanWatched)
            })
        }).observe(doc.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: attributeFilter })
    }

    // 이벤트 이름 render: 영역이 그려진 뒤, 그려진 범위 안의 data-client-render 요소마다 verb 를 실행한다.
    var rendered = new WeakSet()

    function runRender(elements) {
        Array.prototype.forEach.call(elements, function (el) {
            var created = !rendered.has(el)
            rendered.add(el)
            runVerb(el, { type: 'render', created: created }, 'render')
        })
    }

    function install() {
        EVENTS.forEach(function (type) {
            var capture = NON_PASSIVE.indexOf(type) >= 0 ? { capture: true, passive: false } : true
            doc.addEventListener(type, function (event) { handle(event) }, capture)
        })
        // 한글 같은 조합 입력은 조합이 끝났을 때 한 번 보낸다.
        doc.addEventListener('compositionend', function (event) { handle(event, 'input') }, true)
        // 요소 위임으로 오지 않는 문서·창 이벤트
        Object.keys(DOC_EVENTS).forEach(function (name) {
            var type = DOC_EVENTS[name]
            if (WINDOW_EVENTS.indexOf(name) >= 0) {
                // 창 자신에게 온 것만(요소의 blur·focus 는 창에 올라오지 않는다)
                win.addEventListener(type, function (event) { runDocumentListeners(name, event) })
            } else if (EVENTS.indexOf(type) < 0) {
                doc.addEventListener(type, function (event) { runDocumentListeners(name, event) })
            }
        })
        installWatchers()
    }

    R.actions = {
        install: install,
        handle: handle,
        post: post,
        uploadFiles: uploadFiles,
        sendAct: sendAct,
        flushPending: flushPending,
        keyMatches: keyMatches,
        runRender: runRender,
    }
})(window)
