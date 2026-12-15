import React from 'react';
import type { WorkspaceTab } from '../types/lab';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  ledgerCount: number;
  onPrimaryAction: () => void;
  primaryActionLabel: string;
}

const NAV_ITEMS: { id: WorkspaceTab; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'experiments', label: 'Experiments' },
  { id: 'ledger', label: 'Ledger' },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onTabChange,
  ledgerCount,
  onPrimaryAction,
  primaryActionLabel,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#1F2937] bg-[#090C11]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-2.5 md:flex-nowrap md:gap-8 md:px-6 md:py-3">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            onTabChange('studio');
          }}
          className="order-1 shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-[#E6EDF5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
        >
          ChromaMix Lab
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary workspace navigation"
          className="order-3 flex w-full items-center justify-between border-t border-[#1F2937] pt-1.5 md:order-2 md:w-auto md:justify-start md:gap-7 md:border-t-0 md:pt-0"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onTabChange(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-1 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE] md:py-1.5 md:text-sm ${
                  isActive
                    ? 'text-[#E6EDF5]'
                    : 'text-[#8B98AB] hover:text-[#E6EDF5]'
                }`}
              >
                {item.label}
                {item.id === 'ledger' ? (
                  <>
                    {' '}
                    <span className="ml-0.5 font-mono text-xs tabular-nums text-[#64748B]">
                      {ledgerCount}
                    </span>
                  </>
                ) : null}
                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#22D3EE]"
                  />
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="order-2 shrink-0 md:order-3">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="shrink-0 whitespace-nowrap rounded-md bg-[#22D3EE] px-3.5 py-1.5 text-xs font-semibold text-[#090C11] transition-colors duration-150 hover:bg-[#38E1FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE] md:px-4 md:py-2"
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>
    </header>
  );
};
