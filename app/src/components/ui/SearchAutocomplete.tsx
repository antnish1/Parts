import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'list'> & {
  value: string;
  onValueChange: (value: string) => void;
  suggestions: readonly string[];
  maxSuggestions?: number;
};

/** Autocomplete over records already authorized and loaded by the parent page. */
export function SearchAutocomplete({ value, onValueChange, suggestions, maxSuggestions = 6, ...inputProps }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const matches = useMemo(() => {
    const term = value.trim().toLocaleLowerCase();
    if (!term) return [];
    return [...new Set(suggestions.map(s => String(s ?? '').trim()).filter(Boolean))]
      .filter(s => s.toLocaleLowerCase().includes(term) && s.toLocaleLowerCase() !== term)
      .slice(0, maxSuggestions);
  }, [value, suggestions, maxSuggestions]);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const choose = (suggestion: string) => {
    onValueChange(suggestion);
    setOpen(false);
    setActive(-1);
  };
  const visible = open && matches.length > 0 && !inputProps.disabled;
  return (
    <div ref={root} className="pc-search-autocomplete">
      <input
        {...inputProps}
        type="search"
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls={visible ? listId : undefined}
        aria-activedescendant={visible && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={event => { onValueChange(event.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onKeyDown={event => {
          if (event.key === 'Escape') { setOpen(false); setActive(-1); }
          if (!visible) return;
          if (event.key === 'ArrowDown') { event.preventDefault(); setActive(i => (i + 1) % matches.length); }
          if (event.key === 'ArrowUp') { event.preventDefault(); setActive(i => i <= 0 ? matches.length - 1 : i - 1); }
          if (event.key === 'Enter' && active >= 0) { event.preventDefault(); choose(matches[active]); }
        }}
      />
      {visible && (
        <div id={listId} role="listbox" className="pc-search-suggestions">
          {matches.map((suggestion, index) => (
            <button key={suggestion} id={`${listId}-${index}`} type="button" role="option"
              aria-selected={index === active}
              className={`pc-search-option ${index === active ? 'pc-search-option-active' : ''}`}
              onMouseDown={event => event.preventDefault()}
              onClick={() => choose(suggestion)}>
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
