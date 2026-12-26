import { Clock, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMoney } from '../../lib/useMoney';
import { TABLE_LOOKS, type TableWithBill } from './tableState';

interface TableTileProps extends TableWithBill {
  isSelected: boolean;
  onSelect: () => void;
}

/** One table on the floor: which it is, how it stands, how long it has been taken and what it owes. */
export function TableTile({ table, bill, total, minutes, isSelected, onSelect }: TableTileProps) {
  const { t } = useTranslation();
  const { money } = useMoney();
  const look = TABLE_LOOKS[table.status];

  return (
    <button
      id={`table-${table.id}`}
      onClick={onSelect}
      aria-pressed={isSelected}
      className={`table-tile min-h-28 flex flex-col items-stretch justify-between gap-2 rounded-card border p-3 text-start transition-colors ${look.tile} ${
        isSelected ? 'ring-2 ring-primary' : ''
      }`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-lg font-semibold leading-tight line-clamp-2">
          {table.name}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          <Users size={12} aria-hidden="true" />
          <span className="num">{table.seats}</span>
        </span>
      </span>
      <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className={`badge ${look.badge}`}>{t(`tables.status_${table.status}`)}</span>
        {minutes !== null && (
          <span className="flex items-center gap-1 text-sm text-foreground">
            <Clock size={13} aria-hidden="true" />
            {t('tables.minutes', { count: minutes })}
          </span>
        )}
      </span>
      {bill && <span className="num text-base font-semibold">{money(total)}</span>}
    </button>
  );
}
