// 원본: reference/src/ts/setting/settingRegistry.ts (settingRegistry)
// 설정 항목의 종류(type) → 그 항목을 그리는 Wrapper 함수.
import type { SettingType } from '../../app/setting/types'
import { SettingAccordion } from './Wrappers/SettingAccordion'
import { SettingButton } from './Wrappers/SettingButton'
import { SettingCheck } from './Wrappers/SettingCheck'
import { SettingColor } from './Wrappers/SettingColor'
import { SettingCustom } from './Wrappers/SettingCustom'
import { SettingHeader } from './Wrappers/SettingHeader'
import { SettingNumber } from './Wrappers/SettingNumber'
import { SettingSegmented } from './Wrappers/SettingSegmented'
import { SettingSelect } from './Wrappers/SettingSelect'
import { SettingSlider } from './Wrappers/SettingSlider'
import { SettingText } from './Wrappers/SettingText'
import { SettingTextarea } from './Wrappers/SettingTextarea'
import type { SettingWrapper } from './Wrappers/wrapperProps'

export const settingRegistry: Readonly<Record<SettingType, SettingWrapper>> = {
    'check': SettingCheck,
    'text': SettingText,
    'number': SettingNumber,
    'textarea': SettingTextarea,
    'slider': SettingSlider,
    'select': SettingSelect,
    'segmented': SettingSegmented,
    'color': SettingColor,
    'header': SettingHeader,
    'button': SettingButton,
    'accordion': SettingAccordion,
    'custom': SettingCustom,
}
