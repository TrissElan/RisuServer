// 메시지 부분 수정(블록 수정, 드래그 수정): 렌더된 글에서 고른 조각이 원문의 어디인지 찾고, 고르고, 고쳐 쓰거나 지운다.
// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte:226-422 (findAndProcessMatches 부터 handleKeydown 까지)
//
// 옮기지 않은 것(브라우저에서만 되는 일): 블록에 마우스를 올리면 단추를 띄우는 일, 글을 끌어 고르면 단추를 띄우는 일, 보이는 영역 감시(IntersectionObserver),
// 수정 창의 입력칸 높이·초점·스크롤(PartialEditController.svelte:106-224, 316-330, 424-630). 이들은 client/ 의 일이고, 사용자가 단추를 눌렀을 때 아래 동작을 부른다.
// 고르기를 취소할 때 브라우저가 요소의 HTML 을 되돌리는 일(원본 346-351, 369-374)도 브라우저 일이다. 서버는 originalHTML 을 지역 상태에 적어 둔다.
import { findAllOriginalRangesFromHtml, findAllOriginalRangesFromText, replaceRange } from '../../engine/render/partialEdit'
import type { RangeResultWithContext } from '../../engine/render/partialEdit'
import type { ChatCtx } from './context'
import { getTranslationPartialEditContext, savePartialEdit } from './messages'
import { createMatchingState, messageOriginOf, partialEditState, sameMessageOrigin } from './state'

export type PartialEditSource =
    // 블록 수정: 브라우저가 고른 블록 요소의 outerHTML 과 innerHTML
    | { kind: 'html', html: string, innerHTML?: string }
    // 드래그 수정: 끌어 고른 글
    | { kind: 'text', text: string }

// 원본: PartialEditController.svelte:78-81 (resetMatchingState)
function resetMatchingState(ctx: ChatCtx, idx: number): void {
    const st = partialEditState(ctx.deps.session.local, idx)
    ctx.rt.matchingRequestIds.set(idx, (ctx.rt.matchingRequestIds.get(idx) ?? 0) + 1)
    st.matchingState.set(createMatchingState(ctx.chat().message[idx]?.data ?? ''))
}

// 상태가 시작한 메시지의 것인지 본다. 다르면(채팅을 바꿨거나, 메시지가 지워졌거나, 글이 바뀐 경우) 부분 수정 상태를 모두 버리고 false 를 돌려준다.
// 원본은 이때 메시지 컴포넌트가 다시 만들어져 상태가 사라진다. false 이면 호출한 쪽은 아무것도 쓰지 않는다.
function settlePartialEdit(ctx: ChatCtx, idx: number): boolean {
    const st = partialEditState(ctx.deps.session.local, idx)
    const current = messageOriginOf(ctx.deps.getDb(), ctx.selectedCharID(), idx)
    if (sameMessageOrigin(st.origin.get(), current)) {
        return true
    }
    discardPartialEdit(ctx, idx)
    return false
}

// 부분 수정 상태를 모두 버리고 진행 중인 찾기를 무효로 만든다(원본: 컴포넌트가 다시 만들어진 것과 같다).
function discardPartialEdit(ctx: ChatCtx, idx: number): void {
    const st = partialEditState(ctx.deps.session.local, idx)
    ctx.rt.matchingRequestIds.set(idx, (ctx.rt.matchingRequestIds.get(idx) ?? 0) + 1)
    st.isEditing.set(false)
    st.editText.set('')
    st.isConfirmingDelete.set(false)
    st.showMatchFailedModal.set(false)
    st.matchingState.set(createMatchingState(''))
    st.origin.set(null)
}

// 원본: PartialEditController.svelte:311-331 (proceedWithEdit). 입력칸에 고른 범위의 글을 넣고 수정 창을 연다.
function proceedWithEdit(ctx: ChatCtx, idx: number, match: RangeResultWithContext): void {
    const st = partialEditState(ctx.deps.session.local, idx)
    const state = { ...st.matchingState.get(), selectedRange: match, mode: null }
    st.matchingState.set(state)
    st.editText.set(state.sourceData.slice(match.start, match.end))
    st.isEditing.set(true)
}

