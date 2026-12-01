// 사용자 지정 GUI 편집 화면(원본 reference/src/lib/Setting/Pages/CustomGUISettingMenu.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   바탕 div 의 onclick (selectedContatiner = 'root', renderMainTree. 226-229행)                 → selectRoot
//   그려진 칸 element 의 mouseup (button 0: 고르기, button 2: 지우기. 96-110행, treeChain 은 칸마다) → mouseupNode (인자 chain, 입력은 이벤트 필드 button)
//   그려진 칸 element 의 contextmenu (preventDefault, stopPropagation. 112-115행)                → 동작 없음(요소에 data-prevent·data-stop 만 단다)
//   바탕 div 의 oncontextmenu (preventDefault 뒤 prop oncontextmenu. 230-233행)                   → 동작 없음(preventDefault 만. prop 은 원본 App.svelte:222 가 주지 않는다)
//   'Menu' 단추 onclick (menuOpen = !menuOpen. 274-276행)                                         → toggleMenu
//   메뉴 위 단추 셋 onclick (subMenu = 0, 1, 2. 241-249행)                                         → setSubMenu (인자 index)
//   메뉴 안 Component·Container 단추 onclick (addContainerToTree(복사본, selectedContatiner), renderMainTree. 256-259, 263-266행) → addTree (인자 kind, index)
// 원본은 tree 를 DOM(renderTree, renderMainTree)으로 직접 그렸다. 서버판은 tree 를 지역 상태로 두고 view 가 같은 DOM 모양의 HTML 로 그린다.
// 이 화면은 DB 를 고치지 않는다(모든 동작 touchesDatabase: false).
import { safeStructuredClone } from '../../../../../shared/clone'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import { isRecord, parseNone } from '../../../core/args'

export const CUSTOM_GUI_SETTING_MENU = 'lib/Setting/Pages/CustomGUISettingMenu.svelte'

export const CUSTOM_GUI_SETTING_MENU_ACTION = {
    selectRoot: `${CUSTOM_GUI_SETTING_MENU}#selectRoot`,
    mouseupNode: `${CUSTOM_GUI_SETTING_MENU}#mouseupNode`,
    toggleMenu: `${CUSTOM_GUI_SETTING_MENU}#toggleMenu`,
    setSubMenu: `${CUSTOM_GUI_SETTING_MENU}#setSubMenu`,
    addTree: `${CUSTOM_GUI_SETTING_MENU}#addTree`,
} as const

// 원본 CustomGUISettingMenu.svelte:3-8
export interface CustomTree {
    name: string // dom name, like div, span, etc. for component, we use 'component'
    type: string // type, used for identifying in editor
    class: string[] // classes, used for styling in tailwind
    children: CustomTree[] // children, used for nesting
}

// 원본 CustomGUISettingMenu.svelte:16-41
export const builtContainerTrees: readonly CustomTree[] = [
    { type: 'leftToRightContainer', name: 'div', class: ['flex', 'flex-row', 'flex-1'], children: [] },
    { type: 'topToBottomContainer', name: 'div', class: ['flex', 'flex-col', 'flex-1'], children: [] },
    { type: 'centeredleftToRightContainer', name: 'div', class: ['flex', 'flex-row', 'flex-1', 'items-center', 'justify-center'], children: [] },
    { type: 'centeredTopToBottomContainer', name: 'div', class: ['flex', 'flex-col', 'flex-1', 'items-center', 'justify-center'], children: [] },
]

// 원본 CustomGUISettingMenu.svelte:43-68
export const builtComponentTrees: readonly CustomTree[] = [
    { type: 'fullWidthChat', name: 'component', class: ['flex', 'flex-col', 'flex-1'], children: [] },
    { type: 'fixedWidthChat', name: 'component', class: ['flex', 'flex-col', 'w-96'], children: [] },
    { type: 'sideBarWithCharacter', name: 'component', class: ['flex', 'flex-col', 'w-96'], children: [] },
    { type: 'sideBarWithoutCharacter', name: 'component', class: ['flex', 'flex-col', 'w-96'], children: [] },
]

