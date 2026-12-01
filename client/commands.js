// 서버가 보낸 '브라우저에서만 되는 일'의 명령을 실행한다: 소리 재생, 음성 합성, 브라우저 알림, 내려받기 시작, 주소 열기, 파일 고르기,
// 클립보드 쓰기, 전체 화면, 알림 권한, 뿌리 요소(html, body)의 CSS 변수·class·속성 쓰기, 요소 만지기(초점·스크롤·class).
// 명령 모양은 src/web/protocol.ts 의 BrowserCommand. 답이 필요한 명령(id 가 있는 것)은 끝나면 POST /_/reply 로 답한다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var doc = win.document

    var audioContext = null
    // 가장 나중에 시작한 소리(멈추기는 이 소리 하나만 멈춘다)
    var lastSource = null

    function reply(id, ok, result, error) {
        return R.actions.post('/_/reply', { id: id, ok: ok, result: result, error: error }).catch(function (e) {
            win.console.error(e)
        })
    }

    function getAudioContext() {
        if (!audioContext) {
            var Ctor = win.AudioContext || win.webkitAudioContext
            if (!Ctor) throw new Error('이 브라우저는 소리 재생을 지원하지 않는다')
            audioContext = new Ctor()
        }
        return audioContext
    }

    function playAudio(cmd) {
        var ctx = getAudioContext()
        return win.fetch(cmd.url, { credentials: 'same-origin' })
            .then(function (res) {
                if (!res.ok) throw new Error('소리를 받지 못했다: ' + res.status)
                return res.arrayBuffer()
            })
            .then(function (buffer) { return ctx.decodeAudioData(buffer) })
            .then(function (decoded) {
                var source = ctx.createBufferSource()
                source.buffer = decoded
                var gain = ctx.createGain()
                if (typeof cmd.volume === 'number') gain.gain.value = cmd.volume
                source.connect(gain)
                gain.connect(ctx.destination)
                source.start()
                lastSource = source
                return null
            })
    }

    function speak(cmd) {
        var synth = win.speechSynthesis
        if (!synth || !win.SpeechSynthesisUtterance) throw new Error('이 브라우저는 음성 합성을 지원하지 않는다')
        var utterance = new win.SpeechSynthesisUtterance(cmd.text)
        var voices = synth.getVoices()
        var index = -1
        for (var i = 0; i < voices.length; i++) {
            if (voices[i].name === cmd.voiceName) index = i
        }
        if (voices.length > 0) utterance.voice = voices[index >= 0 ? index : 0]
        synth.speak(utterance)
        return Promise.resolve(null)
    }

    function stopAudio() {
        if (lastSource) {
            try { lastSource.stop() } catch (e) { /* 이미 끝났다 */ }
            lastSource = null
        }
        if (win.speechSynthesis) win.speechSynthesis.cancel()
    }

    function getVoices() {
        var synth = win.speechSynthesis
        if (!synth) return Promise.resolve([])
        return Promise.resolve(synth.getVoices().map(function (v) { return v.name }))
    }

    function notify(cmd) {
        var Notification = win.Notification
        if (!Notification) return Promise.resolve(false)
        return Promise.resolve(Notification.requestPermission()).then(function (permission) {
            if (permission !== 'granted') return false
            var options = {}
            if (cmd.body) options.body = cmd.body
            if (cmd.icon) options.icon = cmd.icon
            new Notification(cmd.title, options)
            return true
        })
    }

    function download(cmd) {
        var a = doc.createElement('a')
        a.href = cmd.url
        a.download = cmd.name
        a.style.display = 'none'
        doc.body.appendChild(a)
        a.click()
        a.remove()
    }

    function openUrl(cmd) {
        win.open(cmd.url, '_blank')
    }

    // 파일 고르기. 사용자 동작 없이는 브라우저가 고르기 창을 막으므로, 막히면 누를 수 있는 단추를 띄운다.
    function pickFile(cmd) {
        return new Promise(function (resolve, reject) {
            var input = doc.createElement('input')
            input.type = 'file'
            if (cmd.accept) input.accept = cmd.accept
            if (cmd.multiple) input.multiple = true
            input.style.display = 'none'
            var button = null
            var finished = false
            function done(fn, value) {
                if (finished) return
                finished = true
                input.remove()
                if (button) button.remove()
                fn(value)
            }
            input.addEventListener('change', function () {
                if (!input.files || input.files.length === 0) {
                    done(resolve, { uploads: [] })
                    return
                }
                R.actions.uploadFiles(input.files).then(function (refs) {
                    done(resolve, { uploads: refs })
                }, function (e) { done(reject, e) })
            })
            input.addEventListener('cancel', function () { done(resolve, { uploads: [] }) })
            doc.body.appendChild(input)
            try {
                if (!win.navigator.userActivation || win.navigator.userActivation.isActive) {
                    input.click()
                    return
                }
            } catch (e) { /* 아래 단추로 */ }
            button = doc.createElement('button')
            button.type = 'button'
            button.textContent = 'Select file'
            button.setAttribute('data-pick-file-button', '')
            button.className = 'fixed bottom-4 right-4 z-[2000] bg-darkbutton hover:bg-selected border border-darkborderc text-textcolor rounded-md shadow-xs px-4 py-2'
            button.addEventListener('click', function () { input.click() })
            doc.body.appendChild(button)
        })
    }

    // 원본: navigator.clipboard.writeText(text) (Chat.svelte:847-855 외). html 이 있으면 Chat.svelte:836-841 처럼 text/plain 과 text/html 을 함께 쓴다.
    function copyText(cmd) {
        var clipboard = win.navigator.clipboard
        var promise
        if (typeof cmd.html === 'string' && clipboard && clipboard.write && win.ClipboardItem) {
            promise = clipboard.write([new win.ClipboardItem({
                'text/plain': new win.Blob([cmd.text], { type: 'text/plain' }),
                'text/html': new win.Blob([cmd.html], { type: 'text/html' }),
            })])
        } else if (clipboard && clipboard.writeText) {
            promise = clipboard.writeText(cmd.text)
        } else {
            promise = Promise.reject(new Error('이 브라우저는 클립보드를 지원하지 않는다'))
        }
        return Promise.resolve(promise).then(function () { return null }, function (e) {
            if (!cmd.legacyFallback) throw e
            // 원본 AlertComp.svelte:98-105
            var textarea = doc.createElement('textarea')
            textarea.value = cmd.text
            doc.body.appendChild(textarea)
            textarea.select()
            doc.execCommand('copy')
            doc.body.removeChild(textarea)
            return null
        })
    }

    // 원본: reference/src/ts/globalApi.svelte.ts:2190-2195 (toggle), util.ts:221-230 (enter, exit: 켜져 있는지 보고 다를 때만)
    function fullscreen(cmd) {
        var isFull = !!doc.fullscreenElement
        var result = null
        if (cmd.mode === 'toggle') {
            result = isFull ? doc.exitFullscreen() : doc.documentElement.requestFullscreen({ navigationUI: 'hide' })
        } else if (cmd.mode === 'enter') {
            if (!isFull) result = doc.documentElement.requestFullscreen({ navigationUI: 'hide' })
        } else if (cmd.mode === 'exit') {
            if (isFull) result = doc.exitFullscreen()
        }
        // 원본은 결과를 기다리지 않는다. 거절당해도(사용자 동작 없이는 막힌다) 화면에 알릴 일이 아니다.
        if (result && result.catch) result.catch(function (e) { win.console.warn(e) })
    }

    // 원본: Setting/Pages/Display/NotificationToggle.svelte:15-25
    function notificationPermission(cmd) {
        if (!cmd.request) {
            var permissions = win.navigator.permissions
            if (!permissions || !permissions.query) return Promise.resolve('denied')
            return Promise.resolve(permissions.query({ name: 'notifications' })).then(
                function (status) { return status.state },
                function () { return 'denied' }
            )
        }
        if (!win.Notification) return Promise.reject(new Error('Notification is not defined'))
        return Promise.resolve(win.Notification.requestPermission())
    }

    // 원본: gui/colorscheme.ts, guisize.ts, animation.ts, bootstrap.ts 의 root.style.setProperty. 값이 올바르지 않으면 브라우저의 setProperty 가 버린다.
    function rootElement(cmd) {
        var update = cmd.update || {}
        var el = update.target === 'body' ? doc.body : doc.documentElement
        var names = Object.keys(update.style || {})
        var i
        for (i = 0; i < names.length; i++) {
            var value = update.style[names[i]]
            if (value === null) el.style.removeProperty(names[i])
            else el.style.setProperty(names[i], value)
        }
        var removes = update.removeClasses || []
        for (i = 0; i < removes.length; i++) el.classList.remove(removes[i])
        var adds = update.addClasses || []
        for (i = 0; i < adds.length; i++) el.classList.add(adds[i])
        var attrs = Object.keys(update.attributes || {})
        for (i = 0; i < attrs.length; i++) {
            if (update.attributes[attrs[i]] === null) el.removeAttribute(attrs[i])
            else el.setAttribute(attrs[i], update.attributes[attrs[i]])
        }
    }

    var ELEMENT_WAIT_STEP = 100

    function findTarget(target) {
        if (typeof target.id === 'string') return doc.getElementById(target.id)
        return doc.querySelector(target.selector)
    }

    // 대상이 나타날 때까지 waitMs 동안 100 밀리초마다 찾는다(원본 DefaultChatScreen.svelte:86-91 은 100 밀리초마다 50 번).
    function waitForTarget(target, waitMs) {
        var found = findTarget(target)
        if (found || waitMs <= 0) return Promise.resolve(found)
        return new Promise(function (resolve, reject) {
            var waited = 0
            var timer = win.setInterval(function () {
                waited += ELEMENT_WAIT_STEP
                try {
                    var el = findTarget(target)
                    if (el || waited >= waitMs) {
                        win.clearInterval(timer)
                        resolve(el)
                    }
                } catch (e) {
                    win.clearInterval(timer)
                    reject(e)
                }
            }, ELEMENT_WAIT_STEP)
        })
    }

    function pick(source, keys) {
        var out = {}
        for (var i = 0; i < keys.length; i++) {
            if (source[keys[i]] !== undefined && source[keys[i]] !== null) out[keys[i]] = source[keys[i]]
        }
        return out
    }

    function applyElementOp(el, op) {
        switch (op.op) {
            case 'focus': el.focus(pick(op, ['preventScroll'])); break
            case 'blur': el.blur(); break
            case 'scrollIntoView': el.scrollIntoView(pick(op, ['behavior', 'block', 'inline'])); break
            case 'scrollTo': el.scrollTo(pick(op, ['top', 'left', 'behavior'])); break
            case 'addClass': (op.classes || []).forEach(function (c) { el.classList.add(c) }); break
            case 'removeClass': (op.classes || []).forEach(function (c) { el.classList.remove(c) }); break
            default: throw new Error('모르는 요소 일: ' + op.op)
        }
    }

    // 원본: await tick() 뒤의 focus(), scrollIntoView() 등. 모두 했으면 true, 대상을 못 찾아 건너뛴 것이 있으면 false.
    function elementOps(cmd) {
        var all = true
        var chain = Promise.resolve()
        ;(cmd.ops || []).forEach(function (op) {
            chain = chain.then(function () {
                return waitForTarget(op.target || {}, cmd.waitMs || 0).then(function (el) {
                    if (!el) { all = false; return }
                    applyElementOp(el, op)
                })
            })
        })
        return chain.then(function () { return all })
    }

    // 명령 하나를 실행한다.
    function run(cmd) {
        try {
            switch (cmd.type) {
                case 'playAudio': return settle(cmd, playAudio(cmd))
                case 'speak': return settle(cmd, speak(cmd))
                case 'getVoices': return settle(cmd, getVoices())
                case 'notify': return settle(cmd, notify(cmd))
                case 'pickFile': return settle(cmd, pickFile(cmd))
                case 'copyText': return settle(cmd, copyText(cmd))
                case 'notificationPermission': return settle(cmd, notificationPermission(cmd))
                case 'elementOps': return settle(cmd, elementOps(cmd))
                case 'fullscreen': fullscreen(cmd); return Promise.resolve()
                case 'rootElement': rootElement(cmd); return Promise.resolve()
                case 'stopAudio': stopAudio(); return Promise.resolve()
                case 'download': download(cmd); return Promise.resolve()
                case 'openUrl': openUrl(cmd); return Promise.resolve()
                case 'reload': win.location.reload(); return Promise.resolve()
                default: return cmd.id ? reply(cmd.id, false, null, '모르는 명령: ' + cmd.type) : Promise.resolve()
            }
        } catch (e) {
            return cmd.id ? reply(cmd.id, false, null, String(e && e.message || e)) : Promise.resolve()
        }
    }

    function settle(cmd, promise) {
        return Promise.resolve(promise).then(
            function (result) { return reply(cmd.id, true, result === undefined ? null : result) },
            function (e) { return reply(cmd.id, false, null, String(e && e.message || e)) }
        )
    }

    R.commands = { run: run }
})(window)
