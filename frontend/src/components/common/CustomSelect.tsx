import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  required?: boolean;
  ariaLabel?: string;
  emptyMessage?: string;
  size?: 'sm' | 'md';
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select...',
  className = '',
  disabled = false,
  id,
  name,
  required = false,
  ariaLabel,
  emptyMessage = 'No options available',
  size = 'sm',
}) => {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value);

  const findNextEnabledIndex = useCallback(
    (startIndex: number, direction: 1 | -1): number => {
      if (options.length === 0) return -1;
      let idx = startIndex;
      for (let i = 0; i < options.length; i += 1) {
        idx = (idx + direction + options.length) % options.length;
        if (!options[idx].disabled) return idx;
      }
      return -1;
    },
    [options],
  );

  const findEdgeEnabledIndex = useCallback(
    (fromStart: boolean): number => {
      if (options.length === 0) return -1;
      if (fromStart) {
        return options.findIndex((o) => !o.disabled);
      }
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i].disabled) return i;
      }
      return -1;
    },
    [options],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    const viewportWidth = window.innerWidth;
    const spaceBelow = viewportHeight - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUpward = spaceBelow < 160 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(96, Math.min(240, openUpward ? spaceAbove : spaceBelow));
    const width = Math.min(rect.width, viewportWidth - 16);
    const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8));

    setMenuPos({
      top: openUpward ? undefined : rect.bottom + 4,
      bottom: openUpward ? viewportHeight - rect.top + 4 : undefined,
      left,
      width,
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, options.length]);

  useEffect(() => {
    if (!open) return;

    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };

    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener('mousedown', onDocMouseDown);
    window.addEventListener('keydown', onWindowKeyDown, true);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      window.removeEventListener('keydown', onWindowKeyDown, true);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  const openMenu = () => {
    if (disabled) return;
    const selectedIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : findEdgeEnabledIndex(true));
    setOpen(true);
  };

  const selectOption = (opt: SelectOption) => {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const start = activeIndex < 0 ? -1 : activeIndex;
        setActiveIndex(findNextEnabledIndex(start, 1));
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const start = activeIndex < 0 ? 0 : activeIndex;
        setActiveIndex(findNextEnabledIndex(start, -1));
        break;
      }
      case 'Home': {
        e.preventDefault();
        setActiveIndex(findEdgeEnabledIndex(true));
        break;
      }
      case 'End': {
        e.preventDefault();
        setActiveIndex(findEdgeEnabledIndex(false));
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        if (activeIndex >= 0 && options[activeIndex] && !options[activeIndex].disabled) {
          selectOption(options[activeIndex]);
        }
        break;
      }
      case 'Tab': {
        setOpen(false);
        break;
      }
    }
  };

  const paddingClass =
    size === 'md' ? 'px-gutter-md py-gutter-sm text-body-md' : 'px-gutter-sm py-gutter-sm text-body-sm';

  return (
    <div className={`relative w-full min-w-0 ${className}`}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        aria-required={required || undefined}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={`w-full min-w-0 flex items-center justify-between gap-2 rounded bg-light-surface dark:bg-dark-surface border border-light-outline dark:border-dark-outline ${paddingClass} font-body text-left transition-colors duration-state-change focus:outline-none focus:border-light-accent dark:focus:border-dark-accent focus-visible:ring-2 focus-visible:ring-light-accent dark:focus-visible:ring-dark-accent ${
          disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <span
          className={`truncate ${
            selected
              ? 'text-light-on-surface dark:text-dark-on-surface'
              : 'text-light-on-surface-variant dark:text-dark-on-surface-variant'
          }`}
        >
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open &&
        menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <ul
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel ?? placeholder}
            style={{
              position: 'fixed',
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
            }}
            className="z-[100] overflow-y-auto overscroll-contain rounded border border-light-outline dark:border-dark-outline bg-light-surface dark:bg-dark-surface shadow-lg py-1"
          >
            {options.length === 0 ? (
              <li className="px-gutter-sm py-2 font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {emptyMessage}
              </li>
            ) : (
              options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <li key={`${opt.value}-${idx}`} role="presentation">
                    <button
                      ref={(el) => {
                        optionRefs.current[idx] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={opt.disabled || undefined}
                      disabled={opt.disabled}
                      title={opt.label}
                      onMouseEnter={() => {
                        if (!opt.disabled) setActiveIndex(idx);
                      }}
                      onClick={() => selectOption(opt)}
                      className={`w-full flex items-center justify-between gap-2 text-left px-gutter-sm py-1.5 font-body text-body-sm transition-colors duration-state-change ${
                        opt.disabled
                          ? 'opacity-50 cursor-not-allowed text-light-on-surface-variant dark:text-dark-on-surface-variant'
                          : isSelected
                            ? 'bg-light-accent text-light-on-accent dark:bg-dark-accent dark:text-dark-on-accent cursor-pointer'
                            : isActive
                              ? 'bg-light-surface-container-hover dark:bg-dark-surface-container-hover text-light-on-surface dark:text-dark-on-surface cursor-pointer'
                              : 'text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-hover dark:hover:bg-dark-surface-container-hover cursor-pointer'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>,
          document.body,
        )}
    </div>
  );
};
