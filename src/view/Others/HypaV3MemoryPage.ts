// HypaV3 메모리 간소화 관리 페이지(/chat/<chaId>/memory).
// AGENTS.md 바꾸는 기능 > HypaV3 메모리 화면:
//   요약 목록 + 텍스트 편집 저장 + 개별 삭제 + 전체 삭제 + 연결된 메시지 재요약 요청만 제공한다.
import { HYPA_V3_MEMORY, HYPA_V3_MEMORY_ACTION as A, hypaV3MemoryLocalState } from '../../app/actions/Others/HypaV3MemoryActions'
import { act, dep, each, EMPTY, html, icon } from '../core'
import type { Component, Html } from '../core'

export const HypaV3MemoryPage: Component = async (_props, ctx) => {
    return ctx.region(HYPA_V3_MEMORY, [dep.local(HYPA_V3_MEMORY), dep.session('selectedCharID'), dep.session('hypaV3ModalOpen'), dep.dbField('characters')], async (c) => {
        const db = c.getDatabase()
        const charIdx = c.stores.selectedCharID.get()
        const char = charIdx >= 0 ? db?.characters?.[charIdx] : undefined
        const chat = char?.chats?.[char.chatPage ?? 0]
        const chatHref = char ? `/chat/${encodeURIComponent(char.chaId)}` : '/'
        const st = hypaV3MemoryLocalState(c.local)
        const drafts = st.drafts.get()
        const busyIndex = st.busyIndex.get()
        const statusText = st.statusText.get()

        const summaries = chat?.hypaV3Data?.summaries ?? []
        const msgById = new Map<string, { role: string, data: string }>()
        for (const msg of chat?.message ?? []) {
            if (msg.chatId) {
                msgById.set(msg.chatId, { role: msg.role, data: msg.data })
            }
        }

        let body: Html
        if (!char || !chat) {
            body = html`<div class="rounded-xl border border-darkborderc bg-darkbg p-8 text-center text-textcolor2">선택된 캐릭터나 채팅이 없습니다.</div>`
        } else if (summaries.length === 0) {
            body = html`<div class="rounded-xl border border-dashed border-darkborderc bg-darkbg/40 p-12 text-center text-textcolor2">저장된 HypaV3 요약이 없습니다.</div>`
        } else {
            body = html`<div class="flex flex-col gap-3">${each(summaries, (summary, i) => {
                const value = Object.prototype.hasOwnProperty.call(drafts, i) ? drafts[i] : summary.text
                const isBusy = busyIndex === i
                const disabled = busyIndex !== null
                const memos = summary.chatMemos ?? []
                const connected = memos
                    .map((id) => msgById.get(id))
                    .filter((m): m is { role: string, data: string } => m !== undefined)
                const previewItems = connected.slice(0, 3).map((m) => {
                    const text = m.data.replace(/<Thoughts>[\s\S]*?<\/Thoughts>/gi, '').replace(/\s+/g, ' ').trim()
                    const short = text.length > 90 ? text.slice(0, 90) + '…' : text
                    return html`<li class="truncate text-xs text-textcolor2"><span class="font-semibold text-textcolor">${m.role === 'user' ? 'User' : char.name}:</span> ${short}</li>`
                })
                return html`<section class="rounded-xl border border-darkborderc bg-darkbg p-4 flex flex-col gap-2.5"><div class="flex flex-wrap items-center justify-between gap-2"><div class="flex items-center gap-2"><span class="text-sm font-bold text-textcolor">요약 #${i + 1}</span><span class="rounded bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">연결 메시지 ${connected.length}/${memos.length}건</span></div><div class="flex flex-wrap items-center gap-1.5"><button type="button" class="inline-flex items-center gap-1 rounded-lg bg-selected px-3 py-1 text-xs font-medium text-textcolor hover:brightness-110 disabled:opacity-50 transition"${disabled ? html` disabled` : EMPTY}${act({ name: A.saveSummary, args: { index: i } })}>${icon('Save', { size: 13 })}<span>저장</span></button><button type="button" class="inline-flex items-center gap-1 rounded-lg border border-darkborderc bg-bgcolor px-3 py-1 text-xs font-medium text-textcolor hover:border-selected disabled:opacity-50 transition"${disabled ? html` disabled` : EMPTY}${act({ name: A.resummarize, args: { index: i }, detach: true })}>${icon('RefreshCw', { size: 13 })}<span>${isBusy ? '재요약 중...' : '재요약'}</span></button><button type="button" class="inline-flex items-center gap-1 rounded-lg border border-draculared/50 bg-bgcolor px-3 py-1 text-xs font-medium text-draculared hover:bg-draculared/15 disabled:opacity-50 transition"${disabled ? html` disabled` : EMPTY}${act({ name: A.deleteSummary, args: { index: i } })}>${icon('Trash2', { size: 13 })}<span>삭제</span></button></div></div><textarea rows="4" class="w-full rounded-lg border border-darkborderc bg-bgcolor p-2.5 text-sm text-textcolor focus:border-selected focus:outline-none resize-y"${act({ name: A.setDraft, event: 'input', args: { index: i }, value: 'self', delay: 100 })}>${value}</textarea>${
                    previewItems.length > 0
                        ? html`<details class="rounded-lg border border-darkborderc/60 bg-bgcolor/50 px-3 py-1.5"><summary class="cursor-pointer text-xs text-textcolor2 select-none">연결된 메시지 보기 (${connected.length}건)</summary><ul class="mt-1.5 flex flex-col gap-1">${previewItems}</ul></details>`
                        : EMPTY
                }</section>`
            })}</div>`
        }

        return html`<div class="flex h-full w-full flex-col overflow-hidden bg-bgcolor text-textcolor"><header class="flex flex-wrap items-center justify-between gap-2 border-b border-darkborderc bg-darkbg px-4 py-3"><div class="flex items-center gap-2"><a href="${chatHref}" data-nav class="inline-flex items-center gap-1 rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-sm text-textcolor2 hover:text-textcolor hover:border-selected transition">${icon('ArrowLeft', { size: 16 })}<span>채팅으로</span></a><a href="/" data-nav class="inline-flex items-center gap-1 rounded-lg border border-darkborderc bg-bgcolor px-2.5 py-1.5 text-sm text-textcolor2 hover:text-textcolor hover:border-selected transition">${icon('Home', { size: 15 })}<span>홈</span></a><h1 class="text-lg font-bold tracking-tight text-textcolor">HypaV3 메모리${char ? html` · ${char.name}` : EMPTY}</h1><span class="rounded-full bg-bgcolor px-2 py-0.5 text-xs text-textcolor2">${summaries.length}건</span></div><div class="flex items-center gap-2">${
            statusText !== '' ? html`<span class="text-xs text-textcolor2">${statusText}</span>` : EMPTY
        }<button type="button" class="inline-flex items-center gap-1 rounded-lg border border-draculared/50 bg-bgcolor px-3 py-1.5 text-xs font-semibold text-draculared hover:bg-draculared/15 disabled:opacity-40 transition"${summaries.length === 0 || busyIndex !== null ? html` disabled` : EMPTY}${act({ name: A.clearAllSummaries })}>${icon('Trash2', { size: 14 })}<span>전체 삭제</span></button></div></header><div class="flex-1 overflow-y-auto p-4 max-w-4xl w-full mx-auto">${body}</div></div>`
    })
}
