type Props<Key extends string> = {
  label: string
  options: readonly { key: Key; name: string }[]
  selected: Key
  onSelect: (key: Key) => void
}

export function MetricFilters<Key extends string>({ label, options, selected, onSelect }: Props<Key>) {
  return (
    <div
      className="competition-filters"
      role="group"
      aria-label={label}
    >
      {options.map(option => (
        <button
          key={option.key}
          type="button"
          aria-pressed={selected === option.key}
          onClick={() => onSelect(option.key)}
        >
          {option.name}
        </button>
      ))}
    </div>
  )
}