// 원본: PartialEditController.svelte:383-388 (proceedWithDelete)
function proceedWithDelete(ctx: ChatCtx, idx: number, match: RangeResultWithContext): void {
    const st = partialEditState(ctx.deps.session.local, idx)
    st.matchingState.set({ ...st.matchingState.get(), selectedRange: match, mode: null })
    st.isConfirmingDelete.set(true)
}

// 원본: PartialEditController.svelte:234-287 (findAndProcessMatches). 블록 수정 단추(290-298)와 드래그 수정 단추(300-309)가 모두 이 함수를 부른다.
// firstMessage 는 메시지가 첫 메시지(인사말)인지다(번역 캐시 열쇠를 만들 때 쓴다). translatedView 는 번역 보기를 켠 상태인지다.
export async function startPartialEdit(
    ctx: ChatCtx,
    idx: number,
    mode: 'edit' | 'delete',
    source: PartialEditSource,
    translatedView: boolean,
    firstMessage = false,
): Promise<void> {
    const { deps, rt } = ctx
    const st = partialEditState(deps.session.local, idx)
    const messageData = ctx.chat().message[idx]?.data ?? ''
    if (!(source.kind === 'html' ? source.html : source.text) || !messageData) {
        return
    }
    // 찾기를 시작한 메시지의 원점. 나중에 저장·선택할 때 이 메시지가 아니면 아무것도 쓰지 않는다.
    const origin = messageOriginOf(deps.getDb(), ctx.selectedCharID(), idx)
    // 이전 창이 남아 있으면(다른 채팅에서 열었던 것 등) 먼저 버린다. 새 찾기는 빈 상태에서 시작한다.
    discardPartialEdit(ctx, idx)

    const requestId = (rt.matchingRequestIds.get(idx) ?? 0) + 1
    rt.matchingRequestIds.set(idx, requestId)

    // 원본: 블록 수정이면 줄 끝까지 늘이거나 앞 줄 끝으로 당기지 않고, 지우기이면 둘 다 한다.
    const options = mode === 'edit'
        ? { extendToEOL: false, snapStartToPrevEOL: false }
        : { extendToEOL: true, snapStartToPrevEOL: true }

    const translationContext = translatedView ? await getTranslationPartialEditContext(ctx, idx, firstMessage) : null
    if (requestId !== rt.matchingRequestIds.get(idx)) {
        return
    }

    const nextState = createMatchingState(messageData)
    nextState.sourceType = translationContext ? 'translation' : 'original'
    nextState.sourceData = translationContext?.data ?? messageData
    nextState.translationKey = translationContext?.key ?? null

    if (source.kind === 'text') {
        nextState.foundMatches = findAllOriginalRangesFromText(nextState.sourceData, source.text, options)
    }
    else {
        nextState.originalHTML = source.innerHTML ?? ''
        nextState.foundMatches = findAllOriginalRangesFromHtml(deps.htmlWindow(), nextState.sourceData, source.html, options)
    }

    st.origin.set(origin)
    st.matchingState.set(nextState)

    if (nextState.foundMatches.length === 0) {
        st.showMatchFailedModal.set(true)
        return
    }

    // 믿을 만한 일치(0.95 이상)가 하나면 바로 진행하고, 일치가 하나뿐이어도 진행하고, 아니면 고르는 창을 띄운다.
    const highConfidenceMatches = nextState.foundMatches.filter((m) => m.confidence >= 0.95)
    const proceed = mode === 'edit' ? proceedWithEdit : proceedWithDelete

    if (highConfidenceMatches.length === 1) {
        proceed(ctx, idx, highConfidenceMatches[0])
    }
    else if (nextState.foundMatches.length === 1) {
        proceed(ctx, idx, nextState.foundMatches[0])
    }
    else {
        st.matchingState.set({ ...st.matchingState.get(), mode })
    }
}

