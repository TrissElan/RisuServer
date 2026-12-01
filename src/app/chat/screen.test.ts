// 입력칸과 메뉴, 첫 메시지 넘기기, 파일 붙이기. 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte:616-654,689-695,751-777,862-905,980-1050
import { describe, expect, it } from 'vitest'
import { charMsg, createChatTestEnv, testChar, userMsg } from './chat.testkit'

describe('입력칸', () => {
    // 원본 :766-777
    it('스티커: 확장자에 따라 img, video, audio 로 넣는다', () => {
        const e = createChatTestEnv()
        const st = e.use.ctx.screen()
        e.use.addStickerToInput(['smile', 'path'])
        e.use.addStickerToInput(['clip', 'path', 'mp4'])
        e.use.addStickerToInput(['song', 'path', 'wav'])
        e.use.addStickerToInput(['pic', 'path', 'png'])
        expect(st.messageInput.get()).toBe(
            "<span class='notranslate' translate='no'>{{img::smile}}</span> *smile added*" +
            "<span class='notranslate' translate='no'>{{video::clip}}</span> *clip added*" +
            "<span class='notranslate' translate='no'>{{audio::song}}</span> *song added*" +
            "<span class='notranslate' translate='no'>{{img::pic}}</span> *pic added*",
        )
    })

    // 원본 :1019-1031, :616-654
    it('파일 올리기: 그림은 붙인 파일 목록에, 글은 {{file::이름::내용}} 으로 입력칸에 넣는다. 고르지 않으면 아무것도 바꾸지 않는다', async () => {
        const queries: unknown[] = []
        const results = [
            { type: 'asset' as const, data: 'asset-1' },
            { type: 'text' as const, name: 'a.txt', data: 'BODY' },
            { type: 'void' as const },
        ]
        let next: typeof results | null = results
        const e = createChatTestEnv({ deps: { postChatFile: async (q) => { queries.push(q); return next } } })
        const st = e.use.ctx.screen()
        st.messageInput.set('about ')
        await e.use.postFileFromMenu([{ name: 'x', data: new Uint8Array() }])
        expect(queries).toEqual(['about '])
        expect(st.fileInput.get()).toEqual(['asset-1'])
        expect(st.messageInput.get()).toBe('about {{file::a.txt::BODY}}')
        next = null
        await e.use.postPastedFile({ name: 'p.png', data: new Uint8Array([1]) })
        expect(queries[1]).toEqual({ name: 'p.png', data: new Uint8Array([1]) })
        expect(st.fileInput.get()).toEqual(['asset-1'])
    })

    // 원본 :751-754
    it('붙인 파일의 X 단추는 그 번호만 뺀다', () => {
        const e = createChatTestEnv()
        const st = e.use.ctx.screen()
        st.fileInput.set(['a', 'b', 'c'])
        e.use.removeFileInput(1)
        expect(st.fileInput.get()).toEqual(['a', 'c'])
    })

    it('메뉴와 스티커 상자를 열고 닫는다', () => {
        const e = createChatTestEnv()
        const st = e.use.ctx.screen()
        e.use.toggleMenu()
        expect(st.openMenu.get()).toBe(true)
        e.use.closeMenu()
        expect(st.openMenu.get()).toBe(false)
        e.use.toggleStickers()
        expect(st.toggleStickers.get()).toBe(true)
    })
})

describe('메뉴', () => {
    // 원본 :1003-1005, :1038-1040
    it('입력 자동 번역과 자동 제안을 켜고 끈다. 켠다고 AI 요청을 보내지 않는다', () => {
        let requested = 0
        const e = createChatTestEnv({ deps: { requestChatData: (async () => { requested += 1; return { type: 'fail', result: '' } }) as never } })
        e.use.toggleAutoTranslateInput()
        e.use.toggleAutoSuggestions()
        expect(e.db.useAutoTranslateInput).toBe(true)
        expect(e.db.useAutoSuggestions).toBe(true)
        e.use.toggleAutoSuggestions()
        expect(e.db.useAutoSuggestions).toBe(false)
        expect(requested).toBe(0)
    })

    // 원본 :1046-1050
    it('모듈 단추는 채팅의 modules 를 비어 있게라도 만든다', () => {
        const e = createChatTestEnv()
        e.use.prepareModuleList()
        expect(e.use.ctx.chat().modules).toEqual([])
    })

    // 원본 :980-993
    it('기억 창: hypaV3 이면 열림 스토어를 켜고 메뉴를 닫는다', () => {
        const e = createChatTestEnv({ db: { hypaV3: true } as never })
        e.use.ctx.screen().openMenu.set(true)
        e.use.openHypaMemoryModal()
        expect(e.session.stores.hypaV3ModalOpen.get()).toBe(true)
        expect(e.use.ctx.screen().openMenu.get()).toBe(false)
    })

    // 원본 :934-939
    it('메뉴의 이어 쓰기는 메시지가 2개 미만이거나 마지막이 캐릭터의 말이 아니면 아무 일도 하지 않는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [charMsg('only')])] })
        await e.use.continueFromMenu()
        const e2 = createChatTestEnv({ characters: [testChar('Alice', [charMsg('a'), userMsg('b')])] })
        await e2.use.continueFromMenu()
        expect(e.ai.calls).toHaveLength(0)
        expect(e2.ai.calls).toHaveLength(0)
        const e3 = createChatTestEnv({ characters: [testChar('Alice', [userMsg('a'), charMsg('b')])], db: { useSayNothing: false } })
        e3.ai.plan.answers.push('!')
        await e3.use.continueFromMenu()
        expect(e3.ai.calls[0].continue).toBe(true)
    })
})

describe('첫 메시지와 놀이터', () => {
    // 원본 :862-887
    it('인사말을 앞뒤로 넘긴다(끝에서 -1 로 돌아간다)', () => {
        const char = testChar('Alice')
        char.alternateGreetings = ['g1', 'g2']
        const e = createChatTestEnv({ characters: [char] })
        const chat = () => e.use.ctx.chat()
        e.use.rerollFirstMessage()
        expect(chat().fmIndex).toBe(0)
        e.use.rerollFirstMessage()
        e.use.rerollFirstMessage()
        expect(chat().fmIndex).toBe(-1)
        e.use.unRerollFirstMessage()
        expect(chat().fmIndex).toBe(1)
    })

    // 원본 :689-695
    it('놀이터의 + 단추는 빈 char 메시지를 더한다', () => {
        const e = createChatTestEnv()
        e.use.addPlaygroundMessage()
        expect(e.messages()).toEqual([{ role: 'char', data: '' }])
    })

    // 원본 :899-905
    it('제작자 글 닫기', () => {
        const e = createChatTestEnv()
        e.use.removeCreatorQuote()
        expect((e.use.ctx.char() as { removedQuotes?: boolean }).removedQuotes).toBe(true)
    })
})
