// data-client verb 네 개: textarea-keydown, textarea-autocomplete, textarea-hide-autocomplete, textarea-highlight.
// 원본 reference/src/lib/UI/GUI/TextAreaInput.svelte 와 reference/src/ts/gui/highlight.ts 가 브라우저 DOM 으로만 하던 일을 옮겼다. 서버로 가는 동작은 요소의 data-act 가 따로 보낸다
// (src/view/UI/GUI/TextAreaInput.ts). 여기에는 처리 로직을 두지 않는다.
//
// 요소 구조(view 가 그린다): root(바깥 div, 원본의 highlightDom) > [field(contenteditable 요소, 원본의 inputDom), 자동완성 목록 div(원본의 autoCompleteDom)]
// 원본에서 다음은 svelte 상태였으나 브라우저 DOM 에 둔다.
//  - autocompleteContents: 자동완성 목록 div 안 단추들의 글. 목록 div 에 data-morph-skip 이 있어, 서버가 영역을 다시 그려도 style 과 단추는 그대로 남는다(처음 그려질 때만 빈 목록이다. 원본의 첫 그리기와 같다).
//  - selectingAutoComplete: 바깥 div 마다 WeakMap 에 둔다.
//  - highlightId(getNewHighlightId): 숫자 대신 서버가 준 instance 글을 id 로 쓴다.
// 이 파일은 verbs.js 다음에 읽는다. R.verbs 에 verb 를 더한다.
(function (win) {
    'use strict'
    var R = (win.RisuClient = win.RisuClient || {})
    var doc = win.document

    // ---- CBS 목록 ----
    // 원본: reference/src/ts/gui/highlight.ts:127-181

    var normalCBS = [
        'char', 'user', 'char_persona', 'description', 'char_desc', 'example_dialogue', 'previous_char_chat',
        'lastcharmessage', 'previous_user_chat', 'lastusermessage',
        'example_message', 'persona', 'user_persona', 'lorebook', 'world_info', 'history', 'messages',
        'chat_index', 'first_msg_index', 'blank', 'none', 'message_time', 'message_date', 'time',
        'date', 'isotime', 'isodate', 'message_idle_duration', 'idle_duration', 'br', 'newline',
        'model', 'axmodel', 'role', 'jbtoggled', 'random', 'maxcontext', 'lastmessage', 'lastmessageid',
        'lastmessageindex', 'emotionlist', 'assetlist', 'prefill_supported', 'unixtime', 'slot', 'module_enabled',
        'is_first_message', '/', '/if', '/each', '/pure', '/if_pure', '/func', '/pure_display'
    ]

    var normalCBSwithParams = [
        'getvar', 'calc', 'addvar', 'setvar', 'setdefaultvar', 'button', 'equal', 'not_equal', 'file',
        'startswith', 'endswith', 'contains', 'replace', 'split', 'join', 'spread', 'trim', 'length',
        'arraylength', 'array_length', 'lower', 'upper', 'capitalize', 'round', 'floor', 'ceil', 'abs',
        'previous_chat_log', 'tonumber', 'arrayelement', 'array_element', 'arrayshift', 'array_shift',
        'arraypop', 'array_pop', 'arraypush', 'array_push', 'arraysplice', 'array_splice',
        'makearray', 'array', 'a', 'make_array', 'history', 'messages', 'range', 'date', 'time', 'datetimeformat', 'date_time_format',
        'random', 'pick', 'roll', 'datetimeformat', 'hidden_key', 'reverse', 'getglobalvar', 'position', 'slot', 'rollp',
        'and', 'or', 'not', 'message_time_array', 'filter', 'greater', 'less', 'greater_equal', 'less_equal', 'arg'
    ]

    var displayRelatedCBS = [
        'raw', 'img', 'video', 'audio', 'bg', 'emotion', 'asset', 'video-img', 'comment', 'image'
    ]

    var nestedCBS = [
        '#if', '#if_pure ', '#pure ', '#each ', '#func', '#pure_display'
    ]

    var specialCBS = [
        'random:', 'pick:', 'roll:', 'datetimeformat:', '? ', 'hidden_key: ', 'reverse: '
    ].concat(nestedCBS)

    var deprecatedCBS = [
        'personality', 'scenario', 'main_prompt', 'system_prompt', 'ujb', 'global_note', 'system_note'
    ]

    var deprecatedCBSwithParams = [
        'remaind', 'pow'
    ]

    var decorators = [
        'activate_only_after', 'activate_only_every', 'keep_activate_after_match', 'dont_activate_after_match', 'depth', 'reverse_depth',
        'instruct_depth', 'reverse_instruct_depth', 'instruct_scan_depth', 'role', 'scan_depth', 'is_greeting', 'position', 'ignore_on_max_context',
        'additional_keys', 'exclude_keys', 'is_user_icon', 'activate', 'dont_activate', 'disable_ui_prompt', 'probability', 'exclude_keys_all', 'match_full_word', 'match_partial_word'
    ]

    var deprecatedDecorators = [
        'end', 'assistant', 'user', 'system'
    ]

    var AllCBS = normalCBS.concat(normalCBSwithParams.concat(displayRelatedCBS).map(function (v) {
        return v + ':'
    }), nestedCBS)

    var highlighterSyntax = [
        { regex: /<(char|user|bot)>/gi, type: 'deprecated' },
        { regex: new RegExp('@@@?(' + decorators.join('|') + ')', 'gi'), type: 'decorator' },
        { regex: new RegExp('@@@?(' + deprecatedDecorators.join('|') + ')', 'gi'), type: 'deprecated' }
    ]

    // ---- 강조 범위 계산 ----

    // 원본: reference/src/ts/gui/highlight.ts:199-321 (simpleCBSHighlightParser). 돌려주는 값은 [[시작, 끝], 종류] 의 목록이다.
    // depthStarts 와 highlightMode 가 Uint8Array 인 것(깊이 100 이상은 무시, 시작 위치는 255 를 넘으면 순환)도 원본 그대로이다.
    function simpleCBSHighlightParser(text) {
        var depth = 0
        var pointer = 0
        var depthStarts = new Uint8Array(100)
        var highlightMode = new Uint8Array(100)

        var ranges = []

        text = text.toLowerCase()

        function colorHighlight() {
            if (highlightMode[depth] !== 10) {
                var range = [depthStarts[depth] - 2, pointer + 2]
                switch (highlightMode[depth]) {
                    case 1:
                        ranges.push([range, 'cbsnest' + (depth % 5)])
                        break
                    case 2:
                        ranges.push([range, 'cbsdisplay'])
                        break
                    case 3:
                        ranges.push([range, 'deprecated'])
                        break
                    case 4:
                        ranges.push([range, 'comment'])
                        break
                }
            }
        }

        function checkHighlight() {
            if (depth !== 0 && highlightMode[depth] === 0) {
                highlightMode[depth] = 10
                var upString = text.slice(depthStarts[depth], pointer)
                var i

                if (highlightMode[depth] === 10) {
                    for (i = 0; i < normalCBS.length; i++) {
                        if (upString === normalCBS[i]) {
                            highlightMode[depth] = 1
                            break
                        }
                    }
                }

                if (highlightMode[depth] === 10) {
                    for (i = 0; i < deprecatedCBS.length; i++) {
                        if (upString === deprecatedCBS[i]) {
                            highlightMode[depth] = 3
                            break
                        }
                    }
                }

                if (highlightMode[depth] === 10) {
                    for (i = 0; i < normalCBSwithParams.length; i++) {
                        if (upString.startsWith(normalCBSwithParams[i] + '::')) {
                            highlightMode[depth] = 1
                            break
                        }
                    }
                }

                if (highlightMode[depth] === 10) {
                    for (i = 0; i < deprecatedCBSwithParams.length; i++) {
                        if (upString.startsWith(deprecatedCBSwithParams[i] + '::')) {
                            highlightMode[depth] = 3
                            break
                        }
                    }
                }

                if (highlightMode[depth] === 10) {
                    for (i = 0; i < displayRelatedCBS.length; i++) {
                        if (upString.startsWith(displayRelatedCBS[i] + '::')) {
                            highlightMode[depth] = 2
                            break
                        }
                    }
                }

                if (highlightMode[depth] === 10) {
                    for (i = 0; i < specialCBS.length; i++) {
                        if (upString.startsWith(specialCBS[i])) {
                            highlightMode[depth] = 1
                            break
                        }
                    }
                }

                if (upString.startsWith('// ')) {
                    highlightMode[depth] = 4
                }

                colorHighlight()
            }
        }

        while (pointer < text.length) {
            var c = text[pointer]
            var nextC = text[pointer + 1]
            if (c === '{' && nextC === '{') {
                checkHighlight()
                depth++
                pointer++
                depthStarts[depth] = pointer + 1
                highlightMode[depth] = 0
            } else if (c === '}' && nextC === '}') {
                if (highlightMode[depth] === 0) {
                    checkHighlight()
                } else {
                    colorHighlight()
                }
                depth--
                pointer++
                depthStarts[depth] = pointer
            }
            pointer++
        }

        return ranges
    }

    // ---- 강조 칠하기 ----
    // 원본: reference/src/ts/gui/highlight.ts:7 (highLights). id -> { host: 그 입력 칸의 바깥 요소, ranges }
    var highLights = new Map()

    function highlightApiReady() {
        return !!(win.CSS && win.CSS.highlights && win.Highlight)
    }

    // 원본: reference/src/ts/gui/highlight.ts:123-125 (removeHighlight)
    function removeHighlight(id) {
        highLights.delete(id)
    }

    // 원본: reference/src/ts/gui/highlight.ts:98-115 (runHighlight)
    // 원본은 컴포넌트가 사라질 때(onDestroy) removeHighlight 를 부른다. 여기서는 화면에서 떨어진 입력 칸의 범위를 칠하기 전에 걷어 낸다.
    function runHighlight() {
        highLights.forEach(function (entry, id) {
            if (!entry.host.isConnected) removeHighlight(id)
        })
        var formatedRanges = {}
        highLights.forEach(function (entry) {
            entry.ranges.forEach(function (range) {
                var type = range[1]
                if (!formatedRanges[type]) {
                    formatedRanges[type] = []
                }
                formatedRanges[type].push(range[0])
            })
        })

        for (var key in formatedRanges) {
            var highlight = new win.Highlight(...formatedRanges[key])
            win.CSS.highlights.set(key, highlight)
        }
    }

    // 원본: reference/src/ts/gui/highlight.ts:9-96 (highlighter). CSS Highlight API 가 없으면 건너뛴다(원본은 CSS.highlights 가 없으면 돌아간다).
    function highlighter(highlightDom, id) {
        try {
            if (highlightDom) {
                if (!highlightApiReady()) {
                    return
                }

                var walker = doc.createTreeWalker(highlightDom, win.NodeFilter.SHOW_TEXT)
                var nodes = []
                var nodePointers = []
                var currentNode = walker.nextNode()
                var fullText = ''
                var pointer = 0
                while (currentNode) {
                    pointer += currentNode.textContent.length
                    nodes.push(currentNode)
                    nodePointers.push(pointer)
                    fullText += currentNode.textContent
                    currentNode = walker.nextNode()
                }

                // 글자 크기를 가리지 않고 맞추려고 소문자로 바꾼다
                fullText = fullText.toLocaleLowerCase()

                var ranges = []
                var parsed = simpleCBSHighlightParser(fullText)

                var convertToDomRange = function (start, end) {
                    var startNodeIndex = nodePointers.findIndex(function (p) { return p >= start })
                    var endNodeIndex = nodePointers.findIndex(function (p) { return p >= end })

                    if (startNodeIndex === -1 || endNodeIndex === -1) {
                        return []
                    }

                    var startNode = nodes[startNodeIndex]
                    var endNode = nodes[endNodeIndex]

                    if (startNode === endNode) {
                        var range = new win.Range()
                        range.setStart(startNode, start - (startNodeIndex > 0 ? nodePointers[startNodeIndex - 1] : 0))
                        range.setEnd(endNode, end - (endNodeIndex > 0 ? nodePointers[endNodeIndex - 1] : 0))
                        return [range]
                    } else {
                        var startNodeRange = new win.Range()
                        var endNodeRange = new win.Range()
                        startNodeRange.setStart(startNode, start - (startNodeIndex > 0 ? nodePointers[startNodeIndex - 1] : 0))
                        startNodeRange.setEnd(startNode, startNode.textContent.length)
                        endNodeRange.setStart(endNode, 0)
                        endNodeRange.setEnd(endNode, end - (endNodeIndex > 0 ? nodePointers[endNodeIndex - 1] : 0))
                        return [startNodeRange, endNodeRange]
                    }
                }

                var i
                var j
                for (i = 0; i < parsed.length; i++) {
                    var rinit = parsed[i]
                    var r = rinit[0]
                    var domRange = convertToDomRange(r[0], r[1])
                    for (j = 0; j < domRange.length; j++) {
                        ranges.push([domRange[j], rinit[1]])
                    }
                }

                for (i = 0; i < highlighterSyntax.length; i++) {
                    var syntax = highlighterSyntax[i]
                    var regex = syntax.regex
                    var match
                    while ((match = regex.exec(fullText)) !== null) {
                        var length = match[0].length
                        var index = match.index
                        var converted = convertToDomRange(index, index + length)
                        if (converted) {
                            for (j = 0; j < converted.length; j++) {
                                ranges.push([converted[j], syntax.type])
                            }
                        }
                    }
                }

                highLights.set(id, { host: highlightDom, ranges: ranges })

                runHighlight()
            }
        } catch (error) {
            // 원본도 오류를 삼킨다
        }
    }

    // ---- 입력 칸 DOM ----

    // 원본의 autocompleteContents 와 selectingAutoComplete 가 서 있는 자리.
    var selectingOf = new WeakMap()
    // 원본의 highlightId: 입력 칸(field 요소) -> 서버가 준 instance
    var instanceOf = new WeakMap()

    // verb 가 달린 요소(field 이거나 바깥 요소)에서 바깥 요소를 찾는다.
    function rootOf(el) {
        return el.hasAttribute('contenteditable') ? el.parentElement : el
    }

    function inputOf(root) {
        return root.firstElementChild
    }

    function autoCompleteOf(root) {
        return root.lastElementChild
    }

    function selecting(root) {
        return selectingOf.has(root) ? selectingOf.get(root) : 0
    }

    function contentsOf(root) {
        return Array.prototype.map.call(autoCompleteOf(root).children, function (button) { return button.textContent })
    }

    // 원본: TextAreaInput.svelte:131-137 ({#each autocompleteContents ...} 단추 그리기)
    function renderContents(root, contents) {
        var dom = autoCompleteOf(root)
        while (dom.firstChild) {
            dom.removeChild(dom.firstChild)
        }
        contents.forEach(function (content, i) {
            var button = doc.createElement('button')
            button.className = 'w-full text-left py-1 px-2 bg-bgcolor' + (selecting(root) === i ? ' text-blue-500' : '')
            button.textContent = content
            button.addEventListener('click', function () {
                insertContent(root, content, 'autoComplete')
            })
            dom.appendChild(button)
        })
    }

    function isMobile() {
        // 원본: reference/src/ts/platform.ts:22
        return /Android|iPhone|iPad|iPod|webOS/i.test(win.navigator.userAgent)
    }

    // 원본: reference/src/lib/UI/GUI/TextAreaInput.svelte:273-277 (hideAutoComplete)
    function hideAutoComplete(root) {
        autoCompleteOf(root).style.display = 'none'
        selectingOf.set(root, 0)
        renderContents(root, [])
    }

    // 원본: reference/src/lib/UI/GUI/TextAreaInput.svelte:193-234 (autoComplete)
    function autoComplete(root) {
        if (isMobile()) {
            return
        }
        // autocomplete
        selectingOf.set(root, 0)
        var sel = win.getSelection()
        if (!sel) {
            return
        }

        var range = sel.getRangeAt(0)

        if (range) {
            var qValue = (range.startContainer).textContent
            var splited = qValue.substring(0, range.startOffset).split('{{')
            if (splited.length === 1) {
                hideAutoComplete(root)
                return
            }
            var qText = splited.pop()
            var filtered = AllCBS.filter(function (cb) { return cb.startsWith(qText) })
            if (filtered.length === 0) {
                hideAutoComplete(root)
                return
            }
            filtered = filtered.slice(0, 10)
            renderContents(root, filtered)
        }

        var hlRect = root.getBoundingClientRect()
        var rect = range.getBoundingClientRect()
        if (rect.top === 0 && rect.left === 0) {
            hideAutoComplete(root)
            return
        }
        var top = rect.top - hlRect.top + 15
        var left = rect.left - hlRect.left
        var dom = autoCompleteOf(root)
        dom.style.top = top + 'px'
        dom.style.left = left + 'px'
        dom.style.display = 'flex'
    }

    // 원본: reference/src/lib/UI/GUI/TextAreaInput.svelte:236-271 (insertContent). 원본의 console.log 는 옮기지 않았다.
    function insertContent(root, insertContentText, type) {
        type = type || 'autoComplete'
        var sel = win.getSelection()
        if (sel) {
            var range = sel.getRangeAt(0)
            var content = (range.startContainer).textContent
            var contentStart = content.substring(0, range.startOffset)
            var contentEnd = content.substring(range.startOffset)
            if (type === 'autoComplete') {
                contentStart = contentStart.substring(0, contentStart.lastIndexOf('{{'))
                if (insertContentText.endsWith(':')) {
                    insertContentText = '{{' + insertContentText + ':'
                } else if (insertContentText.startsWith('#')) {
                    insertContentText = '{{' + insertContentText + ' '
                } else {
                    insertContentText = '{{' + insertContentText + '}}'
                }
            }

            var cons = contentStart + insertContentText + contentEnd
            range.startContainer.textContent = cons
            hideAutoComplete(root)

            try {
                sel.collapse(range.startContainer, contentStart.length + insertContentText.length)
            } catch (error) { /* 원본도 삼킨다 */ }
            // onInput 을 부른다

            try {
                inputOf(root).dispatchEvent(new win.Event('input'))
                inputOf(root).dispatchEvent(new win.Event('change'))
            } catch (error) { /* 원본도 삼킨다 */ }
        }
    }

    // 원본: reference/src/lib/UI/GUI/TextAreaInput.svelte:320-341 (insertTextAtSelection)
    function insertTextAtSelection(root, txt) {
        txt = txt.replace(/\r/g, '')

        var div = inputOf(root)
        var sel = win.getSelection()
        var text = div.textContent
        var before = Math.min(sel.focusOffset, sel.anchorOffset)
        var after = Math.max(sel.focusOffset, sel.anchorOffset)
        var afterStr = text.substring(after)
        if (afterStr == '') afterStr = '\n'
        div.textContent = text.substring(0, before) + txt + afterStr
        sel.removeAllRanges()
        var range = doc.createRange()
        range.setStart(div.childNodes[0], before + txt.length)
        range.setEnd(div.childNodes[0], before + txt.length)
        sel.addRange(range)
        try {
            div.dispatchEvent(new win.Event('input'))
            div.dispatchEvent(new win.Event('change'))
        } catch (error) { /* 원본도 삼킨다 */ }
    }

    // 원본: reference/src/lib/UI/GUI/TextAreaInput.svelte:292-318 (handleKeyDown). 원본이 이 뒤에 부르는 onInput() 은 서버로 가는 동작(data-act)이 한다.
    function handleKeyDown(root, e) {
        var contents = contentsOf(root)
        if (contents.length >= 1) {
            switch (e.key) {
                case 'ArrowDown':
                    selectingOf.set(root, Math.min(selecting(root) + 1, contents.length - 1))
                    renderContents(root, contents)
                    e.preventDefault()
                    return
                case 'ArrowUp':
                    selectingOf.set(root, Math.max(selecting(root) - 1, 0))
                    renderContents(root, contents)
                    e.preventDefault()
                    return
                case 'Enter':
                case 'Tab':
                    e.preventDefault()
                    insertContent(root, contents[selecting(root)])
                    return
                case 'Escape':
                    hideAutoComplete(root)
                    return
            }
        }
        if (e.key === 'Enter') {
            e.stopPropagation()
            e.preventDefault()
            insertTextAtSelection(root, '\n')
        }
    }

    // ---- verb ----
    // verb 하나는 function (el, event, arg). 서버로 가는 동작은 같은 요소의 data-act 가 보낸다.

    var verbs = {
        // 원본: TextAreaInput.svelte 의 onkeydown={handleKeyDown(e); onInput()} 에서 handleKeyDown 부분
        'textarea-keydown': function (el, event) {
            handleKeyDown(rootOf(el), event)
        },
        // 원본: TextAreaInput.svelte 의 oninput={autoComplete()}. 값이 바뀌면 강조도 다시 칠한다($effect.pre 의 highlightChange: 1ms 뒤 highlighter).
        'textarea-autocomplete': function (el) {
            var root = rootOf(el)
            autoComplete(root)
            if (instanceOf.has(el)) {
                win.setTimeout(function () { highlighter(root, instanceOf.get(el)) }, 1)
            }
        },
        // 원본: TextAreaInput.svelte 의 onfocusout={hideAutoComplete()}
        'textarea-hide-autocomplete': function (el) {
            hideAutoComplete(rootOf(el))
        },
        // 원본: TextAreaInput.svelte 의 onMount(highlighter(highlightDom, highlightId)). arg 는 입력 칸의 instance(원본의 highlightId 자리).
        'textarea-highlight': function (el, event, arg) {
            var id = arg === null ? '' : arg
            instanceOf.set(el, id)
            highlighter(rootOf(el), id)
        }
    }

    R.verbs = R.verbs || {}
    Object.keys(verbs).forEach(function (name) { R.verbs[name] = verbs[name] })

    // 시험이 쓰는 입구
    R.textarea = { simpleCBSHighlightParser: simpleCBSHighlightParser, highlighter: highlighter, removeHighlight: removeHighlight, AllCBS: AllCBS }
})(window)
