// 브라우저에서만 되는 일(data-client verb)의 표. 표는 src/view/core/actionAttrs.ts 의 CLIENT_VERBS 이고, 여기 있는 것은 그 가운데 이 파일이 구현하는 것이다.
// textarea-* 네 개는 client/textarea.js 가 R.verbs 에 더한다(이 파일 다음에 읽는다). R.verbs 에 없는 verb 는 actions.js 가 console.warn 만 한다.
// verb 는 원본의 DOM 조작 한 덩어리를 그대로 옮긴 것만 둔다. 값을 계산하거나 상태를 들고 판단하지 않는다(autosize, segmented-indicator 가 원본이 그 덩어리 안에서 들던 작은 기억만 가진다).
//
// verb 하나는 function (el, event, arg, type) 이다.
//   el: data-client[-E] 가 달린 요소, arg: data-client-arg[-E] 의 글(없으면 null), type: 이벤트 이름
//   event: 이벤트. 이벤트 이름 render('이 요소가 화면에 그려졌을 때')에서는 { type: 'render', created: 요소가 처음 나타났으면 true } 이다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var doc = win.document
    var SIDEBAR_DRAG_TYPE = 'application/x-risu-sidebar-drag'
    var APP_INTERNAL_DRAG_TYPE = 'application/x-risu-app-internal-drag'
    var DROP_EFFECTS = ['none', 'copy', 'move', 'link']
    var SCROLL_BEHAVIORS = ['auto', 'instant', 'smooth']
    var SCROLL_ALIGNS = ['start', 'center', 'end', 'nearest']

    // ---- 세션 붙들기(조용한 소리) ----
    // 원본: reference/src/ts/keepAliveAudio.ts 의 소리를 브라우저에서 만든다(20Hz, 약 -57 dBFS, 10초, 반복).
    // 원본 App.svelte 의 keepingSessionAlive 처럼, 소리가 재생 중이면 다시 시작하지 않는다.
    var keepAliveAudio = null
    var keepingSessionAlive = false

    function createKeepAliveAudio() {
        var sampleRate = 8000
        var seconds = 10
        var frequency = 20
        var amplitude = 0.002
        var samples = sampleRate * seconds
        var view = new win.DataView(new win.ArrayBuffer(44 + samples * 2))
        function writeString(offset, text) {
            for (var i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
        }
        writeString(0, 'RIFF')
        view.setUint32(4, 36 + samples * 2, true)
        writeString(8, 'WAVE')
        writeString(12, 'fmt ')
        view.setUint32(16, 16, true)
        view.setUint16(20, 1, true)
        view.setUint16(22, 1, true)
        view.setUint32(24, sampleRate, true)
        view.setUint32(28, sampleRate * 2, true)
        view.setUint16(32, 2, true)
        view.setUint16(34, 16, true)
        writeString(36, 'data')
        view.setUint32(40, samples * 2, true)
        for (var i = 0; i < samples; i++) {
            var value = Math.sin(2 * Math.PI * frequency * i / sampleRate) * amplitude
            view.setInt16(44 + i * 2, Math.round(value * 32767), true)
        }
        var audio = new win.Audio(win.URL.createObjectURL(new win.Blob([view.buffer], { type: 'audio/wav' })))
        audio.loop = true
        return audio
    }

    function keepAliveSound() {
        if (keepingSessionAlive) return
        if (!keepAliveAudio) {
            keepAliveAudio = createKeepAliveAudio()
            // 운영체제나 다른 앱이 멈췄다. 다음 일어남에서 다시 시작한다.
            keepAliveAudio.addEventListener('pause', function () { keepingSessionAlive = false })
        }
        keepingSessionAlive = true
        var played = keepAliveAudio.play()
        if (played && played.catch) played.catch(function () { keepingSessionAlive = false })
        if ('mediaSession' in win.navigator && win.MediaMetadata) {
            win.navigator.mediaSession.metadata = new win.MediaMetadata({ title: 'Risuai' })
        }
    }

    // ---- 도우미 ----

    function dragTypes(event) {
        return Array.prototype.slice.call((event && event.dataTransfer && event.dataTransfer.types) || [])
    }

    // render 이벤트에서 요소가 처음 나타난 것이 아니면 true(한 번만 하는 verb 는 이때 그만둔다)
    function renderedAgain(event) {
        return !!event && event.type === 'render' && !event.created
    }

    // 인자 글을 JSON 으로 푼다. 없거나 틀리면 null.
    function parseArg(arg) {
        if (arg === null || arg === undefined) return null
        try {
            var parsed = JSON.parse(arg)
            return parsed !== null && typeof parsed === 'object' ? parsed : null
        } catch (e) {
            win.console.warn('data-client-arg 가 JSON 이 아니다: ' + arg)
            return null
        }
    }

    // 대상: self 나 없음 = 이 요소, window = 창, 그 밖의 글 = CSS 선택자의 첫 요소(없으면 null)
    function targetOf(el, spec) {
        if (spec === undefined || spec === null || spec === 'self') return el
        if (spec === 'window') return win
        if (typeof spec !== 'string') return null
        try {
            return doc.querySelector(spec)
        } catch (e) {
            return null
        }
    }

    // ---- 글칸 높이 맞춤(autosize) ----
    // 원본 reference/src/lib/UI/GUI/TextAreaResizable.svelte 의 resize 와 handleInput. previousScrollHeight 는 요소마다 하나이다.
    var previousScrollHeight = new win.WeakMap()

    function resizeTextarea(el) {
        el.style.height = '0px'
        el.style.height = 'calc(' + el.scrollHeight + 'px + 1rem)'
    }

    function autosize(el, event) {
        if (event && event.type === 'render') {
            resizeTextarea(el)
            return
        }
        if (el.scrollHeight !== (previousScrollHeight.get(el) || 0)) {
            previousScrollHeight.set(el, el.scrollHeight)
            resizeTextarea(el)
        }
    }

    // ---- 미끄러지는 표시(segmented-indicator) ----
    // 원본 reference/src/lib/UI/GUI/SegmentedControl.svelte 의 updateIndicator 와 mounted(처음에는 transition 없이).
    var segmentedSeen = new win.WeakSet()

    function indicatorStyle(container) {
        var active = container.querySelector('[data-segment-btn].segmented-btn-active')
        if (!active) return ''
        var containerRect = container.getBoundingClientRect()
        var buttonRect = active.getBoundingClientRect()
        var x = buttonRect.left - containerRect.left
        var width = buttonRect.width
        return 'transform: translateX(' + x + 'px); width: ' + width + 'px;'
    }

    function segmentedIndicator(el) {
        var indicator = el.querySelector('.segmented-indicator')
        if (!indicator) return
        var first = !segmentedSeen.has(el)
        if (first) {
            segmentedSeen.add(el)
            indicator.classList.add('no-transition')
        }
        var style = indicatorStyle(el)
        if (style === '') indicator.removeAttribute('style')
        else indicator.setAttribute('style', style)
        if (first) {
            win.requestAnimationFrame(function () { indicator.classList.remove('no-transition') })
        }
    }

    // ---- 스크롤 ----

    function scrollIntoViewVerb(el, event, arg) {
        if (renderedAgain(event)) return
        var options = parseArg(arg) || {}
        var target = targetOf(el, options.target)
        if (!target || typeof target.scrollIntoView !== 'function') return
        var init = {}
        if (SCROLL_BEHAVIORS.indexOf(options.behavior) >= 0) init.behavior = options.behavior
        if (SCROLL_ALIGNS.indexOf(options.block) >= 0) init.block = options.block
        if (SCROLL_ALIGNS.indexOf(options.inline) >= 0) init.inline = options.inline
        target.scrollIntoView(init)
    }

    // top·left 값: 수(픽셀), 'end', { client: 비율 }. 모르는 값은 undefined.
    function scrollAmount(measured, value, vertical) {
        if (typeof value === 'number' && isFinite(value)) return value
        if (value === 'end') return vertical ? measured.scrollHeight : measured.scrollWidth
        if (value !== null && typeof value === 'object' && typeof value.client === 'number' && isFinite(value.client)) {
            return value.client * (vertical ? measured.clientHeight : measured.clientWidth)
        }
        return undefined
    }

    function scrollToVerb(el, event, arg) {
        if (renderedAgain(event)) return
        var options = parseArg(arg) || {}
        var target = targetOf(el, options.target)
        if (!target) return
        var measured = target === win ? doc.documentElement : target
        var init = {}
        var top = scrollAmount(measured, options.top, true)
        var left = scrollAmount(measured, options.left, false)
        if (top !== undefined) init.top = top
        if (left !== undefined) init.left = left
        if (SCROLL_BEHAVIORS.indexOf(options.behavior) >= 0) init.behavior = options.behavior
        var method = options.by === true ? target.scrollBy : target.scrollTo
        if (typeof method === 'function') method.call(target, init)
    }

    var verbs = {
        // 새 창으로 연다.
        'open-url': function (el, event, arg) {
            if (arg === null) return
            win.open(arg, '_blank')
        },
        // 클립보드에 쓴다.
        'copy-text': function (el, event, arg) {
            var clipboard = win.navigator.clipboard
            if (arg === null || !clipboard || !clipboard.writeText) return
            var written = clipboard.writeText(arg)
            if (written && written.catch) written.catch(function (e) { win.console.error(e) })
        },
        // dragover 에서 dropEffect 를 정한다(원본 reference/src/App.svelte:51-60). preventDefault 는 data-prevent 가 한다.
        'drop-effect-files': function (el, event) {
            if (!event || !event.dataTransfer) return
            var types = dragTypes(event)
            var effect = 'none'
            if (types.indexOf(SIDEBAR_DRAG_TYPE) < 0 && types.indexOf(APP_INTERNAL_DRAG_TYPE) < 0 && types.indexOf('Files') >= 0) effect = 'copy'
            event.dataTransfer.dropEffect = effect
        },
        // dragover 에서 dropEffect 를 인자로 정한다(원본 reference/src/lib/Setting/botpreset.svelte:126).
        'drop-effect': function (el, event, arg) {
            if (!event || !event.dataTransfer || DROP_EFFECTS.indexOf(arg) < 0) return
            event.dataTransfer.dropEffect = arg
        },
        // dragstart 에서 끌려 가는 데이터를 정한다(원본 reference/src/App.svelte:62-64, reference/src/lib/Setting/botpreset.svelte:54-60,160).
        'drag-set-data': function (el, event, arg) {
            var options = parseArg(arg)
            var transfer = event && event.dataTransfer
            if (!options || !transfer) return
            var data = options.data !== null && typeof options.data === 'object' ? options.data : {}
            Object.keys(data).forEach(function (type) { transfer.setData(type, String(data[type])) })
            if (typeof options.effectAllowed === 'string') transfer.effectAllowed = options.effectAllowed
            if (options.image === 'self' && typeof transfer.setDragImage === 'function') transfer.setDragImage(el, 10, 10)
        },
        // 이 요소가 이 이벤트의 포인터를 붙든다.
        'pointer-capture': function (el, event) {
            if (event && typeof event.pointerId === 'number' && typeof el.setPointerCapture === 'function') el.setPointerCapture(event.pointerId)
        },
        'pointer-release': function (el, event) {
            if (event && typeof event.pointerId === 'number' && typeof el.releasePointerCapture === 'function') el.releasePointerCapture(event.pointerId)
        },
        'autosize': autosize,
        'segmented-indicator': segmentedIndicator,
        'scroll-into-view': scrollIntoViewVerb,
        'scroll-to': scrollToVerb,
        // 입력칸의 글 전부 고르기(원본 reference/src/lib/Others/AlertComp.svelte:102)
        'select-all': function (el, event) {
            if (renderedAgain(event)) return
            if (typeof el.select === 'function') el.select()
        },
        // 입력칸의 선택 범위(원본 reference/src/lib/Others/HypaV3Modal.svelte:497)
        'set-selection': function (el, event, arg) {
            if (renderedAgain(event)) return
            var options = parseArg(arg)
            if (!options || typeof options.start !== 'number' || typeof options.end !== 'number') return
            if (typeof el.setSelectionRange === 'function') el.setSelectionRange(options.start, options.end)
        },
        'blur': function (el) { el.blur() },
        // 원본의 e.currentTarget.click()
        'click': function (el) { el.click() },
        'keep-alive-sound': keepAliveSound,
        'focus': function (el, event) {
            // 화면을 다시 그릴 때마다 초점을 빼앗지 않도록, 그려질 때(render)는 요소가 처음 나타났을 때만 한다.
            if (renderedAgain(event)) return
            el.focus()
        },
        'window-close': function () { win.close() },
    }

    R.verbs = R.verbs || {}
    Object.keys(verbs).forEach(function (name) { R.verbs[name] = verbs[name] })
})(window)
