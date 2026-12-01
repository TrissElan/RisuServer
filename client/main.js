// 시작: 브라우저 값(언어, 시간대, 화면 크기, User-Agent)을 알리고, 서버 이벤트 줄에 연결해 영역 메시지와 명령을 받고, 이벤트 위임을 설치한다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var RESIZE_DELAY = 200
    var RELOAD_DELAY = 2000

    function timeZone() {
        try {
            return win.Intl.DateTimeFormat().resolvedOptions().timeZone
        } catch (e) {
            return undefined
        }
    }

    function currentInfo() {
        return {
            language: win.navigator.language,
            languages: Array.from(win.navigator.languages || []),
            timeZone: timeZone(),
            screenWidth: win.innerWidth,
            screenHeight: win.innerHeight,
            userAgent: win.navigator.userAgent,
        }
    }

    var lastReported = ''

    // 값이 바뀌었을 때만 알린다.
    function reportClientInfo() {
        var info = currentInfo()
        var key = JSON.stringify(info)
        if (key === lastReported) return Promise.resolve()
        lastReported = key
        return R.actions.post('/_/client-info', info).catch(function (e) {
            lastReported = ''
            win.console.error(e)
        })
    }

    function connect() {
        var source = new win.EventSource('/_/events')
        source.addEventListener('regions', function (event) {
            R.regions.apply(JSON.parse(event.data))
        })
        source.addEventListener('command', function (event) {
            R.commands.run(JSON.parse(event.data))
        })
        source.addEventListener('closed', function () {
            source.close()
            win.location.reload()
        })
        source.onerror = function () {
            // 연결이 영영 닫혔다(로그인이 풀렸거나 세션이 사라졌다). 다시 읽으면 로그인 화면이나 새 세션이 나온다.
            if (source.readyState === 2) {
                win.setTimeout(function () { win.location.reload() }, RELOAD_DELAY)
            }
        }
        return source
    }

    // 이벤트 줄을 닫고 다시 연다(서버가 연결 때 전체를 다시 보낸다). 영역을 적용하지 못했을 때 regions.js 가 부른다.
    function reconnect() {
        if (R.source) R.source.close()
        R.source = connect()
        return R.source
    }

    function start() {
        // 첫 화면은 서버가 이미 그려 보냈다.
        var preloading = win.document.getElementById('preloading')
        if (preloading) preloading.remove()
        // 첫 문서의 중첩 요소(risu-el)를 진짜 태그로 바꾸고, 옮겨 그리기 요소를 body 끝으로 옮긴다.
        var app = win.document.getElementById('app')
        if (app) {
            R.elements.upgrade(app)
            R.elements.scan(app)
        }
        R.actions.install()
        // 첫 화면에 이미 그려져 있는 요소의 render 이벤트(data-client-render)
        R.actions.runRender(win.document.querySelectorAll('[data-client-render]'))
        var resizeTimer = 0
        win.addEventListener('resize', function () {
            win.clearTimeout(resizeTimer)
            resizeTimer = win.setTimeout(reportClientInfo, RESIZE_DELAY)
        })
        win.addEventListener('languagechange', reportClientInfo)
        // 브라우저 뒤로가기·앞으로가기 시 현재 주소로 서버 화면 상태를 맞춘다.
        win.addEventListener('popstate', function () {
            if (!R.actions || !R.actions.sendAct) return
            if (R.regions && R.regions.setPopping) R.regions.setPopping(true)
            Promise.resolve(R.actions.sendAct('App.svelte#navigate', { path: win.location.pathname }, null))
                .catch(function (e) { win.console.error(e) })
                .then(function () { if (R.regions && R.regions.setPopping) R.regions.setPopping(false) })
        })
        // data-nav 링크 클릭은 브라우저 기본 이동(새 탭 열기 제외) 대신 서버 라우팅 동작으로 전환한다.
        win.document.addEventListener('click', function (event) {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            var link = event.target && event.target.closest ? event.target.closest('a[data-nav]') : null
            if (!link) return
            var href = link.getAttribute('href')
            if (!href || href.charAt(0) !== '/') return
            event.preventDefault()
            if (R.actions && R.actions.sendAct) {
                R.actions.sendAct('App.svelte#navigate', { path: href }, null).catch(function (e) { win.console.error(e) })
            }
        })
        var connectLater = function () { R.source = connect() }
        reportClientInfo().then(connectLater, connectLater)
    }

    R.main = { start: start, reportClientInfo: reportClientInfo, currentInfo: currentInfo, reconnect: reconnect }
    start()
})(window)