// 원본: PartialEditController.svelte:333-343 (selectMatchAtIndex)
export function selectPartialEditMatch(ctx: ChatCtx, idx: number, index: number): void {
    if (!settlePartialEdit(ctx, idx)) {
        return
    }
    const st = partialEditState(ctx.deps.session.local, idx)
    const state = st.matchingState.get()
    const match = state.foundMatches[index]
    if (!match) {
        return
    }

    if (state.mode === 'edit') {
        proceedWithEdit(ctx, idx, match)
    }
    else if (state.mode === 'delete') {
        proceedWithDelete(ctx, idx, match)
    }
}

// 원본: PartialEditController.svelte:345-352 (cancelMatchSelection). 요소의 HTML 되돌리기는 브라우저 일이다.
export function cancelPartialEditMatchSelection(ctx: ChatCtx, idx: number): void {
    resetMatchingState(ctx, idx)
}

// 원본: PartialEditController.svelte:376-381 (closeEdit)
function closeEdit(ctx: ChatCtx, idx: number): void {
    const st = partialEditState(ctx.deps.session.local, idx)
    st.isEditing.set(false)
    st.editText.set('')
    resetMatchingState(ctx, idx)
}

// 원본: PartialEditController.svelte:354-366 (handleSave). 입력칸의 글은 지역 상태 editText 에 들어와 있다(입력 동작이 먼저 쓴다).
export async function savePartialEditText(ctx: ChatCtx, idx: number): Promise<void> {
    if (!settlePartialEdit(ctx, idx)) {
        return
    }
    const st = partialEditState(ctx.deps.session.local, idx)
    const state = st.matchingState.get()
    if (!state.selectedRange) {
        return
    }

    const newData = replaceRange(state.sourceData, state.selectedRange, st.editText.get())
    await savePartialEdit(ctx, idx, {
        newData,
        target: state.sourceType,
        translationKey: state.translationKey ?? undefined,
    })

    closeEdit(ctx, idx)
}

// 원본: PartialEditController.svelte:368-374 (handleCancel). HTML 되돌리기는 브라우저 일이다.
export function cancelPartialEdit(ctx: ChatCtx, idx: number): void {
    closeEdit(ctx, idx)
}

// 원본: PartialEditController.svelte:390-403 (handleConfirmDelete)
export async function confirmPartialDelete(ctx: ChatCtx, idx: number): Promise<void> {
    if (!settlePartialEdit(ctx, idx)) {
        return
    }
    const st = partialEditState(ctx.deps.session.local, idx)
    const state = st.matchingState.get()
    if (!state.selectedRange) {
        return
    }

    let newData = replaceRange(state.sourceData, state.selectedRange, '')
    newData = newData.replace(/\n{3,}/g, '\n\n').trim()

    await savePartialEdit(ctx, idx, {
        newData,
        target: state.sourceType,
        translationKey: state.translationKey ?? undefined,
    })
    closeDeleteConfirm(ctx, idx)
}

// 원본: PartialEditController.svelte:405-414 (handleCancelDelete, closeDeleteConfirm)
export function cancelPartialDelete(ctx: ChatCtx, idx: number): void {
    closeDeleteConfirm(ctx, idx)
}

function closeDeleteConfirm(ctx: ChatCtx, idx: number): void {
    partialEditState(ctx.deps.session.local, idx).isConfirmingDelete.set(false)
    resetMatchingState(ctx, idx)
}

// 원본: PartialEditController.svelte:53, 63 (찾지 못했다는 창 닫기)
export function closeMatchFailedModal(ctx: ChatCtx, idx: number): void {
    partialEditState(ctx.deps.session.local, idx).showMatchFailedModal.set(false)
}

// 원본: PartialEditController.svelte:631-641 (onDestroy: 진행 중인 찾기를 무효로 만든다)
export function releasePartialEdit(ctx: ChatCtx, idx: number): void {
    ctx.rt.matchingRequestIds.set(idx, (ctx.rt.matchingRequestIds.get(idx) ?? 0) + 1)
}
