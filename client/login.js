// 로그인 화면: 비밀번호가 아직 없을 때, 설정 주소의 #setup=<토큰> 을 폼에 넣고 폼을 연다(원본: reference/src/ts/storage/nodeStorage.ts:254-261).
// 주소의 # 뒤는 서버로 가지 않으므로 브라우저가 읽어 폼 값으로 옮겨 주어야 한다. 비밀번호를 확인하는 일은 서버가 한다.
(function (win) {
    'use strict'
    var doc = win.document
    var token = new win.URLSearchParams(win.location.hash.slice(1)).get('setup')
    if (!token) return
    var field = doc.querySelector('[data-setup-token]')
    var form = doc.querySelector('[data-setup-form]')
    var required = doc.querySelector('[data-setup-required]')
    if (!field || !form) return
    field.value = token
    form.hidden = false
    if (required) required.hidden = true
})(window)