// 원본 CustomGUISettingMenu.svelte:10-14 의 $state
export function customGuiSettingMenuLocalState(local: LocalStateAccess) {
    return {
        // 원본의 tree (바탕 트리의 자식들). 객체 하나로 감싸 지역 상태(reactive)로 둔다.
        tree: local.reactive(CUSTOM_GUI_SETTING_MENU, 'tree', () => ({ nodes: [] as CustomTree[] })),
        menuOpen: local.store(CUSTOM_GUI_SETTING_MENU, 'menuOpen', () => false),
        subMenu: local.store(CUSTOM_GUI_SETTING_MENU, 'subMenu', () => 0),
        selectedContatiner: local.store(CUSTOM_GUI_SETTING_MENU, 'selectedContatiner', () => 'root'),
    }
}

// 원본 CustomGUISettingMenu.svelte:120-133 (removeTreeChain)
export function removeTreeChain(tree: CustomTree[], treeChain: string): CustomTree[] {
    const treeChainArray = treeChain.split('.')
    let currentTree = tree
    for (let i = 0; i < treeChainArray.length; i++) {
        const index = parseInt(treeChainArray[i])
        if (i === treeChainArray.length - 1) {
            currentTree.splice(index, 1)
        } else {
            currentTree = currentTree[index].children
        }
    }
    return tree
}

// 원본 CustomGUISettingMenu.svelte:164-183 (addContainerToTree)
export function addContainerToTree(tree: CustomTree[], container: CustomTree, treeChain: string): void {
    if (treeChain === 'root') {
        tree.push(container)
        return
    }
    const treeChainArray = treeChain.split('.')
    let currentTree = tree
    for (let i = 0; i < treeChainArray.length; i++) {
        const index = parseInt(treeChainArray[i])
        if (i === treeChainArray.length - 1) {
            currentTree[index].children.push(container)
        } else {
            currentTree = currentTree[index].children
        }
    }
}

const CHAIN = /^\d+(\.\d+)*$/

export function registerCustomGUISettingMenuActions(registry: ActionRegistry): void {
    const A = CUSTOM_GUI_SETTING_MENU_ACTION

    registry.register<null, null>({
        name: A.selectRoot,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            customGuiSettingMenuLocalState(session.local).selectedContatiner.set('root')
        },
    })

    registry.register<{ chain: string }, { value: null, fields: { button: number } }>({
        name: A.mouseupNode,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.chain !== 'string' || !CHAIN.test(raw.chain)) {
                throw new ActionInputError('chain 이 번호를 점으로 이은 글이 아니다')
            }
            return { chain: raw.chain }
        },
        parseInput(raw) {
            if (!isRecord(raw) || !isRecord(raw.fields) || typeof raw.fields.button !== 'number') {
                throw new ActionInputError('button 이 없다')
            }
            return { value: null, fields: { button: raw.fields.button } }
        },
        touchesDatabase: false,
        run({ session, args, input }) {
            const state = customGuiSettingMenuLocalState(session.local)
            switch (input.fields.button) {
                case 0:
                    state.selectedContatiner.set(args.chain)
                    break
                case 2:
                    removeTreeChain(state.tree.nodes, args.chain)
                    break
            }
        },
    })

    registry.register<null, null>({
        name: A.toggleMenu,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const { menuOpen } = customGuiSettingMenuLocalState(session.local)
            menuOpen.set(!menuOpen.get())
        },
    })

    registry.register<{ index: 0 | 1 | 2 }, null>({
        name: A.setSubMenu,
        parseArgs(raw) {
            if (!isRecord(raw) || (raw.index !== 0 && raw.index !== 1 && raw.index !== 2)) {
                throw new ActionInputError('index 가 0, 1, 2 가 아니다')
            }
            return { index: raw.index }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            customGuiSettingMenuLocalState(session.local).subMenu.set(args.index)
        },
    })

    registry.register<{ kind: 'component' | 'container', index: number }, null>({
        name: A.addTree,
        parseArgs(raw) {
            if (!isRecord(raw) || (raw.kind !== 'component' && raw.kind !== 'container') || typeof raw.index !== 'number' || !Number.isInteger(raw.index)) {
                throw new ActionInputError('kind 나 index 가 틀렸다')
            }
            const list = raw.kind === 'component' ? builtComponentTrees : builtContainerTrees
            if (raw.index < 0 || raw.index >= list.length) {
                throw new ActionInputError('index 가 목록 밖이다')
            }
            return { kind: raw.kind, index: raw.index }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const state = customGuiSettingMenuLocalState(session.local)
            const source = (args.kind === 'component' ? builtComponentTrees : builtContainerTrees)[args.index]
            addContainerToTree(state.tree.nodes, safeStructuredClone(source), state.selectedContatiner.get())
        },
    })
}
