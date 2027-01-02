import { Button, Switch } from 'antd'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { viewSections } from '../competitionGoals'
import type { SectionKey } from '../competitionGoals'

type Props = {
  sectionKey: SectionKey
  visible: boolean
  first: boolean
  last: boolean
  onToggle: (visible: boolean) => void
  /** Moves the section by this many places. */
  onMove: (offset: number) => void
}

export function CustomizeRow({ sectionKey, visible, first, last, onToggle, onMove }: Props) {
  const section = viewSections.find(item => item.key === sectionKey)!

  return (
    <div className={`competition-customize-row ${visible ? '' : 'competition-customize-hidden'}`}>
      <Switch
        size="small"
        aria-label={`Show ${section.label}`}
        checked={visible}
        onChange={onToggle}/>

      <div>
        <strong>{section.label}</strong>
        <small>{section.description}</small>
      </div>

      <Button
        type="text"
        size="small"
        aria-label={`Move ${section.label} up`}
        disabled={first}
        icon={<ChevronUp size={16}/>}
        onClick={() => onMove(-1)}/>

      <Button
        type="text"
        size="small"
        aria-label={`Move ${section.label} down`}
        disabled={last}
        icon={<ChevronDown size={16}/>}
        onClick={() => onMove(1)}/>
    </div>
  )
}
